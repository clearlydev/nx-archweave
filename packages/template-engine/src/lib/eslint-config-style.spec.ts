import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiLintRule } from '@nx-archweave/templates';
import { applyBoundaryConstraints } from '../backend/eslint-boundaries.ts';
import { applyFsdEslintConfig } from '../fsd/fsd-eslint-config.ts';
import { addApiLintRule } from '../openapi/api-lint.ts';
import { applyStorybookEslintConfig } from '../storybook/storybook-edits.ts';

// What add-backend and add-openapi write into Nx 24.1.1's own configs comes out of Prettier
// unchanged, with the options the workspace formats with: Prettier's default (double quotes) or
// singleQuote (what create-nx-workspace sets up).

const fixture = (variant: string, file: string) =>
  readFileSync(join(__dirname, '__fixtures__/nx-24.1.1', variant, `${file}.txt`), 'utf-8');

/** Prettier on each text, in a node process of its own (jest's sandbox refuses Prettier 3's dynamic import). */
function prettier(texts: string[], options: Record<string, unknown>): string[] {
  const script =
    "const p = await import('prettier'); let s = ''; for await (const c of process.stdin) s += c;" +
    " const { texts, options } = JSON.parse(s); const out = []; for (const t of texts) out.push(await p.format(t, { filepath: 'eslint.config.mjs', ...options }));" +
    ' process.stdout.write(JSON.stringify(out));';
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { input: JSON.stringify({ texts, options }), encoding: 'utf-8' });
  if (result.status !== 0) throw new Error(`prettier failed: ${result.stderr}`);
  return JSON.parse(result.stdout) as string[];
}

describe.each([
  ['prettier-default', {}, '"', "'"],
  ['prettier-single-quote', { singleQuote: true }, "'", '"'],
] as const)('%s: what nx-archweave writes is in the config\'s style', (variant, options, quote, other) => {
  const root = fixture(variant, 'root.config.mjs');
  const api = fixture(variant, 'api.config.mjs');

  it('the fixtures are as Prettier leaves them', () => {
    expect(prettier([root, api], options)).toEqual([root, api]);
  });

  it('the deny rules and the api rule: in its quote, and unchanged by Prettier', () => {
    const boundaries = applyBoundaryConstraints(root);
    const rule = addApiLintRule(api, (q) => apiLintRule('@acme/shared-types', q));
    if (boundaries.status !== 'applied' || rule.status !== 'applied') throw new Error(`${boundaries.status} ${rule.status}`);
    expect(boundaries.text).toContain(`sourceTag: ${quote}scope:frontend${quote}`);
    expect(rule.text).toContain(`name: ${quote}@acme/shared-types/generated${quote}`);
    // nothing in the other quote was added (the rule's message keeps its double quotes in both)
    const added = (before: string, after: string) => after.split('\n').filter((line) => !before.split('\n').includes(line) && !line.includes("Use this app's own DTOs"));
    expect([...added(root, boundaries.text), ...added(api, rule.text)].join('\n')).not.toContain(other);
    expect(prettier([boundaries.text, rule.text], options)).toEqual([boundaries.text, rule.text]);
  });
});

// add-fsd-lite's entry and add-storybook's lines are single-quoted (following the file's quote is a
// later change); with singleQuote, what create sets up, Prettier leaves them as written, including an
// entry too long for one 80-column line
describe("prettier-single-quote: add-fsd-lite's entry and add-storybook's lines", () => {
  const web = fixture('prettier-single-quote', 'web.config.mjs');
  const crlf = web.replace(/\n/g, '\r\n');
  // a 0.9.x Next.js workspace: the import and the one-line entry add-fsd-lite wrote before
  const oneLine = web
    .replace("import baseConfig from '../../eslint.config.mjs';\n", "import baseConfig from '../../eslint.config.mjs';\nimport { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\n")
    .replace('  },\n];', "  },\n  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src', routerDirs: ['pages'] }),\n];");
  it.each([
    ['react-vite, warn', 'applied', () => applyFsdEslintConfig(web, 'warn'), {}],
    ['react-vite, error', 'applied', () => applyFsdEslintConfig(web, 'error'), {}],
    ['Next.js, warn (routerDirs)', 'applied', () => applyFsdEslintConfig(web, 'warn', 'src', { routerDirs: ['pages'] }), {}],
    ['Next.js, error', 'applied', () => applyFsdEslintConfig(web, 'error', 'src', { routerDirs: ['pages'] }), {}],
    ['Expo, warn (platformSuffixes)', 'applied', () => applyFsdEslintConfig(web, 'warn', 'src', { platformSuffixes: ['ios', 'android', 'native', 'web'] }), {}],
    ['Next.js, warn, CRLF file', 'applied', () => applyFsdEslintConfig(crlf, 'warn', 'src', { routerDirs: ['pages'] }), { endOfLine: 'crlf' }],
    ['add-storybook', 'applied', () => applyStorybookEslintConfig(web), {}],
    ['Next.js, the one-line entry 0.9.x wrote, run again', 'already-applied', () => applyFsdEslintConfig(oneLine, 'warn', 'src', { routerDirs: ['pages'] }), {}],
  ] as const)('%s → %s', (_, status, apply, options) => {
    const result = apply();
    expect(result.status).toBe(status);
    // written text comes out of Prettier unchanged; an entry already there is left as it is
    if (result.status === 'applied') expect(prettier([result.text], { singleQuote: true, ...options })).toEqual([result.text]);
  });
});
