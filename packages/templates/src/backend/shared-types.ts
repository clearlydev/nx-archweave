/**
 * Content for the generated `libs/shared-types` library (shape verified end-to-end on
 * 2026-10-05).
 *
 * The library is a PACKAGE.JSON workspace project — the same shape the Nx
 * fullstack template uses for its own libs (source-exported, private, tagged
 * via the nx field). A project.json/tsconfig-paths shape broke the modern TS
 * setup outright (TS5090: paths without baseUrl), so the package link IS the
 * wiring; a tsconfig path alias is only an extra for classic setups that
 * already carry a baseUrl.
 */

/** The 0.7 entry: a relative re-export. Kept for workspaces that link the lib through
 * tsconfig.base.json paths, where the package's own subpaths aren't in the alias. */
export function sharedTypesIndexContent(): string {
  return `export * from './lib/api-types.js';\n`;
}

/** The entry re-exports through the package's own subpaths, with no relative import: Turbopack
 * can't map a relative `.js` re-export to its `.ts` file, so a Next.js app importing a value
 * failed its build. A new lib file gets one more line, `export * from '<pkg>/lib/<file>'`. */
export function sharedTypesSubpathIndexContent(packageName: string): string {
  return `${SHARED_TYPES_ENTRY_COMMENT}\nexport * from '${packageName}/lib/api-types';\n`;
}

/** First line of the subpath entry. @nx/enforce-module-boundaries reports a project importing
 * itself by name and suggests a relative import — the one Turbopack can't resolve. It names no
 * rule: ESLint reports an unknown rule in a disable comment as an error, and a workspace without
 * @nx/eslint-plugin would hit that (there the comment is only an unused-directive warning). */
export const SHARED_TYPES_ENTRY_COMMENT =
  '/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */';

export type SharedTypesEntry = 'subpath' | 'relative';

type SharedTypesExport = { types: string; import: string; default: string };
const exportOf = (path: string): SharedTypesExport => ({ types: path, import: path, default: path });

/** package.json `exports`: the entry, plus — for the subpath entry — the generated file and every
 * lib file, so adding a lib file needs no change here. */
export function sharedTypesExports(entry: SharedTypesEntry): Record<string, SharedTypesExport> {
  return entry === 'subpath'
    ? { '.': exportOf('./src/index.ts'), ...sharedTypesGeneratedExport(), './lib/*': exportOf('./src/lib/*.ts') }
    : { '.': exportOf('./src/index.ts') };
}

/** The exports entry for the file add-openapi's generate-api writes. add-openapi adds it where a
 * lib's exports lack it. */
export function sharedTypesGeneratedExport(): { './generated': SharedTypesExport } {
  return { './generated': exportOf('./src/generated.ts') };
}

export function sharedTypesApiTypesContent(): string {
  return [
    '// Types shared between the frontend and the backend live here.',
    '// Example: the api app returns this from GET /api/health, and the',
    '// frontend consumes the same shape — one definition, no drift.',
    'export interface ApiHealthResponse {',
    "  status: 'ok';",
    '}',
    '',
  ].join('\n');
}

/** @param packageName e.g. `@org/shared-types` — also the import specifier. */
/** `sharedTag` is the tag the shared role carries (`boundaries.tags.shared`). */
export function sharedTypesPackageJsonContent(packageName: string, sharedTag = 'scope:shared', entry: SharedTypesEntry = 'relative'): string {
  return `${JSON.stringify(
    {
      name: packageName,
      version: '0.0.1',
      private: true,
      type: 'module',
      main: './src/index.ts',
      types: './src/index.ts',
      exports: sharedTypesExports(entry),
      nx: {
        projectType: 'library',
        tags: [sharedTag],
        targets: {},
      },
    },
    null,
    2,
  )}\n`;
}
