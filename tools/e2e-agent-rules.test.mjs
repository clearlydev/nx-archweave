import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAgentRulesFile } from './e2e-agent-rules.mjs';

const OURS = '<!-- nx-archweave:agent-rules start hash=0123456789ab -->\n## Think Before Coding\nRestate the problem.\n<!-- nx-archweave:agent-rules end -->\n';
const NX = '<!-- nx configuration start-->\n# General Guidelines for working with Nx\n<!-- nx configuration end-->\n';

test('our block, whole, passes with or without Nx block, and says which', () => {
  assert.deepEqual(checkAgentRulesFile(`${NX}\n${OURS}`), { problems: [], nxBlock: true });
  assert.deepEqual(checkAgentRulesFile(OURS), { problems: [], nxBlock: false });
  assert.deepEqual(checkAgentRulesFile(`# Team rules\n\n${OURS}\nMore team text.\n`), { problems: [], nxBlock: false });
});

test('a missing marker, a repeated one or markers out of order are problems', () => {
  assert.deepEqual(checkAgentRulesFile(NX).problems, ['no "<!-- nx-archweave:agent-rules start hash=" marker', 'no "<!-- nx-archweave:agent-rules end -->" marker']);
  assert.deepEqual(checkAgentRulesFile(OURS.replace('<!-- nx-archweave:agent-rules end -->\n', '')).problems, ['no "<!-- nx-archweave:agent-rules end -->" marker']);
  assert.deepEqual(checkAgentRulesFile(`${OURS}${OURS}`).problems, ['the start marker appears 2 times', 'the end marker appears 2 times']);
  const swapped = '<!-- nx-archweave:agent-rules end -->\nbody\n<!-- nx-archweave:agent-rules start hash=0123456789ab -->\n';
  assert.deepEqual(checkAgentRulesFile(swapped).problems, ['the end marker comes before the start marker']);
});

test('a start marker without its hash, or a block with nothing in it, is a problem', () => {
  assert.deepEqual(checkAgentRulesFile(OURS.replace(' hash=0123456789ab', '')).problems, ['no "<!-- nx-archweave:agent-rules start hash=" marker']);
  assert.deepEqual(checkAgentRulesFile('<!-- nx-archweave:agent-rules start hash=0123456789ab -->\n\n<!-- nx-archweave:agent-rules end -->\n').problems, ['the block is empty']);
});
