import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideIssues, failureSignature, labelProblem, LABEL } from './nx-canary-issue.mjs';

const RUN = 'https://github.com/clearlydev/nx-archweave/actions/runs/1';
const pass = (tag, version) => ['existing', 'create'].map((leg) => ({ tag, version, leg, ok: true, failed: null }));
const fail = (tag, version, line = 'e2e-create FAILED at: create workspace (upstream: create-nx-workspace, Nx generators or the workspace install)') => [
  { tag, version, leg: 'existing', ok: true, failed: null },
  { tag, version, leg: 'create', ok: false, failed: line },
];
const issue = (number, key, state = 'OPEN', signature = '') => ({
  number,
  state,
  title: `issue ${number}`,
  body: `<!-- nx-canary:${key} -->\n${signature ? `<!-- nx-canary-signature:${signature} -->\n` : ''}text`,
});
const decide = (results, issues = [], pinned = '24.1.0') => decideIssues({ results, issues, pinned, runUrl: RUN });
const kinds = (actions) => actions.map((a) => `${a.type}${a.number ? ` #${a.number}` : ''}${a.key ? ` ${a.key}` : ''}`);

// failure issues

test('a failing version with no issue for it opens one, keyed by the version', () => {
  const actions = decide([...pass('latest', '24.1.0'), ...fail('next', '24.2.0-beta.2')]);
  assert.deepEqual(kinds(actions), ['create failure:24.2.0-beta.2']);
  const [create] = actions;
  assert.equal(create.title, 'Nx canary fails on create-nx-workspace@24.2.0-beta.2 (next)');
  assert.match(create.body, /^<!-- nx-canary:failure:24\.2\.0-beta\.2 -->\n<!-- nx-canary-signature:[0-9a-f]{12} -->\n/);
  assert.match(create.body, /e2e-create FAILED at: create workspace/);
  assert.match(create.body, new RegExp(RUN));
});

test('the same failure again changes nothing', () => {
  const results = fail('next', '24.2.0-beta.2');
  const signature = failureSignature(results);
  assert.deepEqual(decide([...pass('latest', '24.1.0'), ...results], [issue(7, 'failure:24.2.0-beta.2', 'OPEN', signature)]), []);
});

test('a different failure on the same version comments and updates the issue', () => {
  const before = failureSignature(fail('next', '24.2.0-beta.2'));
  const now = fail('next', '24.2.0-beta.2', 'e2e-create FAILED at: build+lint (ours)');
  const actions = decide([...pass('latest', '24.1.0'), ...now], [issue(7, 'failure:24.2.0-beta.2', 'OPEN', before)]);
  assert.deepEqual(kinds(actions), ['update #7']);
  assert.match(actions[0].comment, /e2e-create FAILED at: build\+lint \(ours\)/);
  assert.match(actions[0].body, new RegExp(`nx-canary-signature:${failureSignature(now)}`));
});

test('a version that passes again closes its open failure issue', () => {
  const actions = decide([...pass('latest', '24.1.0'), ...pass('next', '24.2.0-beta.2')], [issue(7, 'failure:24.2.0-beta.2')]);
  assert.deepEqual(kinds(actions), ['close #7']);
  assert.match(actions[0].comment, /passes again/);
});

test('a version that fails again after its issue was closed reopens that issue', () => {
  const actions = decide([...pass('latest', '24.1.0'), ...fail('next', '24.2.0-beta.2')], [issue(7, 'failure:24.2.0-beta.2', 'CLOSED')]);
  assert.deepEqual(kinds(actions), ['reopen #7']);
});

test("an open failure issue for a version that is no longer latest or next is closed", () => {
  const actions = decide([...pass('latest', '24.1.0'), ...pass('next', '24.2.0-beta.3')], [issue(7, 'failure:24.2.0-beta.2')]);
  assert.deepEqual(kinds(actions), ['close #7']);
  assert.match(actions[0].comment, /no longer latest or next/);
});

test('a version with a leg missing from the results is left alone', () => {
  const partial = [fail('next', '24.2.0-beta.2')[1]];
  assert.deepEqual(decide([...pass('latest', '24.1.0'), ...partial], [issue(7, 'failure:24.2.0-beta.2')]), []);
});

test('failure lines are cut to one line and cannot close the code block they sit in', () => {
  const [create] = decide(fail('latest', '24.1.0', 'e2e-create FAILED at: x ```\nmore'));
  assert.doesNotMatch(create.body, /x ```/);
  assert.doesNotMatch(create.body, /\nmore/);
});

// upgrade available

test('latest newer than the pin, passing both legs, opens an upgrade issue', () => {
  const actions = decide(pass('latest', '24.1.1'), [], '24.1.0');
  assert.deepEqual(kinds(actions), ['create upgrade:24.1.1']);
  assert.equal(actions[0].title, 'Nx 24.1.1 is available: the canary passes on it (the create CLI pins 24.1.0)');
  assert.match(actions[0].body, /^<!-- nx-canary:upgrade:24\.1\.1 -->\n/);
});

test('an upgrade issue for the same version is never opened again, open or closed', () => {
  for (const state of ['OPEN', 'CLOSED']) {
    assert.deepEqual(decide(pass('latest', '24.1.1'), [issue(9, 'upgrade:24.1.1', state)], '24.1.0'), [], state);
  }
});

test('an upgrade issue closes once the pin reaches its version', () => {
  const actions = decide(pass('latest', '24.1.1'), [issue(9, 'upgrade:24.1.1')], '24.1.1');
  assert.deepEqual(kinds(actions), ['close #9']);
  assert.match(actions[0].comment, /pins 24\.1\.1/);
});

test('a newer passing latest replaces an open upgrade issue for an older version', () => {
  const actions = decide(pass('latest', '24.1.2'), [issue(9, 'upgrade:24.1.1')], '24.1.0');
  assert.deepEqual(kinds(actions), ['close #9', 'create upgrade:24.1.2']);
  assert.match(actions[0].comment, /24\.1\.2/);
});

test('no upgrade issue when latest is not newer than the pin, or when a latest leg fails', () => {
  assert.deepEqual(decide(pass('latest', '24.1.0'), [], '24.1.0'), []);
  assert.deepEqual(kinds(decide(fail('latest', '24.1.1'), [], '24.1.0')), ['create failure:24.1.1']);
});

// the label

test('a missing nx-canary label is a problem the report names; present, none', () => {
  assert.equal(LABEL, 'nx-canary');
  assert.match(labelProblem(['bug', 'documentation']), /label "nx-canary" doesn't exist/);
  assert.equal(labelProblem(['bug', 'nx-canary']), null);
});
