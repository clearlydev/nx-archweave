import { execFileSync } from 'node:child_process';
import { orvalAppEntry, orvalConfigFile } from './orval-config.ts';

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });

const WEB = {
  name: '@acme/web',
  sourceRoot: 'apps/web/src',
  tsconfig: 'apps/web/tsconfig.app.json',
  sharedTypesPackage: '@acme/shared-types',
  sharedTypesRoot: 'libs/shared-types',
};

const WEB_ENTRY = [
  "  '@acme/web': {",
  '    input: {',
  "      target: './libs/shared-types/openapi/api.json',",
  '    },',
  '    output: {',
  "      mode: 'tags-split',",
  "      target: './apps/web/src/shared/api/generated/api.ts',",
  "      client: 'react-query',",
  "      httpClient: 'fetch',",
  '      clean: true,',
  "      tsconfig: './apps/web/tsconfig.app.json',",
  '      schemas: {',
  "        path: './libs/shared-types/src/generated.ts',",
  "        mode: 'single',",
  "        importPath: '@acme/shared-types/generated',",
  '      },',
  '      override: {',
  '        mutator: {',
  "          path: './apps/web/src/shared/api/fetcher.ts',",
  "          name: 'apiFetch',",
  '        },',
  '      },',
  '    },',
  '  },',
  '',
].join('\n');

describe('orval config text', () => {
  it("orvalAppEntry renders one app's output with tags-split, react-query, the app fetcher and schemas single at <pkg>/generated", () => {
    expect(orvalAppEntry(WEB)).toBe(WEB_ENTRY);
  });

  it("orvalAppEntry cleans only the app's shared/api/generated", () => {
    const entry = orvalAppEntry({ ...WEB, name: 'admin', sourceRoot: 'apps/admin/src' });
    expect(entry).toContain('      clean: true,\n');
    expect(entry).toContain("      target: './apps/admin/src/shared/api/generated/api.ts',\n");
  });

  it('orvalAppEntry quotes a name that is not an identifier', () => {
    expect(orvalAppEntry({ ...WEB, name: 'web' }).split('\n')[0]).toBe('  web: {');
    expect(orvalAppEntry(WEB).split('\n')[0]).toBe("  '@acme/web': {");
  });

  it("orvalConfigFile and orvalAppEntry write what Prettier leaves as it is, with a new Nx workspace's settings", () => {
    const long = {
      name: '@a-very-long-organisation-name/a-very-long-frontend-application-name',
      sourceRoot: 'apps/a-very-long-folder-name/a-very-long-frontend-application-name/src',
      tsconfig: 'apps/a-very-long-folder-name/a-very-long-frontend-application-name/tsconfig.app.json',
      sharedTypesPackage: '@a-very-long-organisation-name/a-very-long-shared-types-package',
      sharedTypesRoot: 'libs/a-very-long-folder-name/a-very-long-shared-types-folder',
    };
    for (const entries of [orvalAppEntry(WEB), orvalAppEntry(long), orvalAppEntry(WEB) + orvalAppEntry({ ...WEB, name: 'admin', sourceRoot: 'apps/admin/src' })]) {
      const file = orvalConfigFile(entries, '@acme/shared-types');
      expect(prettier('orval.config.mjs', file)).toBe(file);
    }
  });

  it('orvalConfigFile writes a new orval.config.mjs: a header and one default-exported object', () => {
    expect(orvalConfigFile(WEB_ENTRY, '@acme/shared-types')).toBe(
      [
        '// orval: one entry per frontend app, written by add-openapi. Each entry generates the app\'s',
        '// client in src/shared/api/generated (emptied first on every run) and the types in',
        '// shared-types\' src/generated.ts, which every entry writes the same way.',
        '// Run it through Nx: nx run @acme/shared-types:generate-api',
        'export default {',
        WEB_ENTRY + '};',
        '',
      ].join('\n'),
    );
  });
});
