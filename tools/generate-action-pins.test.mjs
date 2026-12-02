import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePinnedActions, renderPinsModule } from './generate-action-pins.mjs';

const SHA = 'a'.repeat(40);
const workflow = (lines) => `name: Pinned actions\njobs:\n  pins:\n    steps:\n${lines.map((line) => `      ${line}`).join('\n')}\n`;

test('reads every uses: line into owner/repo -> its whole pin, SHA and version comment', () => {
  const pins = parsePinnedActions(workflow([`- uses: actions/checkout@${SHA} # v7.0.1`, `- uses: openai/codex-action@${'b'.repeat(40)} # v1.14`]));
  assert.deepEqual(pins, {
    'actions/checkout': `actions/checkout@${SHA} # v7.0.1`,
    'openai/codex-action': `openai/codex-action@${'b'.repeat(40)} # v1.14`,
  });
});

test('refuses a pin without a 40-hex SHA or without its version comment', () => {
  assert.throws(() => parsePinnedActions(workflow(['- uses: actions/checkout@v7'])), /not <owner>\/<repo>@<40-hex sha> # <version>/);
  assert.throws(() => parsePinnedActions(workflow([`- uses: actions/checkout@${SHA}`])), /not <owner>\/<repo>@<40-hex sha> # <version>/);
});

test('refuses an action listed twice, and a file with no pins', () => {
  assert.throws(() => parsePinnedActions(workflow([`- uses: actions/checkout@${SHA} # v7.0.1`, `- uses: actions/checkout@${SHA} # v7.0.0`])), /listed twice/);
  assert.throws(() => parsePinnedActions('name: x\n'), /no pinned actions/);
});

test('renders a module that says where it comes from and exports ACTION_PINS as const', () => {
  const text = renderPinsModule({ 'actions/checkout': `actions/checkout@${SHA} # v7.0.1` });
  assert.match(text, /Generated from \.github\/workflows\/pinned-actions\.yml/);
  assert.match(text, /export const ACTION_PINS = \{\n  'actions\/checkout': 'actions\/checkout@a{40} # v7\.0\.1',\n\} as const;\n$/);
});
