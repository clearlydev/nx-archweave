import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canaryMatrix, legResult, pinnedVersion, swapPinnedVersion } from './nx-canary.mjs';

test('latest runs both legs; next runs them too only while it is newer than latest', () => {
  const legs = (matrix) => matrix.map(({ tag, version, leg }) => `${tag} ${version} ${leg}`);
  assert.deepEqual(legs(canaryMatrix({ latest: '24.1.1', next: '24.2.0-beta.2' })), [
    'latest 24.1.1 existing',
    'latest 24.1.1 create',
    'next 24.2.0-beta.2 existing',
    'next 24.2.0-beta.2 create',
  ]);
  // right after a release, next points at the release or at an older prerelease
  for (const next of ['24.2.0', '24.2.0-rc.1']) {
    assert.deepEqual(legs(canaryMatrix({ latest: '24.2.0', next })), ['latest 24.2.0 existing', 'latest 24.2.0 create']);
  }
});

test('a dist-tag that is not an exact version stops the matrix', () => {
  assert.throws(() => canaryMatrix({ latest: '', next: '24.2.0-beta.2' }), /latest: not an exact Nx version/);
  assert.throws(() => canaryMatrix({ latest: '24.1.1', next: 'npm error 404' }), /next: not an exact Nx version/);
});

const PLAN = [
  "/** The CLI pins the exact create-nx-workspace version its own E2E gate validated. */",
  "export const VALIDATED_CREATE_NX_WORKSPACE_VERSION = '24.1.0';",
  '',
  "const spec = `create-nx-workspace@${VALIDATED_CREATE_NX_WORKSPACE_VERSION}`;",
  '',
].join('\n');

test('the pin swap changes exactly the one constant line', () => {
  assert.equal(pinnedVersion(PLAN), '24.1.0');
  const swapped = swapPinnedVersion(PLAN, '24.2.0-beta.2');
  assert.equal(swapped.changed, 1);
  assert.equal(pinnedVersion(swapped.text), '24.2.0-beta.2');
  const before = PLAN.split('\n');
  const after = swapped.text.split('\n');
  assert.equal(after.length, before.length);
  assert.deepEqual(after.filter((line, i) => line !== before[i]), ["export const VALIDATED_CREATE_NX_WORKSPACE_VERSION = '24.2.0-beta.2';"]);
});

test('the pin already at the version changes nothing', () => {
  assert.deepEqual(swapPinnedVersion(PLAN, '24.1.0'), { text: PLAN, changed: 0 });
});

test('the pin swap refuses a missing or repeated constant, and a version that is not exact', () => {
  assert.throws(() => swapPinnedVersion(PLAN.replace('VALIDATED_CREATE_NX_WORKSPACE_VERSION =', 'OTHER ='), '24.1.1'), /found 0 times/);
  assert.throws(() => swapPinnedVersion(`${PLAN}export const VALIDATED_CREATE_NX_WORKSPACE_VERSION = '24.1.0';\n`, '24.1.1'), /found 2 times/);
  assert.throws(() => swapPinnedVersion(PLAN, 'latest'), /not an exact Nx version/);
});

test('a leg result keeps the first FAILED at: line, without colours', () => {
  const base = { tag: 'next', version: '24.2.0-beta.2', leg: 'create' };
  assert.deepEqual(legResult({ ...base, outcome: 'success', log: 'e2e-create (pnpm) PASSED — 32 steps\n' }), { ...base, ok: true, failed: null });
  const log = 'step log\n\x1b[31m\ne2e-create FAILED at: create workspace (upstream: create-nx-workspace, Nx generators or the workspace install)\x1b[39m\n  detail\ne2e-create FAILED at: later\n';
  assert.deepEqual(legResult({ ...base, outcome: 'failure', log }), {
    ...base,
    ok: false,
    failed: 'e2e-create FAILED at: create workspace (upstream: create-nx-workspace, Nx generators or the workspace install)',
  });
  assert.equal(legResult({ ...base, leg: 'existing', outcome: 'failure', log: '\ne2e-existing FAILED at: lint (ours)\n' }).failed, 'e2e-existing FAILED at: lint (ours)');
});

test('a failed leg without a FAILED at: line says so', () => {
  const result = legResult({ tag: 'latest', version: '24.1.1', leg: 'existing', outcome: 'cancelled', log: 'Killed\n' });
  assert.equal(result.ok, false);
  assert.equal(result.failed, 'no "FAILED at:" line in the log (the e2e step ended as cancelled)');
});
