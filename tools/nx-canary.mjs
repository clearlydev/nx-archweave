#!/usr/bin/env node
// The nightly Nx canary's steps (.github/workflows/nx-canary.yml): which legs run, the CLI pin
// swapped to the version under test, and each leg's result for the report job.
//
//   node tools/nx-canary.mjs matrix --latest=<version> --next=<version>   prints matrix=<json>
//   node tools/nx-canary.mjs pin <version>                                 CI only (see below)
//   node tools/nx-canary.mjs result --tag=… --version=… --leg=… --outcome=… --log=<file> --out=<file>
//
// Legs: `existing` is e2e-existing.mjs --nx=<version> (create-nx-workspace@<version> itself);
// `create` is e2e-create.mjs after `pin`, which sets the create CLI's pinned create-nx-workspace
// version to <version> in plan.ts before e2e-create packs it.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareNxVersions, isNxVersion } from './nx-version.mjs';

const LEGS = ['existing', 'create'];
const PIN_LINE = /^export const VALIDATED_CREATE_NX_WORKSPACE_VERSION = '([^']*)';$/gm;
const PLAN_FILE = 'packages/create-nx-archweave/src/cli/plan.ts';

/** latest always; next only while it is newer than latest (right after a release it isn't). */
export function canaryMatrix({ latest, next }) {
  for (const [tag, version] of [['latest', latest], ['next', next]]) {
    if (!isNxVersion(version)) throw new Error(`${tag}: not an exact Nx version: ${JSON.stringify(version)}`);
  }
  const tags = [['latest', latest], ...(compareNxVersions(next, latest) > 0 ? [['next', next]] : [])];
  return tags.flatMap(([tag, version]) => LEGS.map((leg) => ({ tag, version, leg })));
}

function pinMatches(source) {
  return [...source.matchAll(PIN_LINE)];
}

export function pinnedVersion(source) {
  const matches = pinMatches(source);
  if (matches.length !== 1) throw new Error(`VALIDATED_CREATE_NX_WORKSPACE_VERSION found ${matches.length} times in ${PLAN_FILE}, expected once`);
  return matches[0][1];
}

/** The plan source with the pinned version set to `version`, and how many lines differ (1, or 0
 * when it is already that version). Anything else is refused. */
export function swapPinnedVersion(source, version) {
  if (!isNxVersion(version)) throw new Error(`not an exact Nx version: ${JSON.stringify(version)}`);
  pinnedVersion(source);
  const text = source.replace(PIN_LINE, `export const VALIDATED_CREATE_NX_WORKSPACE_VERSION = '${version}';`);
  const before = source.split('\n');
  const after = text.split('\n');
  const changed = after.length === before.length ? after.filter((line, i) => line !== before[i]).length : Number.NaN;
  if (!(changed === 0 || changed === 1)) throw new Error(`the pin swap changed ${changed} lines, expected 1`);
  return { text, changed };
}

const ANSI = /\x1b\[[0-9;]*m/g;
const FAILED_LINE = /^e2e-(?:create|existing) FAILED at: .+$/m;

export function legResult({ tag, version, leg, outcome, log }) {
  if (outcome === 'success') return { tag, version, leg, ok: true, failed: null };
  const line = FAILED_LINE.exec(log.replace(ANSI, ''));
  return { tag, version, leg, ok: false, failed: line ? line[0].trim() : `no "FAILED at:" line in the log (the e2e step ended as ${outcome})` };
}

function options(args) {
  return Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => [a.slice(2, a.indexOf('=') === -1 ? undefined : a.indexOf('=')), a.includes('=') ? a.slice(a.indexOf('=') + 1) : '']));
}

function main([command, ...args]) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  if (command === 'matrix') {
    const { latest, next } = options(args);
    const matrix = canaryMatrix({ latest, next });
    console.error(`canary legs: ${matrix.map(({ tag, version, leg }) => `${leg} ${tag} ${version}`).join(', ')}`);
    console.log(`matrix=${JSON.stringify(matrix)}`);
    return 0;
  }
  if (command === 'pin') {
    // It rewrites a file in the working tree, so it runs only on a CI runner's checkout.
    if (process.env.GITHUB_ACTIONS !== 'true') {
      console.error('nx-canary pin: runs only in GitHub Actions (it rewrites plan.ts in the checkout); not changing this working tree');
      return 2;
    }
    const file = join(repoRoot, PLAN_FILE);
    const source = readFileSync(file, 'utf-8');
    const { text, changed } = swapPinnedVersion(source, args[0]);
    writeFileSync(file, text);
    const written = readFileSync(file, 'utf-8');
    if (pinnedVersion(written) !== args[0] || swapPinnedVersion(source, args[0]).text !== written) {
      console.error(`nx-canary pin: ${PLAN_FILE} doesn't read back as written`);
      return 1;
    }
    console.error(`nx-canary pin: ${PLAN_FILE} now pins create-nx-workspace@${args[0]} (${changed} line changed)`);
    return 0;
  }
  if (command === 'result') {
    const { tag, version, leg, outcome, log, out } = options(args);
    let text = '';
    try {
      text = readFileSync(log, 'utf-8');
    } catch {
      text = '';
    }
    const result = legResult({ tag, version, leg, outcome, log: text });
    writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
    console.error(`${leg} ${tag} ${version}: ${result.ok ? 'passed' : result.failed}`);
    return 0;
  }
  console.error('usage: nx-canary.mjs matrix --latest=<v> --next=<v> | pin <version> | result --tag= --version= --leg= --outcome= --log= --out=');
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`nx-canary: ${error.message}`);
    process.exitCode = 1;
  }
}
