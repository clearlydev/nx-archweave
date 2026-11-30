import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import {
  changedFiles,
  COMMIT_MESSAGE,
  parsePullRequestNumber,
  refusal,
  renderFailure,
  renderNextSteps,
  repositoryFromRemote,
  worktreeDir,
} from './dependabot-sync.mjs';

const dependabotPr = { number: 61, state: 'OPEN', author: { login: 'app/dependabot' }, isCrossRepository: false, headRefName: 'dependabot/github_actions/github-actions-abc' };

test('takes one pull request number, with or without #', () => {
  assert.deepEqual(parsePullRequestNumber(['61']), { number: 61 });
  assert.deepEqual(parsePullRequestNumber(['#61']), { number: 61 });
  assert.match(parsePullRequestNumber([]).error, /usage/);
  assert.match(parsePullRequestNumber(['61', '62']).error, /usage/);
  assert.match(parsePullRequestNumber(['abc']).error, /not a pull request number/);
  assert.match(parsePullRequestNumber(['0']).error, /not a pull request number/);
});

test('reads owner/repo from https and ssh remotes', () => {
  assert.equal(repositoryFromRemote('https://github.com/clearlydev/nx-archweave.git\n'), 'clearlydev/nx-archweave');
  assert.equal(repositoryFromRemote('git@github.com:clearlydev/nx-archweave.git'), 'clearlydev/nx-archweave');
  assert.equal(repositoryFromRemote('https://github.com/clearlydev/nx-archweave'), 'clearlydev/nx-archweave');
  assert.equal(repositoryFromRemote('https://gitlab.com/clearlydev/nx-archweave.git'), undefined);
});

test("accepts only an open Dependabot pull request on this repository's dependabot/github_actions/ branch", () => {
  assert.equal(refusal(dependabotPr), undefined);
  assert.equal(refusal({ ...dependabotPr, author: { login: 'dependabot[bot]' } }), undefined);
  assert.match(refusal({ ...dependabotPr, state: 'MERGED' }), /merged, not open/);
  assert.match(refusal({ ...dependabotPr, author: { login: 'someone' } }), /not Dependabot/);
  assert.match(refusal({ ...dependabotPr, isCrossRepository: true }), /fork/);
  assert.match(refusal({ ...dependabotPr, headRefName: 'main' }), /not a Dependabot branch/);
});

test('refuses a Dependabot pull request that is not a GitHub Actions update, such as an npm security update', () => {
  const npm = { ...dependabotPr, headRefName: 'dependabot/npm_and_yarn/minimatch-11.0.8' };
  assert.match(refusal(npm), /this script only prepares GitHub Actions pin pull requests/);
  assert.match(refusal(npm), /dependabot\/npm_and_yarn\/minimatch-11\.0\.8/);
  assert.equal(refusal({ ...dependabotPr, headRefName: 'dependabot/github_actions/anthropics/claude-code-action-1.0.300' }), undefined);
});

test('puts the worktree beside the repository', () => {
  assert.equal(worktreeDir('/work/nx-archweave', 61), path.resolve('/work/dependabot-61'));
});

test('lists changed tracked files, not untracked ones', () => {
  const porcelain = [' M packages/template-engine/src/review/action-pins.ts', 'M  tools/fixtures/doctor/x/claude-code-review.yml', '?? docs/notes/', ''].join('\n');
  assert.deepEqual(changedFiles(porcelain), ['packages/template-engine/src/review/action-pins.ts', 'tools/fixtures/doctor/x/claude-code-review.yml']);
});

test('prints one git add per file, the commit, the push and the cleanup — and runs none of them', () => {
  const lines = renderNextSteps({ dir: '/work/dependabot-61', root: '/work/nx-archweave', branch: dependabotPr.headRefName, files: ['a.ts', 'b.yml'] });
  assert.ok(lines.includes('  git add a.ts'));
  assert.ok(lines.includes('  git add b.yml'));
  assert.ok(!lines.some((line) => /^\s*git add (-A|\.)\s*$/.test(line)));
  assert.ok(lines.includes(`  git commit -m "${COMMIT_MESSAGE}"`));
  assert.ok(lines.includes(`  git push origin HEAD:refs/heads/${dependabotPr.headRefName}`));
  assert.ok(lines.includes('  git worktree remove /work/dependabot-61'));
});

test('a failure names the step and gives the cleanup only when a worktree exists', () => {
  const before = renderFailure({ step: 'check the pull request', detail: 'pull request #61 comes from a fork', dir: '/w/d', root: '/w/r', worktreeAdded: false });
  assert.equal(before[0], 'dependabot:sync stopped at "check the pull request".');
  assert.ok(before.includes('Nothing was written.'));
  assert.ok(!before.some((line) => line.includes('git worktree remove')));
  const after = renderFailure({ step: 'sync-pins --verify', dir: '/w/d', root: '/w/r', worktreeAdded: true });
  assert.ok(after.includes('  git worktree remove --force /w/d'));
});
