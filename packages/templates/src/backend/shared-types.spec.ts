import {
  SHARED_TYPES_ENTRY_COMMENT,
  sharedTypesApiTypesContent,
  sharedTypesExports,
  sharedTypesGeneratedExport,
  sharedTypesIndexContent,
  sharedTypesPackageJsonContent,
  sharedTypesSubpathIndexContent,
} from './shared-types.ts';

describe('shared-types library content', () => {
  it('ships a demonstrative ApiHealthResponse type, under a comment that sends API types to add-openapi', () => {
    expect(sharedTypesApiTypesContent('@org/shared-types')).toBe(
      [
        '// Types the frontend and the backend share.',
        "// API request and response types don't belong here once add-openapi is set up: it",
        "// generates them from the api's OpenAPI document into src/generated.ts, the frontend",
        "// imports them from '@org/shared-types/generated', and the api keeps its own DTOs.",
        "// lib/ is for shared types that aren't part of the API (enums, constants, domain values).",
        '// Without add-openapi, an API shape written by hand goes here, like this one: the api',
        '// returns it from GET /api/health and the frontend reads the same shape.',
        'export interface ApiHealthResponse {',
        "  status: 'ok';",
        '}',
        '',
      ].join('\n'),
    );
  });

  it('barrel re-exports the api-types module with an ESM .js specifier', () => {
    expect(sharedTypesIndexContent()).toBe("export * from './lib/api-types.js';\n");
  });

  it('package.json is a source-exported workspace package tagged scope:shared', () => {
    const parsed = JSON.parse(sharedTypesPackageJsonContent('@org/shared-types'));
    expect(parsed.name).toBe('@org/shared-types');
    expect(parsed.private).toBe(true);
    expect(parsed.exports['.'].import).toBe('./src/index.ts');
    expect(parsed.nx.projectType).toBe('library');
    expect(parsed.nx.tags).toEqual(['scope:shared']);
    expect(parsed.nx.targets).toEqual({});
  });

  // Turbopack can't map a relative `.js` re-export to its `.ts` file, so a Next.js app importing a
  // value from the package failed its build; a re-export through the package's own subpath resolves.
  it('the subpath entry re-exports api-types through the package name, with no relative import', () => {
    const entry = sharedTypesSubpathIndexContent('@org/shared-types');
    // @nx/enforce-module-boundaries reports a project importing itself by name and suggests a
    // relative import — the one Turbopack can't resolve. The comment names no rule: a workspace
    // without @nx/eslint-plugin would report an unknown rule in it as an error.
    expect(entry).toBe("/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */\nexport * from '@org/shared-types/lib/api-types';\n");
    expect(SHARED_TYPES_ENTRY_COMMENT).toBe('/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */');
    expect(entry).not.toMatch(/['"]\.{1,2}\//);
  });

  it('subpath exports name the entry and every lib file; relative exports keep the 0.7 entry only', () => {
    const file = (path: string) => ({ types: path, import: path, default: path });
    expect(sharedTypesExports('subpath')).toEqual({
      '.': file('./src/index.ts'),
      './lib/*': file('./src/lib/*.ts'),
    });
    expect(sharedTypesExports('relative')).toEqual({ '.': file('./src/index.ts') });
    expect(JSON.parse(sharedTypesPackageJsonContent('@org/shared-types', 'scope:shared', 'subpath')).exports).toEqual(sharedTypesExports('subpath'));
    expect(JSON.parse(sharedTypesPackageJsonContent('@org/shared-types')).exports).toEqual(sharedTypesExports('relative'));
  });

  // add-backend leaves it out: src/generated.ts exists only once add-openapi's generate-api has run.
  it("the generated file's exports entry is a separate one, for add-openapi", () => {
    const file = (path: string) => ({ types: path, import: path, default: path });
    expect(sharedTypesGeneratedExport()).toEqual({ './generated': file('./src/generated.ts') });
  });
});
