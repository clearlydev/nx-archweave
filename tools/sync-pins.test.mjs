import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyPins } from './sync-pins.mjs';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const TAG_OBJECT = 'c'.repeat(40);
/** A fake GitHub API: endpoint -> body, anything else is a 404. */
const api = (bodies) => (endpoint) => (endpoint in bodies ? { body: bodies[endpoint] } : { failure: 'not found', notFound: true });

test('a lightweight tag that points at the pinned SHA passes', () => {
  const problems = verifyPins({ 'actions/checkout': `actions/checkout@${SHA} # v7.0.1` }, api({ 'repos/actions/checkout/git/ref/tags/v7.0.1': { object: { type: 'commit', sha: SHA } } }));
  assert.deepEqual(problems, []);
});

test('an annotated tag is followed to its commit', () => {
  const problems = verifyPins(
    { 'actions/checkout': `actions/checkout@${SHA} # v7.0.1` },
    api({
      'repos/actions/checkout/git/ref/tags/v7.0.1': { object: { type: 'tag', sha: TAG_OBJECT } },
      [`repos/actions/checkout/git/tags/${TAG_OBJECT}`]: { object: { type: 'commit', sha: SHA } },
    }),
  );
  assert.deepEqual(problems, []);
});

test('a tag that points elsewhere, or no such tag, is a problem that names the pin', () => {
  const elsewhere = verifyPins({ 'actions/checkout': `actions/checkout@${SHA} # v7.0.1` }, api({ 'repos/actions/checkout/git/ref/tags/v7.0.1': { object: { type: 'commit', sha: OTHER } } }));
  assert.equal(elsewhere.length, 1);
  assert.match(elsewhere[0], /actions\/checkout v7\.0\.1: the tag points at b{40}, not the pinned a{40}/);
  const missing = verifyPins({ 'actions/checkout': `actions/checkout@${SHA} # v9.9.9` }, api({}));
  assert.match(missing[0], /the tag v9\.9\.9 does not exist in actions\/checkout/);
});

test('a failed API read is a problem too, never a pass', () => {
  const problems = verifyPins({ 'actions/checkout': `actions/checkout@${SHA} # v7.0.1` }, () => ({ failure: 'HTTP 403: rate limit' }));
  assert.match(problems[0], /HTTP 403: rate limit/);
});
