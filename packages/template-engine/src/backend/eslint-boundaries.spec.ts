import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyBoundaryConstraints,
  buildBoundarySnippet,
  classifyBoundaryConstraints,
  SCOPE_CONSTRAINTS, loadsNxEslintPlugin } from './eslint-boundaries.ts';

const FIXTURES = join(__dirname, '../../../../tools/fixtures/eslint-configs');
const read = (name: string) => readFileSync(join(FIXTURES, name), 'utf-8');

describe('SCOPE_CONSTRAINTS', () => {
  it('encodes the deny scheme: the two sides may never import each other, shared stays side-free', () => {
    expect(SCOPE_CONSTRAINTS).toEqual([
      { sourceTag: 'scope:frontend', notDependOnLibsWithTags: ['scope:backend'] },
      { sourceTag: 'scope:backend', notDependOnLibsWithTags: ['scope:frontend'] },
      { sourceTag: 'scope:shared', notDependOnLibsWithTags: ['scope:frontend', 'scope:backend'] },
    ]);
  });
});

describe('applyBoundaryConstraints', () => {
  it('replaces the Nx allow-all block with the scope constraints', () => {
    const result = applyBoundaryConstraints(read('nx-default.config.mjs'));
    expect(result.status).toBe('applied');
    if (result.status === 'applied') {
      expect(result.text).toContain("sourceTag: 'scope:frontend'");
      expect(result.text).toContain("notDependOnLibsWithTags: ['scope:backend']");
      // the allow-all baseline deliberately survives, exactly once, below our rules
      expect(result.text.match(/sourceTag:\s*'\*'/g)).toHaveLength(1);
      // everything outside the depConstraints block is untouched
      expect(result.text).toContain("allow: ['^.*/eslint(\\\\.base)?\\\\.config\\\\.[cm]?js$']");
    }
  });

  it('is idempotent — our constraints are detected, not re-applied', () => {
    expect(applyBoundaryConstraints(read('already-applied.config.mjs')).status).toBe('already-applied');
  });

  it('applying its own output reports already-applied', () => {
    const first = applyBoundaryConstraints(read('nx-default.config.mjs'));
    expect(first.status).toBe('applied');
    if (first.status === 'applied') {
      expect(applyBoundaryConstraints(first.text).status).toBe('already-applied');
    }
  });

  it('never touches an unrecognized config', () => {
    const result = applyBoundaryConstraints(read('custom-unrecognized.config.mjs'));
    expect(result).toEqual({ status: 'unrecognized' });
  });
});

describe('classifyBoundaryConstraints (doctor)', () => {
  it('classifies enforced / allow-all / unknown', () => {
    expect(classifyBoundaryConstraints(read('already-applied.config.mjs'))).toBe('enforced');
    expect(classifyBoundaryConstraints(read('nx-default.config.mjs'))).toBe('allow-all');
    expect(classifyBoundaryConstraints('module.exports = {}')).toBe('unknown');
  });

  it('classifies a user-customized depConstraints block as unknown, not allow-all', () => {
    expect(classifyBoundaryConstraints(read('custom-unrecognized.config.mjs'))).toBe('unknown');
  });
});

describe('buildBoundarySnippet', () => {
  it('renders a paste-ready block naming all three scopes', () => {
    const snippet = buildBoundarySnippet();
    expect(snippet).toContain('scope:frontend');
    expect(snippet).toContain('scope:backend');
    expect(snippet).toContain('scope:shared');
    expect(snippet).toContain('depConstraints');
  });
});

describe('applyBoundaryConstraints — hardening', () => {
  it('ignores a commented-out allow-all block and replaces the real one', () => {
    const original = read('commented-out-block.config.mjs');
    const result = applyBoundaryConstraints(original);
    expect(result.status).toBe('applied');
    if (result.status === 'applied') {
      expect(result.text).toContain('kept around commented out'); // comment preserved
      expect(result.text).toContain("sourceTag: 'scope:backend'");
      // the only remaining allow-all text lives inside the comment
      const uncommented = result.text
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('//'))
        .join('\n');
      // one wildcard remains by design: the appended baseline (the original
      // allow-all block itself was consumed by the replacement)
      expect(uncommented.match(/sourceTag:\s*'\*'/g)).toHaveLength(1);
      expect(uncommented).toContain('notDependOnLibsWithTags');
    }
  });

  it('marker plus a wildcard elsewhere counts as enforced — conjunctive semantics', () => {
    // Under enforce-module-boundaries, every matching constraint must pass, so
    // our deny rules bite even when an allow-all baseline coexists.
    const original = read('mixed-marker-allowall.config.mjs');
    expect(applyBoundaryConstraints(original)).toEqual({ status: 'already-applied' });
    expect(classifyBoundaryConstraints(original)).toBe('enforced');
  });

  it('refuses when more than one allow-all block exists', () => {
    const doubled = read('nx-default.config.mjs') + read('nx-default.config.mjs');
    expect(applyBoundaryConstraints(doubled)).toEqual({ status: 'unrecognized' });
  });

  it('keeps CRLF line endings in the replacement block', () => {
    const crlf = read('nx-default.config.mjs').replace(/\n/g, '\r\n');
    const result = applyBoundaryConstraints(crlf);
    expect(result.status).toBe('applied');
    if (result.status === 'applied') {
      expect(result.text).toContain("sourceTag: 'scope:frontend',\r\n");
      expect(result.text).not.toMatch(/[^\r]\n/); // no stray LF-only lines
    }
  });
});

describe('buildBoundarySnippet — applied shape', () => {
  it('emits the applied single-quoted shape, so pasting it satisfies the marker', () => {
    const snippet = buildBoundarySnippet();
    expect(snippet).toContain("sourceTag: 'scope:frontend'"); // APPLIED_MARKER literal
    expect(snippet).toContain("notDependOnLibsWithTags: ['scope:backend']");
    expect(classifyBoundaryConstraints(snippet)).toBe('enforced');
  });
});

describe('loadsNxEslintPlugin', () => {
  it('reads the Nx plugin from a flat config that imports it or spreads nx.configs', () => {
    expect(loadsNxEslintPlugin("import nx from '@nx/eslint-plugin';\nexport default [...nx.configs['flat/base']];\n")).toBe(true);
    expect(loadsNxEslintPlugin("const nx = require('@nx/eslint-plugin');\nmodule.exports = [...nx.configs['flat/base']];\n")).toBe(true);
    expect(loadsNxEslintPlugin("import base from '../../eslint.config.mjs';\nexport default [...base, ...nx.configs['flat/react']];\n")).toBe(true);
  });

  it('does not take a config without it, or one that only names it in a comment', () => {
    expect(loadsNxEslintPlugin("import tseslint from 'typescript-eslint';\nexport default [{ files: ['**/*.ts'] }];\n")).toBe(false);
    expect(loadsNxEslintPlugin("// we dropped @nx/eslint-plugin and nx.configs\nexport default [];\n")).toBe(false);
  });
});

// Nx writes its configs with double quotes where nothing reformats them to single ones: no
// Prettier, or Prettier with its default quotes. The block is recognised in either quote, and
// the constraints are written in the matched block's own quote and indentation.
describe('applyBoundaryConstraints — double quotes, in the block\'s own style', () => {
  const nx = (variant: string) => readFileSync(join(__dirname, '../lib/__fixtures__/nx-24.1.1', variant, 'root.config.mjs.txt'), 'utf-8');
  const quoteCount = (text: string, quote: string) => text.split(quote).length - 1;

  it("Nx 24.1.1 without Prettier: double quotes and 4-space steps, as the block has them", () => {
    const input = nx('no-prettier');
    const result = applyBoundaryConstraints(input);
    if (result.status !== 'applied') throw new Error(result.status);
    expect(result.text).toContain(
      [
        '                    depConstraints: [',
        '                        {',
        '                            sourceTag: "scope:frontend",',
        '                            notDependOnLibsWithTags: ["scope:backend"],',
        '                        },',
      ].join('\n'),
    );
    expect(result.text).toContain('                            onlyDependOnLibsWithTags: ["*"],');
    expect(quoteCount(result.text, "'")).toBe(quoteCount(input, "'"));
    expect(classifyBoundaryConstraints(result.text)).toBe('enforced');
    expect(applyBoundaryConstraints(result.text).status).toBe('already-applied');
  });

  it("Prettier's default (double quotes, 2-space steps)", () => {
    const result = applyBoundaryConstraints(nx('prettier-default'));
    if (result.status !== 'applied') throw new Error(result.status);
    expect(result.text).toContain('            {\n              sourceTag: "scope:frontend",\n              notDependOnLibsWithTags: ["scope:backend"],\n            },');
  });

  it("mixed quotes inside the block are recognised; the constraints take sourceTag's quote", () => {
    const config = 'export default [{ rules: { r: ["error", { depConstraints: [{ sourceTag: "*", onlyDependOnLibsWithTags: [\'*\'] }] }] } }];\n';
    const result = applyBoundaryConstraints(config);
    if (result.status !== 'applied') throw new Error(result.status);
    expect(result.text).toContain('sourceTag: "scope:frontend"');
    expect(result.text).toContain('notDependOnLibsWithTags: ["scope:backend"]');
  });

  it('keeps CRLF line endings with double quotes', () => {
    const result = applyBoundaryConstraints(nx('prettier-default').replace(/\n/g, '\r\n'));
    if (result.status !== 'applied') throw new Error(result.status);
    expect(result.text.replace(/\r\n/g, '')).not.toContain('\n');
    expect(result.text).toContain('sourceTag: "scope:frontend",\r\n');
  });

  it('a double-quoted allow-all block inside a comment is not the block', () => {
    const real = nx('prettier-default');
    const commentedOnly = real.replace(/depConstraints: \[[\s\S]*?\],\n(\s*)\}/, (m, indent) => `/* depConstraints: [{ sourceTag: "*", onlyDependOnLibsWithTags: ["*"] }] */\n${indent}}`);
    expect(commentedOnly).not.toBe(real);
    expect(applyBoundaryConstraints(commentedOnly).status).toBe('unrecognized');
    const both = real.replace('depConstraints: [', '// depConstraints: [{ sourceTag: "*", onlyDependOnLibsWithTags: ["*"] }],\n          depConstraints: [');
    const result = applyBoundaryConstraints(both);
    expect(result.status).toBe('applied');
    if (result.status === 'applied') expect(result.text).toContain('// depConstraints: [{ sourceTag: "*", onlyDependOnLibsWithTags: ["*"] }],');
  });

  it('refuses two double-quoted allow-all blocks', () => {
    const block = 'depConstraints: [{ sourceTag: "*", onlyDependOnLibsWithTags: ["*"] }]';
    expect(applyBoundaryConstraints(`export default [{ a: { ${block} } }, { b: { ${block} } }];\n`).status).toBe('unrecognized');
  });

  it('deny rules merged by hand in double quotes count as enforced (doctor passes, nothing is re-applied)', () => {
    const merged = nx('no-prettier').replace(
      'depConstraints: [',
      'depConstraints: [ { sourceTag: "scope:frontend", notDependOnLibsWithTags: ["scope:backend"] }, { sourceTag: "scope:backend", notDependOnLibsWithTags: ["scope:frontend"] }, { sourceTag: "scope:shared", notDependOnLibsWithTags: ["scope:frontend", "scope:backend"] }, ',
    );
    expect(classifyBoundaryConstraints(merged)).toBe('enforced');
    expect(applyBoundaryConstraints(merged).status).toBe('already-applied');
  });
});
