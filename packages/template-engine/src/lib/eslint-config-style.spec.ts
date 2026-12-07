import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { apiLintRule } from '@nx-archweave/templates';
import { applyBoundaryConstraints } from '../backend/eslint-boundaries.ts';
import { addApiLintRule } from '../openapi/api-lint.ts';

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
