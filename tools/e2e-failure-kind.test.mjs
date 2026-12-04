import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failureKind } from './e2e-failure-kind.mjs';

const PLAN_PRINT = 'create-nx-archweave will run 9 steps:\n';
const stopped = (step) => `${PLAN_PRINT}…\ncreate-nx-archweave stopped: step "${step}" failed — …\n`;
const OUTDATED =
  '[ERR_PNPM_OUTDATED_LOCKFILE] Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with <ROOT>/package.json\n';

test("ERR_PNPM_OUTDATED_LOCKFILE is ours in any step: our steps left package.json ahead of the lockfile", () => {
  assert.equal(failureKind('create workspace', stopped('add-storybook-plugin') + OUTDATED), 'ours');
  assert.equal(failureKind('create workspace', stopped('create-api-app') + OUTDATED), 'ours');
  assert.equal(failureKind('workspace install', OUTDATED), 'ours');
  assert.equal(failureKind('storybook setup', OUTDATED, 'upstream'), 'ours');
});

test("a create step that is Nx's or create-nx-workspace's is upstream; our own steps are ours", () => {
  for (const step of ['create-workspace', 'add-react-plugin', 'create-web-app', 'install-backend-plugin', 'create-api-app', 'add-storybook-plugin', 'configure-storybook']) {
    assert.equal(failureKind('create workspace', stopped(step)), 'upstream', step);
  }
  for (const step of ['install-plugin', 'run-init', 'install-backend-dependencies', 'install-tailwind-dependencies', 'run-add-storybook', 'install-storybook-dependencies', 'settle-build-approvals']) {
    assert.equal(failureKind('create workspace', stopped(step)), 'ours', step);
  }
});

test('create stopping before its plan print is ours; with a plan print but no stopped step, upstream', () => {
  assert.equal(failureKind('create workspace', 'Error: unknown option'), 'ours');
  assert.equal(failureKind('create workspace', PLAN_PRINT + 'Killed'), 'upstream');
});

test("the workspace's own install is upstream; any other step keeps the kind it was given", () => {
  assert.equal(failureKind('workspace install', 'ETIMEDOUT'), 'upstream');
  assert.equal(failureKind('build+lint', 'error'), 'ours');
  assert.equal(failureKind('storybook setup', 'error', 'upstream'), 'upstream');
});
