#!/usr/bin/env node
// Prepares a Dependabot action-pin pull request for a person to commit and push.
//
// Dependabot changes only .github/workflows/pinned-actions.yml; the generated review
// workflows follow once sync-pins copies the new pins over. This script does that in a
// worktree of the pull request's branch, so the current checkout is left as it is:
//   1. checks that the pull request is Dependabot's, open, on a branch of this repository, and a
//      GitHub Actions update (dependabot/github_actions/…): npm security updates aren't pin changes
//   2. fetches the branch and adds a worktree next to this repository (../dependabot-<number>)
//   3. pnpm install --frozen-lockfile
//   4. node tools/sync-pins.mjs --verify (each new pin's tag is checked against its SHA)
//   5. the tests of the projects sync-pins writes to
//   6. prints the changed files and the commands to commit and push them
// It never stages, commits or pushes. When a step fails it says which one, and how to remove
// the worktree.
//
// Usage: pnpm dependabot:sync <pull request number>

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEPENDABOT_LOGINS = new Set(['app/dependabot', 'dependabot[bot]', 'dependabot']);
const ACTIONS_BRANCH_PREFIX = 'dependabot/github_actions/';
export const COMMIT_MESSAGE = 'fix: sync the action pins into the generated workflows';
// The projects whose files sync-pins writes: action-pins.ts and the provider snapshots in
// template-engine, the doctor fixtures the plugin's tests read.
export const TEST_PROJECTS = ['@nx-archweave/template-engine', '@clearlydev/nx-archweave'];

/** The pull request number from the command line, or an error message. */
export function parsePullRequestNumber(argv) {
  if (argv.length !== 1) return { error: 'usage: pnpm dependabot:sync <pull request number>' };
  const raw = argv[0].replace(/^#/, '');
  if (!/^[1-9]\d*$/.test(raw)) return { error: `not a pull request number: ${argv[0]}` };
  return { number: Number(raw) };
}

/** owner/repo from the origin remote URL (https or ssh), or undefined. */
export function repositoryFromRemote(url) {
  const match = /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim());
  return match === null ? undefined : `${match[1]}/${match[2]}`;
}

/** Why this pull request isn't one to sync, or undefined when it is. */
export function refusal(pr) {
  if (pr.state !== 'OPEN') return `pull request #${pr.number} is ${pr.state.toLowerCase()}, not open`;
  if (!DEPENDABOT_LOGINS.has(pr.author?.login ?? '')) return `pull request #${pr.number} is by ${pr.author?.login ?? 'an unknown author'}, not Dependabot`;
  if (pr.isCrossRepository) return `pull request #${pr.number} comes from a fork`;
  if (!pr.headRefName.startsWith('dependabot/')) return `pull request #${pr.number}'s branch ${pr.headRefName} is not a Dependabot branch`;
  if (!pr.headRefName.startsWith(ACTIONS_BRANCH_PREFIX)) {
    return `this script only prepares GitHub Actions pin pull requests, and #${pr.number}'s branch ${pr.headRefName} isn't one (${ACTIONS_BRANCH_PREFIX}…)`;
  }
  return undefined;
}

/** Where the worktree goes: beside this repository, so nothing lands inside it. */
export function worktreeDir(root, number) {
  return path.resolve(root, '..', `dependabot-${number}`);
}

/** Paths from `git status --porcelain`, without the untracked ones. */
export function changedFiles(porcelain) {
  return porcelain
    .split('\n')
    .filter((line) => line.length > 3 && !line.startsWith('??'))
    .map((line) => line.slice(3).trim());
}

/** The commands a person runs once the worktree is ready. */
export function renderNextSteps({ dir, root, branch, files }) {
  return [
    'Review the diff, then commit and push it yourself:',
    `  cd ${dir}`,
    '  git diff',
    '  pnpm nx run-many -t build,test,lint,typecheck,bundle',
    ...files.map((file) => `  git add ${file}`),
    `  git commit -m "${COMMIT_MESSAGE}"`,
    '  git remote get-url origin',
    '  git status --short',
    `  git push origin HEAD:refs/heads/${branch}`,
    'Then remove the worktree:',
    `  cd ${root}`,
    `  git worktree remove ${dir}`,
  ];
}

/** What to say when a step fails, with the cleanup for a worktree that exists by then. */
export function renderFailure({ step, detail, dir, root, worktreeAdded }) {
  return [
    `dependabot:sync stopped at "${step}".`,
    ...(detail ? [`  ${detail}`] : []),
    ...(worktreeAdded
      ? ['Nothing was committed or pushed. To remove the worktree:', `  cd ${root}`, `  git worktree remove --force ${dir}`]
      : ['Nothing was written.']),
  ];
}

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf-8', stdio: options?.capture ? 'pipe' : 'inherit', cwd: options?.cwd });
  return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const parsed = parsePullRequestNumber(process.argv.slice(2));
  if (parsed.error) {
    console.error(parsed.error);
    process.exit(1);
  }
  const { number } = parsed;
  const dir = worktreeDir(root, number);
  let worktreeAdded = false;
  const stop = (step, detail) => {
    console.error(renderFailure({ step, detail, dir, root, worktreeAdded }).join('\n'));
    process.exit(1);
  };

  const remote = run('git', ['remote', 'get-url', 'origin'], { capture: true, cwd: root });
  const repo = remote.ok ? repositoryFromRemote(remote.stdout) : undefined;
  if (repo === undefined) stop('read the origin remote', 'origin is not a GitHub repository');

  const view = run('gh', ['pr', 'view', String(number), '-R', repo, '--json', 'number,state,author,isCrossRepository,headRefName'], { capture: true, cwd: root });
  if (!view.ok) stop('read the pull request', view.stderr.trim());
  const pr = JSON.parse(view.stdout);
  const refused = refusal(pr);
  if (refused !== undefined) stop('check the pull request', refused);
  if (existsSync(dir)) stop('add the worktree', `${dir} already exists`);

  console.log(`dependabot:sync: #${number} (${pr.headRefName}) in ${dir}`);
  if (!run('git', ['fetch', 'origin', `${pr.headRefName}:refs/remotes/origin/${pr.headRefName}`], { cwd: root }).ok) stop('fetch the branch');
  if (!run('git', ['worktree', 'add', '--detach', dir, `origin/${pr.headRefName}`], { cwd: root }).ok) stop('add the worktree');
  worktreeAdded = true;

  if (!run('pnpm', ['install', '--frozen-lockfile'], { cwd: dir }).ok) stop('pnpm install --frozen-lockfile');
  if (!run('node', ['tools/sync-pins.mjs', '--verify'], { cwd: dir }).ok) stop('sync-pins --verify');
  if (!run('pnpm', ['nx', 'run-many', '-t', 'test', '-p', ...TEST_PROJECTS], { cwd: dir }).ok) stop('the tests of the projects sync-pins writes to');

  const status = run('git', ['status', '--porcelain'], { capture: true, cwd: dir });
  const files = changedFiles(status.stdout);
  if (files.length === 0) {
    console.log('Nothing to commit: the generated workflows already use these pins.');
    console.log(`Remove the worktree:\n  cd ${root}\n  git worktree remove ${dir}`);
    return;
  }
  console.log(['', 'Changed:', ...files.map((file) => `  ${file}`), ''].join('\n'));
  console.log(renderNextSteps({ dir, root, branch: pr.headRefName, files }).join('\n'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
