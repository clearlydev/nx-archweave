import { apiLintReportLines, apiLintRule } from './api-lint.ts';

const MESSAGE =
  "Use this app's own DTOs: @acme/shared-types/generated is built from this app's document, after the app builds. Stuck on a type that doesn't exist yet? Remove the use, build, then put it back.";

describe('add-openapi api lint rule', () => {
  it('restricts <pkg>/generated in the api with the reason and the way out', () => {
    const rule = apiLintRule('@acme/shared-types');
    expect(rule.importName).toBe('@acme/shared-types/generated');
    // the lines are one config object, valid JavaScript
    const config = new Function(`return ${rule.lines.join('\n')};`)();
    expect(config).toEqual({
      files: ['**/*.ts'],
      rules: { 'no-restricted-imports': ['error', { paths: [{ name: '@acme/shared-types/generated', message: MESSAGE }] }] },
    });
  });

  it("puts the message on its own line, as Prettier's default printWidth (80) breaks it", () => {
    const { lines } = apiLintRule('@acme/shared-types');
    const at = lines.indexOf('            message:');
    expect(at).toBeGreaterThan(-1);
    expect(lines[at + 1]).toBe(`              ${JSON.stringify(MESSAGE)},`);
  });

  it('reports the lines to add when the config is not the one Nx writes', () => {
    const lines = apiLintReportLines('@acme/shared-types', 'apps/api/eslint.config.mjs');
    expect(lines[0]).toBe('Add this object to the config array in apps/api/eslint.config.mjs, so the api keeps using its own DTOs:');
    expect(lines.slice(1)).toEqual(apiLintRule('@acme/shared-types').lines);
  });
});
