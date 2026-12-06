import { addApiLintRule } from './api-lint.ts';

const RULE = {
  importName: '@acme/shared-types/generated',
  lines: ['{', "  files: ['**/*.ts'],", "  rules: { 'no-restricted-imports': ['error', '@acme/shared-types/generated'] },", '}'],
};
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
