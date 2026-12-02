import { insertConfigEntries } from './eslint-config-array.ts';

const NX_REACT = "import nx from '@nx/eslint-plugin';\nimport baseConfig from '../../eslint.config.mjs';\n\nexport default [\n  ...baseConfig,\n  ...nx.configs['flat/react'],\n];\n";
const NAMED = "import nx from '@nx/eslint-plugin';\n\nconst eslintConfig = [\n    ...nx.configs['flat/react'],\n    { rules: {} }\n];\n\nexport default eslintConfig;\n";

describe('insertConfigEntries', () => {
  it('puts the imports after the last import and the entries at the end of `export default [`', () => {
    expect(insertConfigEntries(NX_REACT, ["import a from 'a';"], ['...a.x,', '{ b: 1 },'])).toEqual({
      status: 'applied',
      text: "import nx from '@nx/eslint-plugin';\nimport baseConfig from '../../eslint.config.mjs';\nimport a from 'a';\n\nexport default [\n  ...baseConfig,\n  ...nx.configs['flat/react'],\n  ...a.x,\n  { b: 1 },\n];\n",
    });
  });

  it('a named array exported by name, adding the comma the last element lacks', () => {
    const result = insertConfigEntries(NAMED, ["import a from 'a';"], ['...a.x,']);
    expect(result).toEqual({
      status: 'applied',
      text: "import nx from '@nx/eslint-plugin';\nimport a from 'a';\n\nconst eslintConfig = [\n    ...nx.configs['flat/react'],\n    { rules: {} },\n  ...a.x,\n];\n\nexport default eslintConfig;\n",
    });
  });

  it('no imports to add: only the entries', () => {
    expect(insertConfigEntries(NX_REACT, [], ['{ b: 1 },'])).toMatchObject({ status: 'applied', text: expect.stringContaining("  { b: 1 },\n];") });
  });

  it('an unknown shape', () => {
    expect(insertConfigEntries('module.exports = [];\n', [], ['{ b: 1 },'])).toEqual({ status: 'unrecognized' });
  });

  it('keeps CRLF line endings', () => {
    const result = insertConfigEntries(NX_REACT.replace(/\n/g, '\r\n'), ["import a from 'a';"], ['{ b: 1 },']);
    expect(result.status === 'applied' && result.text.split('\r\n').length).toBe(NX_REACT.split('\n').length + 2);
  });
});
