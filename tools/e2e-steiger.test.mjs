import assert from 'node:assert/strict';
import { test } from 'node:test';
import { steigerReport } from './e2e-steiger.mjs';

const ESC = '\u001b';
const LISTING = '┌ src/features/counter\n⚠ This slice has no references. Consider removing it.\n│\n└ fsd/insignificant-slice: https://github.com/feature-sliced/steiger/tree/master/packages/steiger-plugin-fsd/src/insignificant-slice\n\n';

// what Nx 24 prints for a passing task without --output-style=static: no steiger output at all
const NX_HIDDEN = '\n NX   1 task: 1 succeeded\n\n\nRe-run with --output-style=static to inline logs.\n\n  Run duration:      700ms\n';
// steiger 0.7 under CI=true (picocolors turns colour on): the count sits between colour codes
const COLOURED = `${LISTING}${'─'.repeat(20)}\n Found ${ESC}[1m${ESC}[33m2 warnings${ESC}[39m${ESC}[22m (none can be fixed automatically)\n`;
const PLAIN = `${LISTING}${'─'.repeat(20)}\n Found 2 warnings (none can be fixed automatically)\n`;
// the raw log of a failed CI fsd-check (job 145940817209)
const CI_FAILED = ` Found ${ESC}[1m${ESC}[31m1 error${ESC}[39m${ESC}[22m and ${ESC}[1m${ESC}[33m2 warnings${ESC}[39m${ESC}[22m (none can be fixed automatically)\n`;

test('counts the warnings of a passing run, coloured or plain', () => {
  assert.deepEqual(steigerReport(COLOURED), { errors: 0, warnings: 2 });
  assert.deepEqual(steigerReport(PLAIN), { errors: 0, warnings: 2 });
});

test('counts errors and warnings together, through colour codes', () => {
  assert.deepEqual(steigerReport(CI_FAILED), { errors: 1, warnings: 2 });
  assert.deepEqual(steigerReport(' Found 2 errors (none can be fixed automatically)\n'), { errors: 2, warnings: 0 });
  assert.deepEqual(steigerReport(' Found 1 error and 1 warning (all can be fixed automatically with --fix)\n'), { errors: 1, warnings: 1 });
});

test('reads only the summary line: another line starting with "Found" is not steiger\'s', () => {
  assert.deepEqual(steigerReport(`Found 3 projects in the workspace\n${PLAIN}`), { errors: 0, warnings: 2 });
  assert.equal(steigerReport('Found 3 projects in the workspace\n'), null);
});

test("reads steiger's clean result as nothing found", () => {
  assert.deepEqual(steigerReport(`${ESC}[32m✔ No problems found!${ESC}[39m\n`), { errors: 0, warnings: 0 });
});

test("returns null when the output holds no steiger report, as when Nx hides a passing task's log", () => {
  assert.equal(steigerReport(NX_HIDDEN), null);
  assert.equal(steigerReport(''), null);
});
