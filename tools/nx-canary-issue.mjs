#!/usr/bin/env node
// The Nx canary's report job: turns the legs' results into issue actions, under the nx-canary
// label, keyed by a marker in the issue body so a version never piles up issues.
//
//   node tools/nx-canary-issue.mjs --results=<dir> --run-url=<url> [--dry-run]
//
// failure:<version>  a version where a leg fails. Opened once; the same failure again changes
//                    nothing, a different one adds a comment; reopened if it fails after being
//                    closed; closed when it passes again or is no longer latest or next.
// upgrade:<version>  latest is newer than the create CLI's pin and passes both legs. Opened once
//                    per version and never again, open or closed; closed when the pin reaches it
//                    or a newer passing latest replaces it.
//
// Failure lines come from the e2e logs (upstream tools' output): they go into issue bodies as
// files (gh --body-file) and arguments without a shell, never into a command line.

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedVersion } from './nx-canary.mjs';
import { compareNxVersions } from './nx-version.mjs';

export const LABEL = 'nx-canary';
const LEGS = ['existing', 'create'];
const LEG_NAMES = { existing: 'existing  (e2e-existing --nx=<version>)', create: 'create    (e2e-create with the CLI pinned to <version>)' };

const marker = (key) => `<!-- nx-canary:${key} -->`;
const keyOf = (body) => /^<!-- nx-canary:((?:failure|upgrade):[^ ]+) -->$/m.exec(body ?? '')?.[1];
const signatureOf = (body) => /^<!-- nx-canary-signature:([0-9a-f]+) -->$/m.exec(body ?? '')?.[1];

/** One line, at most 300 characters, no backtick fence to break out of the code block. */
function clean(line) {
  return String(line).split(/\r?\n/)[0].replace(/[\u0000-\u001f\u007f]/g, '').replace(/`{3,}/g, "'''").slice(0, 300);
}

export function failureSignature(results) {
  const failed = results.filter((r) => !r.ok).map((r) => `${r.leg}: ${clean(r.failed)}`).sort();
  return createHash('sha256').update(failed.join('\n')).digest('hex').slice(0, 12);
}

export function labelProblem(labels) {
  return labels.includes(LABEL)
    ? null
    : `the label "${LABEL}" doesn't exist in this repository: create it (Issues → Labels → New label) — the canary files its issues under it, and finds them again by it`;
}

function legLines(results) {
  return LEGS.map((leg) => {
    const r = results.find((x) => x.leg === leg);
    return `${LEG_NAMES[leg]}\n  ${r.ok ? 'passed' : clean(r.failed)}`;
  }).join('\n');
}

function failureBody({ tag, version, results, runUrl }) {
  return [
    marker(`failure:${version}`),
    `<!-- nx-canary-signature:${failureSignature(results)} -->`,
    `The nightly Nx canary fails on create-nx-workspace@${version} (\`${tag}\`).`,
    '',
    '```',
    legLines(results),
    '```',
    '',
    `Run: ${runUrl}`,
    '',
    'Each leg prints whose failure it is: "upstream" (create-nx-workspace, Nx generators, the install) or "ours".',
    '',
  ].join('\n');
}

function upgradeBody({ version, pinned, runUrl }) {
  return [
    marker(`upgrade:${version}`),
    `create-nx-workspace@${version} is \`latest\`, newer than the ${pinned} the create CLI pins (VALIDATED_CREATE_NX_WORKSPACE_VERSION in packages/create-nx-archweave/src/cli/plan.ts), and both canary legs pass on it.`,
    '',
    '```',
    `${LEG_NAMES.existing}\n  passed\n${LEG_NAMES.create}\n  passed`,
    '```',
    '',
    `Run: ${runUrl}`,
    '',
    'Raising the pin is a fix: pull request (it changes what create installs) with a green full e2e run. This issue closes once the pin reaches this version.',
    '',
  ].join('\n');
}

/** The issue actions for one canary run. `issues` are every issue under the label, open and
 * closed: { number, state: 'OPEN' | 'CLOSED', title, body }. */
export function decideIssues({ results, issues, pinned, runUrl }) {
  const byKey = new Map();
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    const key = keyOf(issue.body);
    if (key === undefined) continue;
    const seen = byKey.get(key);
    if (seen === undefined || issue.state === 'OPEN' || seen.state !== 'OPEN') byKey.set(key, issue);
  }
  const groups = [];
  for (const r of results) {
    let group = groups.find((g) => g.tag === r.tag && g.version === r.version);
    if (group === undefined) groups.push((group = { tag: r.tag, version: r.version, results: [] }));
    group.results.push(r);
  }
  const complete = groups.filter((g) => LEGS.every((leg) => g.results.some((r) => r.leg === leg)));
  const actions = [];

  for (const { tag, version, results: legs } of complete) {
    const key = `failure:${version}`;
    const existing = byKey.get(key);
    if (legs.some((r) => !r.ok)) {
      const body = failureBody({ tag, version, results: legs, runUrl });
      if (existing === undefined) actions.push({ type: 'create', key, title: `Nx canary fails on create-nx-workspace@${version} (${tag})`, body });
      else if (existing.state !== 'OPEN') actions.push({ type: 'reopen', number: existing.number, comment: `Fails again: ${runUrl}`, body });
      else if (signatureOf(existing.body) !== failureSignature(legs)) {
        actions.push({ type: 'update', number: existing.number, comment: `The failure changed: ${runUrl}\n\n\`\`\`\n${legLines(legs)}\n\`\`\``, body });
      }
    } else if (existing?.state === 'OPEN') {
      actions.push({ type: 'close', number: existing.number, comment: `create-nx-workspace@${version} passes again: ${runUrl}` });
    }
  }

  const current = new Set(groups.map((g) => g.version));
  const now = complete.map((g) => `${g.tag} ${g.version}`).join(', ');
  for (const [key, issue] of byKey) {
    if (!key.startsWith('failure:') || issue.state !== 'OPEN' || current.has(key.slice('failure:'.length))) continue;
    if (complete.some((g) => g.tag === 'latest')) {
      actions.push({ type: 'close', number: issue.number, comment: `${key.slice('failure:'.length)} is no longer latest or next (now: ${now}).` });
    }
  }

  const latest = complete.find((g) => g.tag === 'latest');
  const target = latest && latest.results.every((r) => r.ok) && compareNxVersions(latest.version, pinned) > 0 ? latest.version : null;
  for (const [key, issue] of byKey) {
    if (!key.startsWith('upgrade:') || issue.state !== 'OPEN') continue;
    const version = key.slice('upgrade:'.length);
    if (compareNxVersions(pinned, version) >= 0) {
      actions.push({ type: 'close', number: issue.number, comment: `The create CLI now pins ${pinned}.` });
    } else if (target !== null && compareNxVersions(target, version) > 0) {
      actions.push({ type: 'close', number: issue.number, comment: `Replaced: ${target} is latest now and passes the canary.` });
    }
  }
  if (target !== null && !byKey.has(`upgrade:${target}`)) {
    actions.push({
      type: 'create',
      key: `upgrade:${target}`,
      title: `Nx ${target} is available: the canary passes on it (the create CLI pins ${pinned})`,
      body: upgradeBody({ version: target, pinned, runUrl }),
    });
  }
  return actions;
}

function gh(args, { input } = {}) {
  const result = spawnSync('gh', args, { encoding: 'utf-8', input });
  if (result.status !== 0) throw new Error(`gh ${args[0]} ${args[1]} failed: ${(result.stderr || result.stdout).trim()}`);
  return result.stdout;
}

function options(args) {
  return Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => (a.includes('=') ? [a.slice(2, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a.slice(2), true])));
}

function main(args) {
  const { results: dir, 'run-url': runUrl, 'dry-run': dryRun } = options(args);
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const results = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf-8')));
  const pinned = pinnedVersion(readFileSync(join(repoRoot, 'packages/create-nx-archweave/src/cli/plan.ts'), 'utf-8'));
  console.log(`canary results (the create CLI pins ${pinned}):`);
  for (const r of results) console.log(`  ${r.leg} ${r.tag} ${r.version}: ${r.ok ? 'passed' : r.failed}`);

  const problem = labelProblem(JSON.parse(gh(['label', 'list', '--limit', '500', '--json', 'name'])).map((l) => l.name));
  if (problem !== null) {
    console.error(`nx-canary report: ${problem}`);
    return 1;
  }
  const issues = JSON.parse(gh(['issue', 'list', '--label', LABEL, '--state', 'all', '--limit', '500', '--json', 'number,state,title,body']));
  const actions = decideIssues({ results, issues, pinned, runUrl });
  if (actions.length === 0) console.log('issues: nothing to do');
  const tmp = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'nx-canary-'));
  for (const [i, action] of actions.entries()) {
    console.log(`issues: ${action.type}${action.number ? ` #${action.number}` : ''}${action.title ? ` "${action.title}"` : ''}${dryRun ? ' (dry run: not done)' : ''}`);
    if (dryRun) continue;
    const file = (name, text) => {
      const path = join(tmp, `${i}-${name}.md`);
      writeFileSync(path, text);
      return path;
    };
    if (action.type === 'create') gh(['issue', 'create', '--title', action.title, '--label', LABEL, '--body-file', file('body', action.body)]);
    if (action.type === 'reopen') gh(['issue', 'reopen', String(action.number), '--comment', action.comment]);
    if (action.type === 'update') gh(['issue', 'comment', String(action.number), '--body-file', file('comment', action.comment)]);
    if (action.type === 'reopen' || action.type === 'update') gh(['issue', 'edit', String(action.number), '--body-file', file('body', action.body)]);
    if (action.type === 'close') gh(['issue', 'close', String(action.number), '--comment', action.comment]);
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`nx-canary report: ${error.message}`);
    process.exitCode = 1;
  }
}
