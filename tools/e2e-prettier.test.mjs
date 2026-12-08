import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { prettierCheck } from './e2e-prettier.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = 'apps/web/eslint.config.mjs';
const config = (entry) =>
  `import nx from '@nx/eslint-plugin';\nimport { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\n\nexport default [\n  ...nx.configs['flat/react'],\n${entry}\n];\n`;
// what add-fsd-lite wrote for a create-made Next.js app before 0.9.4 (103 columns), and after
const NEXT_ONE_LINE = "  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src', routerDirs: ['pages'] }),";
const NEXT_WRAPPED = "  ...fsdBoundaries({\n    severity: 'warn',\n    cwd: import.meta.dirname,\n    root: 'src',\n    routerDirs: ['pages'],\n  }),";
// react-vite with warn: exactly 80 columns
const REACT_WARN = "  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src' }),";

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A workspace with create's .prettierrc and, unless `prettier` is false, this repo's Prettier. */
function workspace(entry, { prettier = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'e2e-prettier-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'package.json'), '{ "name": "demo", "private": true }\n');
  writeFileSync(join(dir, '.prettierrc'), '{ "singleQuote": true }\n');
  if (prettier) {
    mkdirSync(join(dir, 'node_modules'));
    symlinkSync(realpathSync(join(repoRoot, 'node_modules/prettier')), join(dir, 'node_modules/prettier'), 'dir');
  }
  mkdirSync(join(dir, 'apps/web'), { recursive: true });
  writeFileSync(join(dir, CONFIG), config(entry));
  return dir;
}

test('the one-line Next.js entry from before 0.9.4 differs from what Prettier writes', () => {
  const result = prettierCheck(workspace(NEXT_ONE_LINE), CONFIG);
  assert.equal(result.status, 'differs');
  assert.match(result.output, /eslint\.config\.mjs/);
});

test('the wrapped Next.js entry and the 80-column react-vite one pass', () => {
  assert.equal(prettierCheck(workspace(NEXT_WRAPPED), CONFIG).status, 'ok');
  assert.equal(prettierCheck(workspace(REACT_WARN), CONFIG).status, 'ok');
});

test('says so when the workspace has no Prettier of its own', () => {
  assert.equal(prettierCheck(workspace(REACT_WARN, { prettier: false }), CONFIG).status, 'no-prettier');
});
