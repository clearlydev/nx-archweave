import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { addApiLintRule } from './api-lint.ts';

/** The rule in the quote it is asked for, as templates' apiLintRule renders it. */
const RULE = (q: string) => ({
  importName: '@acme/shared-types/generated',
  lines: ['{', `  files: [${q}**/*.ts${q}],`, `  rules: { ${q}no-restricted-imports${q}: [${q}error${q}, ${q}@acme/shared-types/generated${q}] },`, '}'],
});
const nxApiConfig = (variant: string) => readFileSync(join(__dirname, '../lib/__fixtures__/nx-24.1.1', variant, 'api.config.mjs.txt'), 'utf-8');
const NX = ["import baseConfig from '../../eslint.config.mjs';", '', 'const eslintConfig = [...baseConfig];', '', 'export default eslintConfig;', ''].join('\n');
const WITH_RULE = [
  "import baseConfig from '../../eslint.config.mjs';",
  '',
  'const eslintConfig = [',
  '  ...baseConfig,',
  '  {',
  "    files: ['**/*.ts'],",
  "    rules: { 'no-restricted-imports': ['error', '@acme/shared-types/generated'] },",
  '  },',
  '];',
  '',
  'export default eslintConfig;',
  '',
].join('\n');

describe('add-openapi api lint rule edit', () => {
  it("adds no-restricted-imports for <pkg>/generated to Nx's app eslint config", () => {
    expect(addApiLintRule(NX, RULE)).toEqual({ status: 'applied', text: WITH_RULE });
    expect(addApiLintRule(NX.replace(/\n/g, '\r\n'), RULE)).toEqual({ status: 'applied', text: WITH_RULE.replace(/\n/g, '\r\n') });
    // a comment that names the package is not the rule
    const commented = NX.replace('const eslintConfig', "// '@acme/shared-types/generated' is restricted below\nconst eslintConfig");
    expect(addApiLintRule(commented, RULE).status).toBe('applied');
  });

  it('is already-applied on its own output', () => {
    expect(addApiLintRule(WITH_RULE, RULE)).toEqual({ status: 'already-applied' });
  });

  // Nx writes the api config with double quotes where nothing reformats them; the rule follows the
  // config's import line's quote and its `...baseConfig` line's indentation
  it('Nx 24.1.1 without Prettier: double quotes, 4-space indentation', () => {
    expect(addApiLintRule(nxApiConfig('no-prettier'), RULE)).toEqual({
      status: 'applied',
      text: [
        'import baseConfig from "../../eslint.config.mjs";',
        '',
        'const eslintConfig = [',
        '    ...baseConfig,',
        '    {',
        '        files: ["**/*.ts"],',
        '        rules: { "no-restricted-imports": ["error", "@acme/shared-types/generated"] },',
        '    },',
        '];',
        '',
        'export default eslintConfig;',
        '',
      ].join('\n'),
    });
  });

  it("Prettier's default: double quotes, the array on one line, 2-space indentation", () => {
    expect(addApiLintRule(nxApiConfig('prettier-default'), RULE)).toEqual({ status: 'applied', text: WITH_RULE.replace(/'/g, '"') });
  });

  it('a config already carrying the rule in double quotes is already-applied', () => {
    expect(addApiLintRule(WITH_RULE.replace(/'/g, '"'), RULE)).toEqual({ status: 'already-applied' });
  });

  it('reports the lines for a config of another shape', () => {
    for (const text of [
      "import baseConfig from '../../eslint.config.mjs';\n\nexport default [...baseConfig];\n",
      NX.replace('[...baseConfig]', '[...baseConfig, { rules: {} }]'),
      "import nx from '@nx/eslint-plugin';\n\nconst eslintConfig = [...nx.configs['flat/base']];\n\nexport default eslintConfig;\n",
      '',
    ]) {
      expect(addApiLintRule(text, RULE)).toEqual({ status: 'unrecognized', reason: 'not-nx-app-config' });
    }
  });
});
