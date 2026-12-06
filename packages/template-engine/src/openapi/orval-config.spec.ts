import { appendOrvalEntry, ORVAL_CONFIG_FILES } from './orval-config.ts';

const entry = (name: string, dir: string): string =>
  [
    `  ${name}: {`,
    "    input: { target: './libs/shared-types/openapi/api.json' },",
    `    output: { target: './apps/${dir}/src/shared/api/generated/api.ts', clean: true },`,
    '  },',
    '',
  ].join('\n');

const WEB = entry('web', 'web');
const ADMIN = entry('admin', 'admin');
const CONFIG = ['// orval config', 'export default {', WEB + '};', ''].join('\n');

describe('appendOrvalEntry', () => {
  it('lists the config files orval looks for', () => {
    expect(ORVAL_CONFIG_FILES).toEqual(['orval.config.ts', 'orval.config.js', 'orval.config.mjs', 'orval.config.mts']);
  });

  it('appends the app to a default-exported object literal', () => {
    expect(appendOrvalEntry(CONFIG, 'admin', ADMIN)).toEqual({ status: 'applied', text: ['// orval config', 'export default {', WEB + ADMIN + '};', ''].join('\n') });
  });

  it('adds the missing comma after the last entry', () => {
    const noComma = CONFIG.replace('  },\n};', '  }\n};');
    expect(appendOrvalEntry(noComma, 'admin', ADMIN)).toEqual({
      status: 'applied',
      text: ['// orval config', 'export default {', WEB + ADMIN + '};', ''].join('\n'),
    });
  });

  it('appends into an empty object', () => {
    expect(appendOrvalEntry('export default {};\n', 'admin', ADMIN)).toEqual({ status: 'applied', text: `export default {\n${ADMIN}};\n` });
  });

  it('is already-applied when the same entry is there', () => {
    expect(appendOrvalEntry(CONFIG, 'web', WEB)).toEqual({ status: 'already-applied' });
  });

  it('refuses an app name that is already there', () => {
    expect(appendOrvalEntry(CONFIG, 'web', entry('web', 'other'))).toEqual({ status: 'name-taken' });
    const quoted = "export default {\n  '@acme/web': { input: './a.json' },\n};\n";
    expect(appendOrvalEntry(quoted, '@acme/web', "  '@acme/web': { input: './b.json' },\n")).toEqual({ status: 'name-taken' });
    const shorthand = 'const web = {};\nexport default {\n  web,\n};\n';
    expect(appendOrvalEntry(shorthand, 'web', WEB)).toEqual({ status: 'name-taken' });
  });

  it("reports a config it can't read (defineConfig, a function, a Promise, a variable, a spread, a computed key)", () => {
    const cases: [string, string][] = [
      ["import { defineConfig } from 'orval';\nexport default defineConfig({\n" + WEB + '});\n', 'no-default-object'],
      ['export default () => ({\n' + WEB + '});\n', 'no-default-object'],
      ['export default Promise.resolve({});\n', 'no-default-object'],
      ['const config = {};\nexport default config;\n', 'no-default-object'],
      ['module.exports = {\n' + WEB + '};\n', 'no-default-object'],
      ['const base = {};\nexport default {\n  ...base,\n' + WEB + '};\n', 'spread'],
      ["const name = 'web';\nexport default {\n  [name]: {},\n};\n", 'computed-key'],
    ];
    for (const [text, reason] of cases) expect(appendOrvalEntry(text, 'admin', ADMIN)).toEqual({ status: 'unrecognized', reason });
  });

  it('ignores braces, keys and exports inside strings and comments', () => {
    const tricky = [
      '// export default { admin: {} };',
      'export default {',
      "  web: { input: { target: './openapi/{version}.json' }, note: 'admin: }' },",
      '  /* admin: { } */',
      '};',
      '',
    ].join('\n');
    const result = appendOrvalEntry(tricky, 'admin', ADMIN);
    expect(result).toEqual({ status: 'applied', text: tricky.replace('  /* admin: { } */\n};', `  /* admin: { } */\n${ADMIN}};`) });
  });

  it('keeps CRLF line endings', () => {
    const crlf = CONFIG.replace(/\n/g, '\r\n');
    expect(appendOrvalEntry(crlf, 'admin', ADMIN)).toEqual({
      status: 'applied',
      text: ['// orval config', 'export default {', WEB + ADMIN + '};', ''].join('\n').replace(/\n/g, '\r\n'),
    });
  });
});
