#!/usr/bin/env node
// Writes packages/template-engine/src/review/action-pins.generated.ts from
// .github/workflows/pinned-actions.yml, the one place the review workflows' action pins live.
//
// Dependabot reads only workflow files, so pinned-actions.yml is where its update pull requests
// land; generating the module from it means such a pull request needs nothing else. The Nx target
// @nx-archweave/template-engine:generate-pins runs this before the package builds, tests or lints.
// The generated file isn't committed: after a fresh clone, run that target once for editors to
// see the types.
//
// It refuses to guess: a `uses:` value that isn't `<owner>/<repo>@<40-hex sha> # <version>`, an
// action listed twice, or a file with no pins stops it before anything is written.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PINNED_ACTIONS = '.github/workflows/pinned-actions.yml';
export const GENERATED = 'packages/template-engine/src/review/action-pins.generated.ts';
const PIN_VALUE = /^([\w.-]+\/[\w.-]+)@[0-9a-f]{40} # \S+$/;

/** `owner/repo` -> its whole pin, in the order the file lists them. */
export function parsePinnedActions(text) {
  const pins = {};
  for (const line of text.split('\n')) {
    const value = /^\s*(?:- )?uses: (.+)$/.exec(line)?.[1].trim();
    if (value === undefined) continue;
    const match = PIN_VALUE.exec(value);
    if (!match) throw new Error(`${PINNED_ACTIONS}: "${value}" is not <owner>/<repo>@<40-hex sha> # <version>`);
    if (match[1] in pins) throw new Error(`${PINNED_ACTIONS}: ${match[1]} is listed twice`);
    pins[match[1]] = value;
  }
  if (Object.keys(pins).length === 0) throw new Error(`${PINNED_ACTIONS}: no pinned actions found`);
  return pins;
}

export function renderPinsModule(pins) {
  const entries = Object.entries(pins).map(([action, value]) => `  '${action}': '${value}',`);
  return [
    `// Generated from ${PINNED_ACTIONS} by tools/generate-action-pins.mjs. Do not edit: change the`,
    '// workflow file (Dependabot does) and the generate-pins target writes this again.',
    'export const ACTION_PINS = {',
    ...entries,
    '} as const;',
    '',
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const text = renderPinsModule(parsePinnedActions(readFileSync(path.join(workspaceRoot, PINNED_ACTIONS), 'utf-8')));
    const target = path.join(workspaceRoot, GENERATED);
    let current = null;
    try {
      current = readFileSync(target, 'utf-8');
    } catch {
      // not generated yet
    }
    // Rewriting an unchanged file would make every tool that watches mtimes rebuild.
    if (current !== text) writeFileSync(target, text);
  } catch (error) {
    console.error(`generate-action-pins: ${error.message}`);
    process.exit(1);
  }
}
