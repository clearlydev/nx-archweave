import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastNxLine } from './e2e-steps.mjs';

const REFUSAL = ' NX   add-openapi refused — nothing was written; see the report above.';
const REPORT = `add-openapi refused — nothing was written.\n  --project=nope names no project in this workspace.\n\n${REFUSAL}\n\n`;

test('lastNxLine: the last line Nx printed', () => {
  assert.equal(lastNxLine(REPORT, 'pnpm'), REFUSAL);
});

test("lastNxLine: bun's own exit line after the script is left out", () => {
  assert.equal(lastNxLine(`${REPORT}\nerror: "nx" exited with code 1\n`, 'bun'), REFUSAL);
});

test('lastNxLine: the same line under another package manager is kept', () => {
  assert.equal(lastNxLine(`${REPORT}error: "nx" exited with code 1\n`, 'pnpm'), 'error: "nx" exited with code 1');
});

test('lastNxLine: under bun, only that exact line is left out', () => {
  assert.equal(lastNxLine(`${REPORT}error: "nx" exited with code 1 (signal)\n`, 'bun'), 'error: "nx" exited with code 1 (signal)');
  assert.equal(lastNxLine(`${REPORT}error: "tsc" exited with code 2\n`, 'bun'), 'error: "tsc" exited with code 2');
});

test('lastNxLine: under bun, only one line is left out', () => {
  const twice = `${REPORT}error: "nx" exited with code 1\nerror: "nx" exited with code 1\n`;
  assert.equal(lastNxLine(twice, 'bun'), 'error: "nx" exited with code 1');
});

test('lastNxLine: no output', () => {
  assert.equal(lastNxLine('', 'bun'), '');
});
