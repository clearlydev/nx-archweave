/** What one frontend app's orval entry is built from: workspace-relative paths, no leading `./`. */
export interface OrvalAppEntryOptions {
  /** The app's Nx project name, which `orval --project` takes. */
  name: string;
  sourceRoot: string;
  /** The tsconfig orval reads the app's import style from. */
  tsconfig: string;
  sharedTypesPackage: string;
  sharedTypesRoot: string;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const objectKey = (name: string): string => (IDENTIFIER.test(name) ? name : `'${name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);

/** Prettier's print width in a new Nx workspace: a string property that doesn't fit goes on the
 * line after its key — unless the key is shorter than the tab width plus 3, which Prettier never
 * breaks after. */
const PRINT_WIDTH = 80;
const SHORT_KEY = 2 + 3;
const stringProperty = (indent: string, key: string, value: string): string => {
  const line = `${indent}${key}: '${value}',`;
  return line.length <= PRINT_WIDTH || key.length < SHORT_KEY ? line : `${indent}${key}:\n${indent}  '${value}',`;
};

/**
 * One app's entry in the orval config: the client in the app's `shared/api/generated` (tags-split,
 * React Query, the app's fetch wrapper as the mutator) and the types in shared-types'
 * `src/generated.ts`, imported through `<pkg>/generated`. `clean` empties only that generated
 * folder (and rewrites generated.ts), so a removed tag leaves no stale file behind. Written the way
 * Prettier prints it: nested objects stay expanded, a long path goes below its key.
 */
export function orvalAppEntry(options: OrvalAppEntryOptions): string {
  const api = `./${options.sourceRoot}/shared/api`;
  return [
    `  ${objectKey(options.name)}: {`,
    '    input: {',
    stringProperty('      ', 'target', `./${options.sharedTypesRoot}/openapi/api.json`),
    '    },',
    '    output: {',
    "      mode: 'tags-split',",
    stringProperty('      ', 'target', `${api}/generated/api.ts`),
    "      client: 'react-query',",
    "      httpClient: 'fetch',",
    '      clean: true,',
    stringProperty('      ', 'tsconfig', `./${options.tsconfig}`),
    '      schemas: {',
    stringProperty('        ', 'path', `./${options.sharedTypesRoot}/src/generated.ts`),
    "        mode: 'single',",
    stringProperty('        ', 'importPath', `${options.sharedTypesPackage}/generated`),
    '      },',
    '      override: {',
    '        mutator: {',
    stringProperty('          ', 'path', `${api}/fetcher.ts`),
    "          name: 'apiFetch',",
    '        },',
    '      },',
    '    },',
    '  },',
    '',
  ].join('\n');
}

/** A new orval.config.mjs holding `entries` (rendered by orvalAppEntry). */
export function orvalConfigFile(entries: string, sharedTypesProject: string): string {
  return [
    "// orval: one entry per frontend app, written by add-openapi. Each entry generates the app's",
    '// client in src/shared/api/generated (emptied first on every run) and the types in',
    "// shared-types' src/generated.ts, which every entry writes the same way.",
    `// Run it through Nx: nx run ${sharedTypesProject}:generate-api`,
    'export default {',
    `${entries}};`,
    '',
  ].join('\n');
}
