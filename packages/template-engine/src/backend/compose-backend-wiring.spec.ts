import {
  addSharedTypesNpmWorkspace,
  addSharedTypesWorkspaceGlob,
  composeBackendWiring,
  entryImportsItself,
  planGeneratedExport,
  planSharedTypesSubpathEntry,
  sharedTypesLayout,
} from './compose-backend-wiring.ts';

describe('composeBackendWiring', () => {
  it('produces the three shared-types files as a package.json workspace project', () => {
    const wiring = composeBackendWiring({ workspaceName: 'my-app' });
    expect(wiring.sharedTypesFiles.map((f) => f.filePath)).toEqual([
      'libs/shared-types/package.json',
      'libs/shared-types/src/index.ts',
      'libs/shared-types/src/lib/api-types.ts',
    ]);
    const pkg = JSON.parse(wiring.sharedTypesFiles[0].content);
    expect(pkg.nx.tags).toEqual(['scope:shared']);
    expect(pkg.exports['.'].import).toBe('./src/index.ts');
  });

  it('writes the subpath entry and exports when asked; the relative 0.7 entry otherwise', () => {
    const files = (entry?: 'subpath' | 'relative') =>
      Object.fromEntries(composeBackendWiring({ workspaceName: '@org/source', ...(entry ? { entry } : {}) }).sharedTypesFiles.map((f) => [f.filePath, f.content]));
    const subpath = files('subpath');
    expect(subpath['libs/shared-types/src/index.ts']).toBe("/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */\nexport * from '@org/shared-types/lib/api-types';\n");
    expect(Object.keys(JSON.parse(subpath['libs/shared-types/package.json']).exports)).toEqual(['.', './lib/*']);
    expect(subpath['libs/shared-types/src/lib/api-types.ts']).toContain("// imports them from '@org/shared-types/generated', and the api keeps its own DTOs.");
    for (const relative of [files('relative'), files()]) {
      expect(relative['libs/shared-types/src/index.ts']).toBe("export * from './lib/api-types.js';\n");
      expect(Object.keys(JSON.parse(relative['libs/shared-types/package.json']).exports)).toEqual(['.']);
    }
  });

  it('derives the package name from a bare workspace name', () => {
    expect(composeBackendWiring({ workspaceName: 'my-app' }).sharedTypesPackageName).toBe('@my-app/shared-types');
  });

  it('keeps the scope of a scoped workspace name (fullstack template reality)', () => {
    expect(composeBackendWiring({ workspaceName: '@org/source' }).sharedTypesPackageName).toBe('@org/shared-types');
  });

  it('exposes the role→tag mapping the wiring applies', () => {
    expect(composeBackendWiring({ workspaceName: 'x' }).tagByRole).toEqual({
      frontend: 'scope:frontend',
      backend: 'scope:backend',
      shared: 'scope:shared',
    });
  });
});

describe('addSharedTypesWorkspaceGlob', () => {
  const templateYaml = `packages:\n  - 'apps/*'\n  - 'packages/api/products'\n  - 'packages/shared/*'\n`;

  it('appends libs/shared-types after the last packages entry, preserving indent', () => {
    const result = addSharedTypesWorkspaceGlob(templateYaml);
    expect(result.status).toBe('added');
    if (result.status === 'added') {
      expect(result.text).toContain("  - 'packages/shared/*'\n  - 'libs/shared-types'");
    }
  });

  it('keeps a CRLF file CRLF, the new entry included', () => {
    const result = addSharedTypesWorkspaceGlob(templateYaml.replace(/\n/g, '\r\n'));
    expect(result.status).toBe('added');
    if (result.status === 'added') {
      expect(result.text).toBe(`packages:\r\n  - 'apps/*'\r\n  - 'packages/api/products'\r\n  - 'packages/shared/*'\r\n  - 'libs/shared-types'\r\n`);
    }
    expect(addSharedTypesWorkspaceGlob(`packages:\r\n  - 'libs/*'\r\n`).status).toBe('present');
  });

  it('is idempotent — an existing libs glob reports present', () => {
    expect(addSharedTypesWorkspaceGlob(`packages:\n  - 'apps/*'\n  - 'libs/shared-types'\n`).status).toBe('present');
    expect(addSharedTypesWorkspaceGlob(`packages:\n  - 'libs/*'\n`).status).toBe('present');
  });

  it('never touches an unrecognized yaml shape', () => {
    expect(addSharedTypesWorkspaceGlob('packages: ["apps/*"]\n').status).toBe('unrecognized');
    expect(addSharedTypesWorkspaceGlob('catalog:\n  foo: 1\n').status).toBe('unrecognized');
  });
});

describe('addSharedTypesNpmWorkspace', () => {
  it('appends to an existing workspaces array, preserving indent', () => {
    const result = addSharedTypesNpmWorkspace('{\n  "name": "x",\n  "workspaces": ["apps/*"]\n}\n');
    expect(result.status).toBe('added');
    if (result.status === 'added') {
      expect(JSON.parse(result.text).workspaces).toEqual(['apps/*', 'libs/shared-types']);
      expect(result.text).toContain('\n  "workspaces"');
    }
  });

  it('supports the object form ({"packages": [...]}) without flattening it', () => {
    const result = addSharedTypesNpmWorkspace('{\n  "workspaces": { "packages": ["apps/*"] }\n}\n');
    expect(result.status).toBe('added');
    if (result.status === 'added') {
      expect(JSON.parse(result.text).workspaces.packages).toEqual(['apps/*', 'libs/shared-types']);
    }
  });

  it('creates the array when the field is absent', () => {
    const result = addSharedTypesNpmWorkspace('{\n  "name": "x"\n}\n');
    expect(result.status).toBe('added');
    if (result.status === 'added') expect(JSON.parse(result.text).workspaces).toEqual(['libs/shared-types']);
  });

  it('is idempotent (libs/shared-types or libs/* already covered → present)', () => {
    expect(addSharedTypesNpmWorkspace('{"workspaces":["libs/*"]}').status).toBe('present');
    expect(addSharedTypesNpmWorkspace('{"workspaces":["libs/shared-types"]}').status).toBe('present');
  });

  it('never touches unrecognized shapes (non-object json, workspaces: string)', () => {
    expect(addSharedTypesNpmWorkspace('null').status).toBe('unrecognized');
    expect(addSharedTypesNpmWorkspace('{"workspaces":"apps/*"}').status).toBe('unrecognized');
    expect(addSharedTypesNpmWorkspace('{nope').status).toBe('unrecognized');
  });
});

it('indent inference ignores blank lines before the first key', () => {
  const result = addSharedTypesNpmWorkspace('{\n\n  "name": "x"\n}\n');
  expect(result.status).toBe('added');
  if (result.status === 'added') {
    expect(result.text).toContain('\n  "workspaces"');
    expect(result.text).not.toContain('\n\n  "workspaces"');
  }
});

describe('addSharedTypesNpmWorkspace — line-surgical write', () => {
  const added = (text: string): string => {
    const result = addSharedTypesNpmWorkspace(text);
    if (result.status !== 'added') throw new Error(result.status);
    return result.text;
  };

  it('a one-entry-per-line array gets exactly one new line; every other byte stays', () => {
    const before = '{\n  "name": "@acme/source",\n  "scripts": {"build": "nx run-many -t build"},\n  "workspaces": [\n    "apps/*",\n    "packages/*"\n  ],\n  "devDependencies": {\n    "nx": "23.2.0"\n  }\n}\n';
    expect(added(before)).toBe(before.replace('    "packages/*"\n', '    "packages/*",\n    "libs/shared-types"\n'));
  });

  it('an inline array stays inline', () => {
    expect(added('{"name":"x","workspaces":["apps/*", "packages/*"],"private":true}')).toBe(
      '{"name":"x","workspaces":["apps/*", "packages/*", "libs/shared-types"],"private":true}',
    );
    expect(added('{"workspaces":[]}')).toBe('{"workspaces":["libs/shared-types"]}');
  });

  it('the object form gets the entry in its packages array only', () => {
    const before = '{\n  "workspaces": {\n    "packages": [\n      "apps/*"\n    ],\n    "nohoist": ["**/react"]\n  }\n}\n';
    expect(added(before)).toBe(before.replace('      "apps/*"\n', '      "apps/*",\n      "libs/shared-types"\n'));
  });

  it('an absent field becomes the last root key; CRLF line endings survive', () => {
    expect(added('{\r\n  "name": "x",\r\n  "private": true\r\n}\r\n')).toBe(
      '{\r\n  "name": "x",\r\n  "private": true,\r\n  "workspaces": ["libs/shared-types"]\r\n}\r\n',
    );
    expect(added('{}')).toBe('{\n  "workspaces": ["libs/shared-types"]\n}');
  });

  it('keys and strings that only look like the target are not confused with it', () => {
    const before = '{\n  "description": "has \\"workspaces\\": [ in it",\n  "workspaces": [\n    "apps/*"\n  ]\n}\n';
    const after = added(before);
    expect(JSON.parse(after).description).toBe('has "workspaces": [ in it');
    expect(JSON.parse(after).workspaces).toEqual(['apps/*', 'libs/shared-types']);
  });
});

describe('planSharedTypesSubpathEntry', () => {
  const file = (path: string) => ({ types: path, import: path, default: path });
  const RELATIVE_INDEX = "export * from './lib/api-types.js';\n";
  const RELATIVE_EXPORTS = { '.': file('./src/index.ts') };

  it('rewrites the 0.7 template: the relative entry and its exports, keys in any order', () => {
    const reordered = { '.': { default: './src/index.ts', import: './src/index.ts', types: './src/index.ts' } };
    for (const exports of [RELATIVE_EXPORTS, reordered]) {
      expect(planSharedTypesSubpathEntry(RELATIVE_INDEX, exports, '@org/shared-types')).toEqual({
        status: 'converted',
        index: "/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */\nexport * from '@org/shared-types/lib/api-types';\n",
        exports: { '.': file('./src/index.ts'), './lib/*': file('./src/lib/*.ts') },
      });
    }
  });

  it('leaves an entry with no relative import as it is', () => {
    expect(planSharedTypesSubpathEntry("/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */\nexport * from '@org/shared-types/lib/api-types';\n", RELATIVE_EXPORTS, '@org/shared-types')).toEqual({ status: 'present' });
  });

  const C = '/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */';
  const D3_EXPORTS = { './lib/*': file('./src/lib/*.ts') };

  // The manual result is the whole entry as it should read, so following it completes the subpath
  // entry: every relative re-export turned into its subpath, the rest of the file kept, the comment
  // first, and every exports entry those subpaths need.
  it('never rewrites an edited entry: it gives the entry with each relative re-export turned into its subpath, and the exports to add', () => {
    const edited = "export * from './lib/api-types.js';\nexport { Extra } from './lib/extra';\nexport type Local = { id: string };\n";
    expect(planSharedTypesSubpathEntry(edited, RELATIVE_EXPORTS, '@org/shared-types')).toEqual({
      status: 'manual',
      missing: false,
      index: `${C}\nexport * from '@org/shared-types/lib/api-types';\nexport { Extra } from '@org/shared-types/lib/extra';\nexport type Local = { id: string };\n`,
      exportsToAdd: D3_EXPORTS,
    });
  });

  it('adds an exports entry for a relative re-export outside lib/', () => {
    const plan = planSharedTypesSubpathEntry("export * from './models/user.js';\n", RELATIVE_EXPORTS, '@org/shared-types');
    expect(plan).toMatchObject({ status: 'manual', index: `${C}\nexport * from '@org/shared-types/models/user';\n` });
    expect(plan.status === 'manual' && plan.exportsToAdd).toEqual({ ...D3_EXPORTS, './models/user': file('./src/models/user.ts') });
  });

  it('keeps an existing comment and asks only for the exports entries that are missing', () => {
    const plan = planSharedTypesSubpathEntry(`${C}\nexport * from './lib/api-types.js';\n`, { ...RELATIVE_EXPORTS, './lib/*': file('./src/lib/*.ts') }, '@org/shared-types');
    expect(plan).toEqual({ status: 'manual', missing: false, index: `${C}\nexport * from '@org/shared-types/lib/api-types';\n`, exportsToAdd: {} });
  });

  it('a relative re-export of the generated file becomes its subpath, with its exports entry', () => {
    const plan = planSharedTypesSubpathEntry("export * from './lib/api-types.js';\nexport * from './generated.js';\n", RELATIVE_EXPORTS, '@org/shared-types');
    expect(plan).toEqual({
      status: 'manual',
      missing: false,
      index: `${C}\nexport * from '@org/shared-types/lib/api-types';\nexport * from '@org/shared-types/generated';\n`,
      exportsToAdd: { ...D3_EXPORTS, './generated': file('./src/generated.ts') },
    });
  });

  it('edited exports with the template entry, and a missing entry, get the template entry', () => {
    expect(planSharedTypesSubpathEntry(RELATIVE_INDEX, { '.': './src/index.ts' }, '@org/shared-types')).toEqual({
      status: 'manual',
      missing: false,
      index: `${C}\nexport * from '@org/shared-types/lib/api-types';\n`,
      exportsToAdd: D3_EXPORTS,
    });
    expect(planSharedTypesSubpathEntry(null, RELATIVE_EXPORTS, '@org/shared-types')).toEqual({
      status: 'manual',
      missing: true,
      index: `${C}\nexport * from '@org/shared-types/lib/api-types';\n`,
      exportsToAdd: D3_EXPORTS,
    });
  });
});

describe('planGeneratedExport', () => {
  const file = (path: string) => ({ types: path, import: path, default: path });
  const GENERATED = { './generated': file('./src/generated.ts') };

  it('adds ./generated to a subpath exports map that lacks it', () => {
    expect(planGeneratedExport({ '.': file('./src/index.ts'), './lib/*': file('./src/lib/*.ts') })).toEqual({ status: 'add', entry: GENERATED });
  });

  // a 0.8 add-backend wrote it already; whatever it maps to is the workspace's
  it('leaves an existing ./generated entry as it is, whatever it maps to', () => {
    expect(planGeneratedExport({ '.': file('./src/index.ts'), './generated': file('./src/generated.ts'), './lib/*': file('./src/lib/*.ts') })).toEqual({ status: 'present' });
    expect(planGeneratedExport({ '.': './src/index.ts', './generated': './dist/generated.js' })).toEqual({ status: 'present' });
  });

  // no exports, a string, or conditions at the top: adding a subpath key would change or break how
  // the package resolves, so the entry is only reported
  it('reports the entry when exports is missing, a string, or a conditions object', () => {
    for (const exports of [undefined, null, './src/index.ts', ['./src/index.ts'], { types: './src/index.ts', default: './src/index.ts' }]) {
      expect(planGeneratedExport(exports)).toEqual({ status: 'manual', entry: GENERATED });
    }
  });
});

describe('sharedTypesLayout', () => {
  // add-backend and doctor read tsconfig.base.json through this one function, so they never disagree.
  it('reads the workspace link where tsconfig.base.json is absent or has neither baseUrl nor paths', () => {
    expect(sharedTypesLayout(null)).toBe('workspace-link');
    expect(sharedTypesLayout('{}')).toBe('workspace-link');
    expect(sharedTypesLayout(JSON.stringify({ compilerOptions: { composite: true, customConditions: ['@org/source'] } }))).toBe('workspace-link');
  });

  it('reads tsconfig paths where it has a baseUrl or a paths key', () => {
    expect(sharedTypesLayout(JSON.stringify({ compilerOptions: { baseUrl: '.' } }))).toBe('tsconfig-paths');
    expect(sharedTypesLayout(JSON.stringify({ compilerOptions: { paths: {} } }))).toBe('tsconfig-paths');
  });

  it('calls a file plain JSON.parse rejects unreadable — comments, trailing commas, garbage', () => {
    expect(sharedTypesLayout('{\n  // TS solution\n  "compilerOptions": { "composite": true }\n}\n')).toBe('unreadable');
    expect(sharedTypesLayout('{ "compilerOptions": { "composite": true, } }')).toBe('unreadable');
    expect(sharedTypesLayout('{ not json')).toBe('unreadable');
  });
});

describe('entryImportsItself', () => {
  it('finds a re-export of the package by its own name, in either quote', () => {
    expect(entryImportsItself("export * from '@org/shared-types/lib/api-types';\n", '@org/shared-types')).toBe(true);
    expect(entryImportsItself('export * from "@org/shared-types/generated";\n', '@org/shared-types')).toBe(true);
  });

  it('does not take inline types, other packages, or a longer name', () => {
    expect(entryImportsItself('export type A = { id: string };\n', '@org/shared-types')).toBe(false);
    expect(entryImportsItself("export * from '@org/other/lib/x';\n", '@org/shared-types')).toBe(false);
    expect(entryImportsItself("export * from '@org/shared-types-extra/lib/x';\n", '@org/shared-types')).toBe(false);
  });
});
