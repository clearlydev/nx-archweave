#!/usr/bin/env node
// Checks that each action pin in .github/workflows/pinned-actions.yml is the commit its version
// tag points at: `owner/repo@<sha> # <version>` passes only when the tag <version> in owner/repo
// resolves to <sha>, following an annotated tag to its commit.
//
// A Dependabot pull request changes pinned-actions.yml, and the generated review workflows take
// their pins from it, so this check is what stands between a pull request and a pin that runs
// with repository secrets. CI runs it on pull requests that change the file; it only reads the
// GitHub API (through `gh api`) and writes nothing.
//
// Usage: node tools/sync-pins.mjs
// Exit 1 when any pin fails or can't be checked; a failed lookup never counts as a pass.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePinnedActions, PINNED_ACTIONS } from './generate-action-pins.mjs';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** `owner/repo`, the SHA and the version tag of a pin parsePinnedActions accepted. */
function parsePin(value) {
  const [uses, version] = value.split(' # ');
  const [repo, sha] = uses.split('@');
  return { repo, sha, version };
}

/** One GitHub API read through the gh CLI: the parsed body, or why it failed. */
export function ghApi(endpoint) {
  const result = spawnSync('gh', ['api', endpoint], { encoding: 'utf-8' });
  if (result.error) return { failure: `could not run gh (${result.error.code ?? result.error.message}); install the GitHub CLI and sign in with gh auth login` };
  if (result.status === 0) return { body: JSON.parse(result.stdout) };
  const output = `${result.stderr}`.trim();
  if (/HTTP 404/.test(output)) return { failure: 'not found', notFound: true };
  if (/HTTP \d{3}/.test(output)) return { failure: output.split('\n').pop() };
  return { failure: `could not reach the GitHub API (${output.split('\n').pop() || `gh exited ${result.status}`})` };
}

/** A problem line for one pin, or undefined when its tag points at its SHA. */
function verifyPin(value, api) {
  const { repo, sha, version } = parsePin(value);
  const label = `${repo} ${version}`;
  const ref = api(`repos/${repo}/git/ref/tags/${version}`);
  if (ref.notFound) return `${label}: the tag ${version} does not exist in ${repo}`;
  if (ref.failure) return `${label}: ${ref.failure}`;
  let object = ref.body.object;
  // An annotated tag points at a tag object; follow it (and any tag it points at) to the commit.
  for (let depth = 0; object?.type === 'tag' && depth < 5; depth++) {
    const tag = api(`repos/${repo}/git/tags/${object.sha}`);
    if (tag.failure) return `${label}: reading the annotated tag ${object.sha}: ${tag.failure}`;
    object = tag.body.object;
  }
  if (object?.type !== 'commit') return `${label}: the tag does not lead to a commit`;
  if (object.sha !== sha) return `${label}: the tag points at ${object.sha}, not the pinned ${sha}`;
  return undefined;
}

/** Every problem across the pins; empty when each tag points at its pinned SHA. */
export function verifyPins(pins, api = ghApi) {
  return Object.values(pins)
    .map((value) => verifyPin(value, api))
    .filter((problem) => problem !== undefined);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pins;
  try {
    pins = parsePinnedActions(readFileSync(path.join(workspaceRoot, PINNED_ACTIONS), 'utf-8'));
  } catch (error) {
    console.error(`sync-pins: ${error.message}`);
    process.exit(1);
  }
  const problems = verifyPins(pins);
  if (problems.length > 0) {
    console.error(['sync-pins: these pins do not match their version tags:', ...problems.map((problem) => `  ${problem}`)].join('\n'));
    process.exit(1);
  }
  for (const value of Object.values(pins)) {
    const { repo, sha, version } = parsePin(value);
    console.log(`sync-pins: ${repo} ${version} -> ${sha}`);
  }
}
