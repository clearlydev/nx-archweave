import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'jsonc-parser';
import { runAddOpenApi, TRAILING_SLASH_DOCS } from './generator.ts';
import { renderAddOpenApiReport } from './render.ts';

// Nx 24.1.0's files, as create-nx-archweave's react-vite + nest workspace has them
const WEBPACK = [
  "const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');",
  "const { join } = require('path');",
  '',
  'module.exports = {',
  '  output: {',
  "    path: join(__dirname, 'dist'),",
  '    clean: true,',
  '  },',
  '  plugins: [',
  '    new NxAppWebpackPlugin({',
  "      target: 'node',",
  "      compiler: 'tsc',",
  "      main: './src/main.ts',",
  "      tsConfig: './tsconfig.app.json',",
  "      assets: ['./src/assets'],",
  '      optimization: false,',
  "      outputHashing: 'none',",
  '      generatePackageJson: false,',
  '      sourceMap: true,',
  '    }),',
  '  ],',
  '};',
  '',
].join('\n');
const MAIN_TS = [
  "import { NestFactory } from '@nestjs/core';",
  "import { AppModule } from './app/app.module';",
  '',
  'async function bootstrap() {',
  '  const app = await NestFactory.create(AppModule);',
  "  const globalPrefix = 'api';",
  '  app.setGlobalPrefix(globalPrefix);',
  '  await app.listen(process.env.PORT || 3000);',
  '}',
  '',
  'bootstrap();',
  '',
].join('\n');
const API_ESLINT = "import baseConfig from '../../eslint.config.mjs';\n\nconst eslintConfig = [...baseConfig];\n\nexport default eslintConfig;\n";
const VITE = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  "import react from '@vitejs/plugin-react';",
  '',
  'export default defineConfig(() => ({',
  '  root: import.meta.dirname,',
  '  server: {',
  '    port: 4200,',
  "    host: 'localhost',",
  '  },',
  '  plugins: [react()],',
  '}));',
  '',
].join('\n');
const LAYOUT = "import './global.css';\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return <html><body>{children}</body></html>;\n}\n";
// the 0.7 shared-types entry add-backend wrote
const SHARED_TYPES_07 = {
  name: '@a/shared-types',
  version: '0.0.1',
  private: true,
  type: 'module',
  main: './src/index.ts',
  types: './src/index.ts',
  exports: { '.': { types: './src/index.ts', import: './src/index.ts', default: './src/index.ts' } },
};

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const read = (tree: Tree, path: string) => tree.read(path, 'utf-8');
const readJson = (tree: Tree, path: string) => JSON.parse(read(tree, path) ?? 'null');

function workspace(frontend: 'react-vite' | 'next' | 'none' = 'react-vite', backend: 'nest' | 'express' | 'none' = 'nest'): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const framework = frontend === 'next' ? { dependencies: { next: '~16.4.6', react: '19.2.0' } } : { dependencies: { react: '19.2.0' }, devDependencies: { vite: '^8.0.0' } };
  tree.write('package.json', json({ name: '@a/source', private: true, ...framework, devDependencies: { nx: '24.1.0', ...framework.devDependencies } }));
  tree.write('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n  - 'libs/shared-types'\nallowBuilds:\n  nx: true\n");
  tree.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
  tree.write('tsconfig.base.json', json({ compilerOptions: { strict: true } }));
  tree.write('libs/shared-types/project.json', json({ name: '@a/shared-types', projectType: 'library', sourceRoot: 'libs/shared-types/src' }));
  tree.write('libs/shared-types/package.json', json(SHARED_TYPES_07));
  tree.write('libs/shared-types/src/index.ts', "export * from './lib/api-types.js';\n");
  tree.write('libs/shared-types/src/lib/api-types.ts', 'export interface ApiError { message: string }\n');
  if (backend !== 'none') {
    tree.write('apps/api/project.json', json({ name: '@a/api', projectType: 'application', sourceRoot: 'apps/api/src', tags: ['scope:backend'] }));
    tree.write('apps/api/tsconfig.app.json', json({ extends: '../../tsconfig.base.json' }));
    tree.write('apps/api/eslint.config.mjs', API_ESLINT);
    if (backend === 'nest') {
      tree.write('apps/api/webpack.config.js', WEBPACK);
      tree.write('apps/api/src/main.ts', MAIN_TS);
    } else {
      tree.write('apps/api/src/main.ts', "import express from 'express';\n\nconst app = express();\napp.listen(3333);\n");
    }
  }
  if (frontend === 'react-vite') {
    tree.write('apps/web/project.json', json({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web/src' }));
    tree.write('apps/web/vite.config.mts', VITE);
    tree.write('apps/web/index.html', '<script type="module" src="/src/main.tsx"></script>\n');
    tree.write('apps/web/tsconfig.app.json', json({ extends: '../../tsconfig.base.json' }));
    tree.write('apps/web/src/main.tsx', "import App from './app/app';\n");
    tree.write('apps/web/src/app/app.tsx', 'export default function App() { return null; }\n');
  } else if (frontend === 'next') {
    tree.write('apps/web/project.json', json({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web' }));
    tree.write('apps/web/next.config.js', 'module.exports = {};\n');
    tree.write('apps/web/tsconfig.json', json({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }));
    tree.write('apps/web/src/app/layout.tsx', LAYOUT);
    tree.write('apps/web/src/app/page.tsx', 'export default function Index() { return null; }\n');
    tree.write('apps/web/src/app/api/hello/route.ts', "export function GET() { return new Response('Hello, from API!'); }\n");
  }
  return tree;
}

const refusal = (tree: Tree, options: Parameters<typeof runAddOpenApi>[1] = {}) => {
  const before = new Map(tree.listChanges().map((change) => [change.path, change.content?.toString('utf-8')]));
  const report = runAddOpenApi(tree, options);
  const after = new Map(tree.listChanges().map((change) => [change.path, change.content?.toString('utf-8')]));
  expect(after).toEqual(before);
  return { report, text: renderAddOpenApiReport(report) };
};

describe('add-openapi refusals (nothing written)', () => {
  it('refuses sharedTypes false', () => {
    const tree = workspace();
    tree.write('toolkit.config.json', json({ sharedTypes: false }));
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'shared-types-disabled' });
    expect(text).toContain('add-openapi refused — nothing was written.');
    expect(text).toContain('sharedTypes is false in toolkit.config.json');
  });

  it('refuses a workspace without the shared-types lib and points to add-backend', () => {
    const tree = workspace();
    tree.delete('libs/shared-types');
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'no-shared-types', root: 'libs/shared-types' });
    expect(text).toContain('add-backend');
  });

  it('refuses the tsconfig paths layout', () => {
    const tree = workspace();
    tree.write('tsconfig.base.json', json({ compilerOptions: { paths: { '@a/shared-types': ['libs/shared-types/src/index.ts'] } } }));
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'tsconfig-paths-layout' });
    expect(text).toContain('tsconfig paths');
  });

  it('refuses an Expo app', () => {
    const tree = workspace('none');
    tree.write('apps/mobile/project.json', json({ name: '@a/mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    tree.write('apps/mobile/app.json', json({ expo: { name: 'mobile' } }));
    tree.write('apps/mobile/package.json', json({ name: '@a/mobile', dependencies: { expo: '~55.0.0' } }));
    const { report, text } = refusal(tree);
    expect(report.refusal).toMatchObject({ reason: 'unsupported-framework', project: '@a/mobile' });
    expect(text).toContain('add-openapi supports React (Vite) and Next.js apps');
  });

  it('refuses a generic app', () => {
    const tree = workspace('none');
    tree.write('apps/site/project.json', json({ name: '@a/site', projectType: 'application', sourceRoot: 'apps/site/src' }));
    const { report } = refusal(tree);
    expect(report.refusal).toMatchObject({ reason: 'unsupported-framework', project: '@a/site', framework: 'generic' });
  });

  it('refuses several frontends without --project', () => {
    const tree = workspace();
    tree.write('apps/admin/project.json', json({ name: '@a/admin', projectType: 'application', sourceRoot: 'apps/admin/src' }));
    tree.write('apps/admin/vite.config.mts', VITE);
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'ambiguous-frontend', candidates: ['@a/admin', '@a/web'] });
    expect(text).toContain('rerun with --project=');
  });

  it('refuses --input=nest without a Nest app and names --input=url and file', () => {
    for (const backend of ['express', 'none'] as const) {
      const { report, text } = refusal(workspace('react-vite', backend));
      expect(report.refusal).toEqual({ reason: 'no-nest-app' });
      expect(text).toContain('--input=url');
      expect(text).toContain('--input=file');
    }
  });

  it('refuses --input=file without --file', () => {
    const { report, text } = refusal(workspace(), { input: 'file' });
    expect(report.refusal).toEqual({ reason: 'no-file' });
    expect(text).toContain('--file=<path to the OpenAPI JSON document>');
  });

  it("refuses a file that isn't there or isn't an OpenAPI 3 JSON document, and never names its path", () => {
    const dir = mkdtempSync(join(tmpdir(), 'add-openapi-file-'));
    try {
      const cases: [string, string | null, string][] = [
        ['missing.json', null, 'file-not-found'],
        ['doc.yaml', 'openapi: 3.0.0\n', 'yaml'],
        ['swagger.json', '{"swagger":"2.0","paths":{}}', 'swagger-2'],
        ['page.html', '<html></html>', 'not-json'],
      ];
      for (const [name, content, reason] of cases) {
        if (content !== null) writeFileSync(join(dir, name), content);
        const { report, text } = refusal(workspace(), { input: 'file', file: join(dir, name) });
        expect(report.refusal).toEqual(reason === 'file-not-found' ? { reason } : { reason: 'file-refused', refusal: reason });
        expect(text).not.toContain(dir);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses an existing app/api/[[...path]] route, or any route that catches what it would', () => {
    for (const route of ['apps/web/src/app/api/[...path]/route.ts', 'apps/web/src/app/api/route.ts', 'apps/web/src/pages/api/[[...slug]].ts']) {
      const tree = workspace('next');
      tree.write(route, 'export function GET() { return new Response(null); }\n');
      const { report, text } = refusal(tree);
      expect(report.refusal).toEqual({ reason: 'existing-api-route', routes: [route] });
      expect(text).toContain(route);
    }
  });

  it('refuses an input other than the one toolkit.config.json records', () => {
    const tree = workspace();
    tree.write('toolkit.config.json', json({ openapi: { input: 'url', projects: ['@a/admin'] } }));
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'input-mismatch', recorded: 'url', input: 'nest' });
    expect(text).toContain('--input=url');
  });
});

const outcomes = (report: ReturnType<typeof runAddOpenApi>) => Object.fromEntries(report.steps.map((step) => [step.file, step.outcome]));

// toolkit.config.json's api.root, recorded by add-backend: --input=nest uses the Nest app there
describe('add-openapi — the api add-backend recorded', () => {
  const recordApi = (tree: Tree, api: unknown) => tree.write('toolkit.config.json', json({ api }));
  const moveApi = (tree: Tree, root: string) => {
    for (const file of ['project.json', 'tsconfig.app.json', 'eslint.config.mjs', 'webpack.config.js', 'src/main.ts']) {
      const text = read(tree, `apps/api/${file}`);
      if (text === null) continue;
      tree.write(`${root}/${file}`, file === 'project.json' ? text.replace(/apps\/api/g, root).replace('"@a/api"', '"@a/backend"') : text);
      tree.delete(`apps/api/${file}`);
    }
  };

  it('uses the Nest app at the recorded root; without the record it finds none there', () => {
    const tree = workspace();
    moveApi(tree, 'apps/backend');
    expect(refusal(tree).report.refusal).toEqual({ reason: 'no-nest-app' });
    recordApi(tree, { root: 'apps/backend' });
    const report = runAddOpenApi(tree, {});
    expect([report.refusal, tree.exists('apps/backend/src/openapi.ts')]).toEqual([null, true]);
    expect(report.nextSteps.join('\n')).toContain('@a/backend keeps using its own DTOs');
  });

  it('refuses when the recorded root holds no Nest app, even with one in apps/api', () => {
    const missing = workspace();
    recordApi(missing, { root: 'apps/backend' });
    const express = workspace('react-vite', 'express');
    moveApi(express, 'apps/backend');
    recordApi(express, { root: 'apps/backend' });
    for (const tree of [missing, express]) {
      const { report, text } = refusal(tree);
      expect(report.refusal).toEqual({ reason: 'recorded-api-not-nest', root: 'apps/backend' });
      expect(text).toContain('toolkit.config.json records the api at apps/backend, and there is no Nest app there');
      expect(text).toContain('rerun add-backend with --apiName=<its folder name>');
      expect(text).toContain('--input=url');
    }
  });

  it.each([['../outside'], ['/srv/api'], ['apps/../api'], [7]])('refuses a recorded root %j that is no folder inside the workspace', (root) => {
    const tree = workspace();
    recordApi(tree, { root });
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'invalid-api-record' });
    expect(text).toContain("toolkit.config.json's api.root isn't a folder inside this workspace");
  });

  it('url input reads no record', () => {
    const tree = workspace();
    recordApi(tree, { root: '../outside' });
    expect(runAddOpenApi(tree, { input: 'url' }).refusal).toBeNull();
  });

  it('without a record, still finds a Nest app in a folder named api under another parent', () => {
    const tree = workspace();
    moveApi(tree, 'services/api');
    expect([runAddOpenApi(tree, {}).refusal, tree.exists('services/api/src/openapi.ts')]).toEqual([null, true]);
  });
});

describe('add-openapi — nest input on React (Vite): the api', () => {
  it('writes openapi.ts with the global prefix from main.ts, tsconfig.webpack.json, the webpack lines and the lint rule', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(report.refusal).toBeNull();
    expect(outcomes(report)).toMatchObject({
      'apps/api/src/openapi.ts': 'created',
      'apps/api/tsconfig.webpack.json': 'created',
      'apps/api/webpack.config.js': 'applied',
      'apps/api/eslint.config.mjs': 'applied',
    });
    expect(read(tree, 'apps/api/src/openapi.ts')).toContain("  app.setGlobalPrefix('api');\n");
    expect(read(tree, 'apps/api/src/openapi.ts')).toContain("const TITLE = '@a/api';");
    expect(read(tree, 'apps/api/src/openapi.ts')).toContain("const SNAPSHOT = 'libs/shared-types/openapi/api.json';");
    expect(read(tree, 'apps/api/webpack.config.js')).toContain("      additionalEntryPoints: [\n        { entryName: 'openapi', entryPath: './src/openapi.ts' },\n      ],\n");
    expect(read(tree, 'apps/api/eslint.config.mjs')).toContain("name: '@a/shared-types/generated',");
  });

  it("tsconfig.webpack.json compiles shared-types' sources as the api's own, from where toolkit.config.json puts shared-types", () => {
    const tree = workspace();
    for (const path of ['project.json', 'package.json', 'src/index.ts', 'src/lib/api-types.ts']) {
      tree.write(`packages/contracts/${path}`, read(tree, `libs/shared-types/${path}`) ?? '');
      tree.delete(`libs/shared-types/${path}`);
    }
    tree.write('toolkit.config.json', json({ sharedTypes: { path: 'packages/contracts' } }));
    tree.write(
      'apps/api/tsconfig.app.json',
      '{\n  // as Nx writes it\n  "extends": "../../tsconfig.base.json",\n  "compilerOptions": { "rootDir": "src" },\n  "include": ["src/**/*.ts"],\n  "exclude": ["dist", "src/**/*.spec.ts", "eslint.config.mjs"],\n}\n',
    );
    const report = runAddOpenApi(tree, {});
    expect(report.refusal).toBeNull();
    expect(parse(read(tree, 'apps/api/tsconfig.webpack.json') ?? '')).toMatchObject({
      extends: './tsconfig.app.json',
      compilerOptions: { rootDir: '../..' },
      include: ['src/**/*.ts', '../../packages/contracts/src/**/*.ts'],
      exclude: [
        'dist',
        'src/**/*.spec.ts',
        'eslint.config.mjs',
        '../../packages/contracts/src/generated.ts',
        '../../packages/contracts/src/**/*.spec.ts',
        '../../packages/contracts/src/**/*.test.ts',
      ],
    });
    expect(read(tree, 'apps/api/tsconfig.webpack.json')).not.toContain('libs/shared-types');
    expect(outcomes(runAddOpenApi(tree, {}))['apps/api/tsconfig.webpack.json']).toBe('already-applied');
  });

  it("main.ts's global prefix that can't be read: openapi.ts without it, and a warning that says what breaks", () => {
    const tree = workspace();
    tree.write('apps/api/src/main.ts', MAIN_TS.replace("  const globalPrefix = 'api';\n  app.setGlobalPrefix(globalPrefix);", '  app.setGlobalPrefix(config.prefix);'));
    const report = runAddOpenApi(tree, {});
    expect(read(tree, 'apps/api/src/openapi.ts')).not.toContain('setGlobalPrefix');
    expect(report.warnings).toHaveLength(1);
    const text = renderAddOpenApiReport(report);
    expect(text.split('\n')[0]).toMatch(/^WARNING: /);
    expect(text).toContain('app.setGlobalPrefix(config.prefix);');
    expect(text).toContain('apps/api/src/openapi.ts');
    expect(text).toContain('the generated client calls paths without the prefix');
    expect(text).toContain("the dev proxy's /api");
  });

  it('a webpack config or eslint config of another shape is left alone, with the lines to add', () => {
    const tree = workspace();
    tree.write('apps/api/webpack.config.js', WEBPACK.replace('      sourceMap: true,\n', '      sourceMap: true,\n      transformers: [],\n'));
    tree.write('apps/api/eslint.config.mjs', 'export default [];\n');
    const report = runAddOpenApi(tree, {});
    const webpack = report.steps.find((step) => step.file === 'apps/api/webpack.config.js');
    expect(webpack).toMatchObject({ outcome: 'not-wired' });
    expect(webpack?.lines).toEqual(expect.arrayContaining(['additionalEntryPoints: [', "  { entryName: 'openapi', entryPath: './src/openapi.ts' },", "    options: { introspectComments: true },"]));
    const eslint = report.steps.find((step) => step.file === 'apps/api/eslint.config.mjs');
    expect(eslint).toMatchObject({ outcome: 'not-wired' });
    expect(eslint?.lines?.join('\n')).toContain("name: '@a/shared-types/generated',");
    expect(read(tree, 'apps/api/eslint.config.mjs')).toBe('export default [];\n');
  });
});

describe('add-openapi — nest input: Nx targets', () => {
  it("writes the api's openapi target, shared-types' generate-api, and chains the app's build and typecheck", () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(readJson(tree, 'apps/api/project.json').targets.openapi).toEqual({
      command: 'node apps/api/dist/openapi.js libs/shared-types/openapi/api.json',
      options: { cwd: '{workspaceRoot}' },
      dependsOn: ['build'],
      inputs: ['default', '^default'],
      outputs: ['{workspaceRoot}/libs/shared-types/openapi/api.json'],
      cache: true,
    });
    expect(readJson(tree, 'libs/shared-types/project.json').targets['generate-api']).toMatchObject({
      command: 'orval --config orval.config.mjs',
      dependsOn: [{ projects: ['@a/api'], target: 'openapi' }],
      inputs: [{ dependentTasksOutputFiles: '**/api.json' }, '{workspaceRoot}/orval.config.mjs', '{workspaceRoot}/apps/web/src/shared/api/fetcher.ts', { externalDependencies: ['orval'] }],
    });
    expect(readJson(tree, 'apps/web/project.json').targets).toEqual({
      build: { dependsOn: ['...', '^generate-api'] },
      typecheck: { dependsOn: ['...', '^generate-api'] },
    });
    expect(report.targets.map((step) => [`${step.project}:${step.target}`, step.outcome])).toEqual([
      ['@a/api:openapi', 'added'],
      ['@a/shared-types:generate-api', 'added'],
      ['@a/web:build', 'added'],
      ['@a/web:typecheck', 'added'],
    ]);
  });

  it("a webpack output path other than Nx's: no openapi target, the target reported", () => {
    const tree = workspace();
    tree.write('apps/api/webpack.config.js', WEBPACK.replace("path: join(__dirname, 'dist'),", "path: join(__dirname, '../../dist/apps/api'),"));
    const report = runAddOpenApi(tree, {});
    expect(readJson(tree, 'apps/api/project.json').targets?.openapi).toBeUndefined();
    const step = report.targets.find((target) => target.target === 'openapi');
    expect(step).toMatchObject({ outcome: 'not-written' });
    expect(step?.lines?.join('\n')).toContain('"command": "node <the folder webpack writes to>/openapi.js libs/shared-types/openapi/api.json"');
  });

  it('an existing target with the same name is reported, not replaced', () => {
    const tree = workspace();
    const theirs = { command: 'openapi-typescript openapi.json -o src/generated.ts' };
    tree.write('libs/shared-types/project.json', json({ ...readJson(tree, 'libs/shared-types/project.json'), targets: { 'generate-api': theirs } }));
    const report = runAddOpenApi(tree, {});
    expect(readJson(tree, 'libs/shared-types/project.json').targets['generate-api']).toEqual(theirs);
    expect(report.targets.find((step) => step.target === 'generate-api')).toMatchObject({ outcome: 'conflict' });
  });

  it('writes package.json nx.targets for a project without project.json', () => {
    const tree = workspace();
    tree.delete('libs/shared-types/project.json');
    tree.write('libs/shared-types/package.json', json({ ...SHARED_TYPES_07, nx: { projectType: 'library', tags: ['scope:shared'], targets: {} } }));
    runAddOpenApi(tree, {});
    const pkg = readJson(tree, 'libs/shared-types/package.json');
    expect(pkg.nx.targets['generate-api']).toMatchObject({ command: 'orval --config orval.config.mjs' });
    expect(pkg.nx.tags).toEqual(['scope:shared']);
  });
});

describe('add-openapi — orval config and the shared-types entry', () => {
  it("writes orval.config.mjs with the app's entry", () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)['orval.config.mjs']).toBe('created');
    const config = read(tree, 'orval.config.mjs') ?? '';
    expect(config).toContain('// Run it through Nx: nx run @a/shared-types:generate-api');
    expect(config).toContain("  '@a/web': {");
    expect(config).toContain("      tsconfig: './apps/web/tsconfig.app.json',");
    expect(config).toContain("        importPath: '@a/shared-types/generated',");
  });

  it('an orval config of another shape is left alone, with the entry to add', () => {
    const tree = workspace();
    tree.write('orval.config.ts', "import { defineConfig } from 'orval';\n\nexport default defineConfig({});\n");
    const report = runAddOpenApi(tree, {});
    const step = report.steps.find((entry) => entry.file === 'orval.config.ts');
    expect(step).toMatchObject({ outcome: 'not-wired' });
    expect(step?.lines).toContain("  '@a/web': {");
    expect(readJson(tree, 'libs/shared-types/project.json').targets['generate-api'].command).toBe('orval --config orval.config.ts');
  });

  it('rewrites the 0.7 shared-types entry to the subpath entry and its exports', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)).toMatchObject({ 'libs/shared-types/src/index.ts': 'applied', 'libs/shared-types/package.json': 'applied' });
    expect(read(tree, 'libs/shared-types/src/index.ts')).toContain("export * from '@a/shared-types/lib/api-types';");
    expect(read(tree, 'libs/shared-types/src/index.ts')).not.toContain('generated');
    expect(Object.keys(readJson(tree, 'libs/shared-types/package.json').exports)).toEqual(['.', './lib/*', './generated']);
  });

  it('reports a hand-edited entry with the lines it needs, and leaves it', () => {
    const tree = workspace();
    const edited = "export * from './lib/api-types.js';\nexport const VERSION = 1;\n";
    tree.write('libs/shared-types/src/index.ts', edited);
    const report = runAddOpenApi(tree, {});
    expect(read(tree, 'libs/shared-types/src/index.ts')).toBe(edited);
    const step = report.steps.find((entry) => entry.file === 'libs/shared-types/src/index.ts');
    expect(step).toMatchObject({ outcome: 'not-wired' });
    expect(step?.lines?.join('\n')).toContain("export * from '@a/shared-types/lib/api-types';");
    expect(step?.lines?.join('\n')).not.toContain('"./generated"');
    // the generated file's entry doesn't depend on the index: it is added either way
    expect(outcomes(report)['libs/shared-types/package.json']).toBe('applied');
    expect(Object.keys(readJson(tree, 'libs/shared-types/package.json').exports)).toEqual(['.', './generated']);
  });

  const file = (path: string) => ({ types: path, import: path, default: path });
  const SUBPATH_ENTRY =
    "/* eslint-disable -- re-exports through package subpaths so Next.js (Turbopack) can resolve them; do not switch to relative imports */\nexport * from '@a/shared-types/lib/api-types';\n";
  function subpathLib(tree: Tree, exports: unknown): Tree {
    tree.write('libs/shared-types/package.json', json({ ...SHARED_TYPES_07, exports }));
    tree.write('libs/shared-types/src/index.ts', SUBPATH_ENTRY);
    return tree;
  }

  it("adds ./generated to the exports add-backend wrote (the entry and ./lib/*), after them", () => {
    const tree = subpathLib(workspace(), { '.': file('./src/index.ts'), './lib/*': file('./src/lib/*.ts') });
    const dry = subpathLib(workspace(), { '.': file('./src/index.ts'), './lib/*': file('./src/lib/*.ts') });
    const before = contents(dry);
    runAddOpenApi(dry, { dryRun: true });
    expect(contents(dry)).toEqual(before);

    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)).toMatchObject({ 'libs/shared-types/src/index.ts': 'already-applied', 'libs/shared-types/package.json': 'applied' });
    expect(read(tree, 'libs/shared-types/src/index.ts')).toBe(SUBPATH_ENTRY);
    const manifest = readJson(tree, 'libs/shared-types/package.json');
    expect(manifest.exports).toEqual({ '.': file('./src/index.ts'), './lib/*': file('./src/lib/*.ts'), './generated': file('./src/generated.ts') });
    expect(Object.keys(manifest.exports)).toEqual(['.', './lib/*', './generated']);
    expect({ ...manifest, exports: undefined }).toEqual({ ...SHARED_TYPES_07, exports: undefined });
  });

  it('a 0.8 lib whose exports already have ./generated is left as it is', () => {
    const tree = subpathLib(workspace(), { '.': file('./src/index.ts'), './generated': file('./src/generated.ts'), './lib/*': file('./src/lib/*.ts') });
    const before = read(tree, 'libs/shared-types/package.json');
    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)).toMatchObject({ 'libs/shared-types/src/index.ts': 'already-applied', 'libs/shared-types/package.json': 'already-applied' });
    expect(read(tree, 'libs/shared-types/package.json')).toBe(before);
  });

  it('a lib with no exports map gets the ./generated entry reported, not written', () => {
    const tree = subpathLib(workspace(), undefined);
    const before = read(tree, 'libs/shared-types/package.json');
    const report = runAddOpenApi(tree, {});
    expect(read(tree, 'libs/shared-types/package.json')).toBe(before);
    const step = report.steps.find((entry) => entry.file === 'libs/shared-types/package.json');
    expect(step).toMatchObject({ outcome: 'not-wired' });
    expect(step?.lines?.join('\n')).toContain('"./generated"');
  });
});

describe('add-openapi — the app', () => {
  it('React (Vite): fetcher, query provider, shared/api/index.ts and the /api dev proxy, with what the proxy assumes', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)).toMatchObject({
      'apps/web/src/shared/api/fetcher.ts': 'created',
      'apps/web/src/shared/api/index.ts': 'created',
      'apps/web/src/app/query-provider.tsx': 'created',
      'apps/web/vite.config.mts': 'applied',
    });
    expect(read(tree, 'apps/web/vite.config.mts')).toContain("    proxy: { '/api': 'http://localhost:3000' },\n");
    expect(report.nextSteps.join('\n')).toContain("assumes Nx's Nest template: port 3000 and the global prefix /api");
    expect(report.nextSteps.join('\n')).toContain("import { QueryProvider } from './app/query-provider';");
  });

  it('leaves an existing shared/api/index.ts and reports it', () => {
    const tree = workspace();
    tree.write('apps/web/src/shared/api/index.ts', "export * from './client';\n");
    const report = runAddOpenApi(tree, {});
    expect(read(tree, 'apps/web/src/shared/api/index.ts')).toBe("export * from './client';\n");
    const step = report.steps.find((entry) => entry.file === 'apps/web/src/shared/api/index.ts');
    expect(step).toMatchObject({ outcome: 'kept' });
    expect(renderAddOpenApiReport(report)).toContain("export * from './fetcher'");
  });

  it('Next.js: shared/api, shared/proxy, and the route and query-provider.tsx in src/app, the route importing @/shared/proxy', () => {
    const tree = workspace('next');
    const report = runAddOpenApi(tree, {});
    expect(outcomes(report)).toMatchObject({
      'apps/web/src/shared/api/fetcher.ts': 'created',
      'apps/web/src/shared/api/index.ts': 'created',
      'apps/web/src/shared/proxy/index.ts': 'created',
      'apps/web/src/shared/proxy/proxy.ts': 'created',
      'apps/web/src/app/api/[[...path]]/route.ts': 'created',
      'apps/web/src/app/query-provider.tsx': 'created',
    });
    expect(read(tree, 'apps/web/src/app/api/[[...path]]/route.ts')).toContain("import { proxyToApi } from '@/shared/proxy';");
    const next = report.nextSteps.join('\n');
    expect(next).toContain('apps/web/src/app/api/hello/route.ts');
    expect(next).toContain("import { QueryProvider } from './query-provider';");
    expect(next).not.toContain('dev proxy');
  });

  // a re-run replaces shared/proxy/proxy.ts only when it is a proxy an earlier version wrote, byte for byte
  const PREVIOUS_PROXY = readFileSync(join(__dirname, '__fixtures__/proxy-0.8.0-0.9.2.ts.txt'), 'utf-8');
  const PROXY_093 = readFileSync(join(__dirname, '__fixtures__/proxy-0.9.3-0.9.4.ts.txt'), 'utf-8');
  it.each([
    ['as 0.8.0–0.9.2 wrote it', 'applied', () => PREVIOUS_PROXY, 'now', 'apps/web/src/shared/proxy/proxy.ts: updated (the previous template, unchanged)'],
    ['as 0.8.0–0.9.2 wrote it, one character changed', 'kept', () => PREVIOUS_PROXY.replace('localhost:3000', 'localhost:3001'), 'as it was', 'it differs from the proxy this version writes'],
    ['as 0.9.3–0.9.4 wrote it', 'applied', () => PROXY_093, 'now', 'apps/web/src/shared/proxy/proxy.ts: updated (the previous template, unchanged)'],
    ['as 0.8.0–0.9.2 wrote it, with CRLF line endings', 'applied', () => PREVIOUS_PROXY.replace(/\n/g, '\r\n'), 'now', 'apps/web/src/shared/proxy/proxy.ts: updated (the previous template, unchanged; written with LF line endings)'],
    ['as this version writes it', 'already-applied', (now: string) => now, 'now', 'apps/web/src/shared/proxy/proxy.ts: already set up — no change'],
    ['as this version writes it, with CRLF line endings', 'already-applied', (now: string) => now.replace(/\n/g, '\r\n'), 'as it was', 'apps/web/src/shared/proxy/proxy.ts: already set up — no change'],
  ])('Next.js re-run with shared/proxy/proxy.ts %s → %s', (_, outcome, existing: (now: string) => string, after, said) => {
    const tree = workspace('next');
    runAddOpenApi(tree, {});
    const PROXY = 'apps/web/src/shared/proxy/proxy.ts';
    const now = read(tree, PROXY) ?? '';
    const before = existing(now);
    tree.write(PROXY, before);
    const report = runAddOpenApi(tree, {});
    expect([outcomes(report)[PROXY], read(tree, PROXY) === (after === 'now' ? now : before)]).toEqual([outcome, true]);
    expect(renderAddOpenApiReport(report)).toContain(said);
  });

  // the generator can't tell whether an API's routes end in a slash; a document from a Nest app built
  // here means Nest, whose routes answer both
  it.each([
    ['next', 'url', true],
    ['next', 'nest', false],
    ['react-vite', 'url', false],
  ] as const)('%s app, %s input: a line pointing to the trailing-slash docs → %s', (frontend, input, pointed) => {
    const next = runAddOpenApi(workspace(frontend), { input }).nextSteps.join('\n');
    expect(next.includes(`If your API's routes end in a slash, see: ${TRAILING_SLASH_DOCS}`)).toBe(pointed);
  });

  it('Next.js without the @/* alias: the route imports shared/proxy by a relative path', () => {
    const tree = workspace('next');
    tree.write('apps/web/tsconfig.json', json({ compilerOptions: {} }));
    runAddOpenApi(tree, {});
    expect(read(tree, 'apps/web/src/app/api/[[...path]]/route.ts')).toContain("import { proxyToApi } from '../../../shared/proxy';");
  });

  it('Next.js with a tsconfig baseUrl other than the app root: the route imports shared/proxy by a relative path', () => {
    const tree = workspace('next');
    tree.write('apps/web/tsconfig.json', json({ compilerOptions: { baseUrl: './src', paths: { '@/*': ['./src/*'] } } }));
    runAddOpenApi(tree, {});
    expect(read(tree, 'apps/web/src/app/api/[[...path]]/route.ts')).toContain("import { proxyToApi } from '../../../shared/proxy';");
  });
});

describe('add-openapi — dependencies, build scripts and the record', () => {
  it('nest input: adds the three dependencies, records esbuild and @scarf/scarf as not allowed, prints the install command', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    const pkg = readJson(tree, 'package.json');
    expect(pkg.dependencies).toMatchObject({ '@tanstack/react-query': '^5.108.4', '@nestjs/swagger': '^12.1.3' });
    expect(pkg.devDependencies).toMatchObject({ orval: '^8.51.0' });
    expect(read(tree, 'pnpm-workspace.yaml')).toBe("packages:\n  - 'apps/*'\n  - 'libs/shared-types'\nallowBuilds:\n  nx: true\n  esbuild: false\n  '@scarf/scarf': false\n");
    expect(report.buildScripts).toEqual({ recorded: ['esbuild', '@scarf/scarf'] });
    expect(report.installCommand).toBe('pnpm install --no-frozen-lockfile');
  });

  it('url input: no @nestjs/swagger and no @scarf/scarf line', () => {
    const tree = workspace();
    runAddOpenApi(tree, { input: 'url' });
    expect(readJson(tree, 'package.json').dependencies).toEqual({ react: '19.2.0', '@tanstack/react-query': '^5.108.4' });
    expect(read(tree, 'pnpm-workspace.yaml')).toContain('  esbuild: false\n');
    expect(read(tree, 'pnpm-workspace.yaml')).not.toContain('scarf');
  });

  it('reports a dependency below the version add-openapi was checked on, with the command to raise it, and leaves it', () => {
    const tree = workspace();
    tree.write('package.json', json({ ...readJson(tree, 'package.json'), devDependencies: { nx: '24.1.0', vite: '^8.0.0', orval: '^8.20.0' } }));
    const report = runAddOpenApi(tree, {});
    expect(readJson(tree, 'package.json').devDependencies.orval).toBe('^8.20.0');
    expect(report.dependencies?.outdated).toEqual([expect.stringContaining('orval ^8.20.0 is older than add-openapi needs (^8.51.0)')]);
    expect(report.dependencies?.outdated[0]).toContain('raise it with: pnpm add -D -w orval@^8.51.0');
  });

  it('npm: no pnpm-workspace.yaml change and npm install', () => {
    const tree = workspace();
    tree.delete('pnpm-workspace.yaml');
    tree.delete('pnpm-lock.yaml');
    tree.write('package-lock.json', '{}\n');
    const report = runAddOpenApi(tree, {});
    expect(report.buildScripts).toBeNull();
    expect(report.installCommand).toBe('npm install');
  });

  it('records the app and the input in toolkit.config.json — never a URL or a file path', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, {});
    expect(report.record).toBe('created');
    expect(readJson(tree, 'toolkit.config.json')).toEqual({ openapi: { input: 'nest', projects: ['@a/web'] } });
  });
});

const changedFiles = (tree: Tree) => tree.listChanges().filter((change) => change.type !== 'DELETE').map((change) => [change.path, change.content?.toString('utf-8') ?? ''] as const);

describe('add-openapi — url and file input', () => {
  it('url input writes the fetch-openapi target and script, says in which order to run them, and no URL is anywhere', () => {
    const tree = workspace();
    const report = runAddOpenApi(tree, { input: 'url' });
    expect(outcomes(report)['tools/fetch-openapi.mjs']).toBe('created');
    expect(tree.exists('apps/api/src/openapi.ts')).toBe(false);
    const targets = readJson(tree, 'libs/shared-types/project.json').targets;
    expect(targets['fetch-openapi']).toEqual({
      command: 'node tools/fetch-openapi.mjs libs/shared-types/openapi/api.json',
      options: { cwd: '{workspaceRoot}' },
      cache: false,
    });
    expect(targets['generate-api'].dependsOn).toBeUndefined();
    expect(targets['generate-api'].inputs[0]).toBe('{workspaceRoot}/libs/shared-types/openapi/api.json');
    const next = report.nextSteps.join('\n');
    expect(next).toMatch(/OPENAPI_URL[^]*fetch-openapi[^]*generate-api/);
    expect(next).toContain("No dev proxy was added: the API isn't an Nx Nest app here.");
    for (const [path, content] of changedFiles(tree)) expect([path, /https?:\/\//.test(content)]).toEqual([path, false]);
  });

  it('file input copies the normalized document into the snapshot and records the path nowhere', () => {
    const dir = mkdtempSync(join(tmpdir(), 'add-openapi-doc-'));
    try {
      const document = { openapi: '3.1.0', info: { title: 'api', version: '1' }, servers: [{ url: 'https://internal.example' }], paths: { '/api/posts': { get: { responses: {} } } } };
      writeFileSync(join(dir, 'api.json'), JSON.stringify(document));
      const tree = workspace();
      const report = runAddOpenApi(tree, { input: 'file', file: join(dir, 'api.json') });
      expect(outcomes(report)['libs/shared-types/openapi/api.json']).toBe('created');
      const snapshot = readJson(tree, 'libs/shared-types/openapi/api.json');
      expect(snapshot.servers).toBeUndefined();
      expect(Object.keys(snapshot.paths)).toEqual(['/api/posts']);
      expect(readJson(tree, 'toolkit.config.json')).toEqual({ openapi: { input: 'file', projects: ['@a/web'] } });
      for (const [path, content] of changedFiles(tree)) expect([path, content.includes(dir)]).toEqual([path, false]);
      expect(renderAddOpenApiReport(report)).not.toContain(dir);
      expect(report.nextSteps.join('\n')).toContain('To refresh it, copy the new document (JSON) over libs/shared-types/openapi/api.json');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('express workspace with url input: the api is left alone', () => {
    const tree = workspace('react-vite', 'express');
    const report = runAddOpenApi(tree, { input: 'url' });
    expect(report.refusal).toBeNull();
    expect(read(tree, 'apps/api/eslint.config.mjs')).toBe(API_ESLINT);
    expect(report.steps.map((step) => step.file).filter((file) => file.startsWith('apps/api/'))).toEqual([]);
  });

  it('every input: the generate-api command, the CI lines, and for nest the api-uses-its-own-DTOs line', () => {
    const nest = runAddOpenApi(workspace(), {}).nextSteps.join('\n');
    expect(nest).toContain('pnpm nx run @a/shared-types:generate-api');
    expect(nest).toContain('nx run @a/shared-types:generate-api --skip-nx-cache');
    expect(nest).toContain('git diff --exit-code');
    expect(nest).toContain("@a/api keeps using its own DTOs: @a/shared-types/generated is built from @a/api's document, after it builds.");
    const url = runAddOpenApi(workspace(), { input: 'url' }).nextSteps.join('\n');
    expect(url).not.toContain('own DTOs');
  });
});

const contents = (tree: Tree) => new Map(changedFiles(tree));

describe('add-openapi — reruns, a second app, dry runs', () => {
  it('a second app appends to the orval config, widens generate-api and is recorded once', () => {
    const tree = workspace();
    tree.write('apps/admin/project.json', json({ name: '@a/admin', projectType: 'application', sourceRoot: 'apps/admin/src' }));
    tree.write('apps/admin/vite.config.mts', VITE);
    tree.write('apps/admin/tsconfig.app.json', json({ extends: '../../tsconfig.base.json' }));
    runAddOpenApi(tree, { project: '@a/web' });
    const report = runAddOpenApi(tree, { project: '@a/admin' });
    expect(outcomes(report)['orval.config.mjs']).toBe('applied');
    expect(read(tree, 'orval.config.mjs')).toContain("  '@a/web': {");
    expect(read(tree, 'orval.config.mjs')).toContain("  '@a/admin': {");
    const generate = readJson(tree, 'libs/shared-types/project.json').targets['generate-api'];
    expect(generate.inputs).toContain('{workspaceRoot}/apps/admin/src/shared/api/fetcher.ts');
    expect(generate.outputs).toEqual(['{workspaceRoot}/libs/shared-types/src/generated.ts', '{workspaceRoot}/apps/web/src/shared/api/generated', '{workspaceRoot}/apps/admin/src/shared/api/generated']);
    expect(report.targets.find((step) => step.target === 'generate-api')?.outcome).toBe('extended');
    expect(readJson(tree, 'toolkit.config.json')).toEqual({ openapi: { input: 'nest', projects: ['@a/web', '@a/admin'] } });
  });

  it('--dryRun writes nothing and reports what the real run does', () => {
    for (const frontend of ['react-vite', 'next'] as const) {
      const dry = workspace(frontend);
      const before = contents(dry);
      const dryReport = renderAddOpenApiReport(runAddOpenApi(dry, { dryRun: true }));
      expect(contents(dry)).toEqual(before);
      const real = renderAddOpenApiReport(runAddOpenApi(workspace(frontend), {}));
      expect(dryReport.split('\n').filter((line) => !line.includes('dry-run'))).toEqual(real.split('\n'));
    }
  });

  it('a second run changes nothing', () => {
    for (const [frontend, input] of [['react-vite', 'nest'], ['next', 'nest'], ['react-vite', 'url']] as const) {
      const tree = workspace(frontend);
      runAddOpenApi(tree, { input });
      const after = contents(tree);
      const report = runAddOpenApi(tree, { input });
      expect(contents(tree)).toEqual(after);
      expect(report.steps.filter((step) => step.outcome !== 'already-applied')).toEqual([]);
      expect(report.targets.filter((step) => step.outcome !== 'present')).toEqual([]);
      expect([report.dependencies?.added, report.installCommand, report.buildScripts?.recorded, report.record]).toEqual([[], null, [], 'unchanged']);
    }
  });

  it('reports the nest run on React (Vite)', () => {
    expect(renderAddOpenApiReport(runAddOpenApi(workspace(), {}))).toMatchSnapshot();
  });
});

describe('add-openapi — after the review', () => {
  it('refuses a shared-types package.json that is not JSON, without throwing', () => {
    const tree = workspace();
    tree.write('libs/shared-types/package.json', '{ "name": "@a/shared-types", }\n');
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'unreadable-shared-types-package', path: 'libs/shared-types/package.json' });
    expect(text).toContain('libs/shared-types/package.json');
  });

  it("refuses an app whose shared/api/generated already holds files — orval's clean would delete them — unless add-openapi recorded the app", () => {
    const tree = workspace();
    tree.write('apps/web/src/shared/api/generated/mine.ts', 'export const mine = 1;\n');
    const { report, text } = refusal(tree);
    expect(report.refusal).toEqual({ reason: 'existing-generated-folder', folder: 'apps/web/src/shared/api/generated' });
    expect(text).toContain('apps/web/src/shared/api/generated');
    tree.write('toolkit.config.json', json({ openapi: { input: 'nest', projects: ['@a/web'] } }));
    expect(runAddOpenApi(tree, {}).refusal).toBeNull();
  });

  it("imports AppModule from where main.ts does (Nest CLI's layout)", () => {
    const tree = workspace();
    tree.write('apps/api/src/main.ts', MAIN_TS.replace("from './app/app.module'", "from './app.module'"));
    runAddOpenApi(tree, {});
    expect(read(tree, 'apps/api/src/openapi.ts')).toContain("import { AppModule } from './app.module';");
  });

  it("an AppModule import it can't read: openapi.ts, its tsconfig, the webpack lines and the openapi target are left out and reported", () => {
    const tree = workspace();
    tree.write('apps/api/src/main.ts', MAIN_TS.replace('import { AppModule }', 'import { AppModule as Root }').replace('create(AppModule)', 'create(Root)'));
    const report = runAddOpenApi(tree, {});
    expect(tree.exists('apps/api/src/openapi.ts')).toBe(false);
    expect(tree.exists('apps/api/tsconfig.webpack.json')).toBe(false);
    expect(read(tree, 'apps/api/webpack.config.js')).toBe(WEBPACK);
    expect(report.steps.find((step) => step.file === 'apps/api/src/openapi.ts')).toMatchObject({ outcome: 'not-wired' });
    expect(report.steps.find((step) => step.file === 'apps/api/webpack.config.js')).toMatchObject({ outcome: 'not-wired' });
    expect(report.targets.find((step) => step.target === 'openapi')).toMatchObject({ outcome: 'not-written' });
    expect(renderAddOpenApiReport(report)).toContain('import { AppModule }');
  });

  it("an existing shared/proxy/index.ts is reported with its own reason, not shared/api's", () => {
    const tree = workspace('next');
    tree.write('apps/web/src/shared/proxy/index.ts', "export * from './mine';\n");
    const report = runAddOpenApi(tree, {});
    const step = report.steps.find((entry) => entry.file === 'apps/web/src/shared/proxy/index.ts');
    expect(step).toMatchObject({ outcome: 'kept' });
    expect(step?.reason).toContain("./proxy");
    expect(step?.reason).not.toContain('./generated');
  });

  it('a Next.js app without src/: the files in its root, the route in app/ importing the proxy beside it', () => {
    const tree = workspace('next');
    for (const path of ['apps/web/src/app/layout.tsx', 'apps/web/src/app/page.tsx', 'apps/web/src/app/api/hello/route.ts']) {
      tree.write(path.replace('/src/', '/'), read(tree, path) ?? '');
      tree.delete(path);
    }
    tree.write('apps/web/tsconfig.json', json({ compilerOptions: {} }));
    runAddOpenApi(tree, {});
    expect(tree.exists('apps/web/shared/proxy/proxy.ts')).toBe(true);
    expect(read(tree, 'apps/web/app/api/[[...path]]/route.ts')).toContain("import { proxyToApi } from '../../../shared/proxy';");
    expect(tree.exists('apps/web/app/query-provider.tsx')).toBe(true);
  });

  it('a Next.js app at the workspace root: routes are read and the route goes in src/app', () => {
    const tree = workspace('none', 'none');
    tree.write('package.json', json({ name: '@a/site', private: true, dependencies: { next: '~16.4.6', react: '19.2.0' } }));
    tree.write('next.config.js', 'module.exports = {};\n');
    tree.write('tsconfig.json', json({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }));
    tree.write('src/app/layout.tsx', LAYOUT);
    tree.write('src/app/api/hello/route.ts', "export function GET() { return new Response('hi'); }\n");
    const report = runAddOpenApi(tree, { input: 'url' });
    expect(report.refusal).toBeNull();
    expect(read(tree, 'src/app/api/[[...path]]/route.ts')).toContain("import { proxyToApi } from '@/shared/proxy';");
    expect(report.nextSteps.join('\n')).toContain('src/app/api/hello/route.ts');
    const blocked = workspace('none', 'none');
    for (const path of ['package.json', 'next.config.js', 'tsconfig.json', 'src/app/layout.tsx']) blocked.write(path, read(tree, path) ?? '');
    blocked.write('src/app/api/[...x]/route.ts', 'export function GET() { return new Response(null); }\n');
    expect(runAddOpenApi(blocked, { input: 'url' }).refusal).toEqual({ reason: 'existing-api-route', routes: ['src/app/api/[...x]/route.ts'] });
  });

  it("an app root that holds an api folder: the route and query-provider.tsx go in that app's src/app", () => {
    const tree = workspace('none', 'none');
    tree.write('package.json', json({ name: '@a/source', private: true, dependencies: { next: '~16.4.6', react: '19.2.0' } }));
    tree.write('apps/api/web/project.json', json({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/api/web' }));
    tree.write('apps/api/web/next.config.js', 'module.exports = {};\n');
    tree.write('apps/api/web/src/app/layout.tsx', LAYOUT);
    runAddOpenApi(tree, { input: 'url' });
    expect(tree.exists('apps/api/web/src/app/api/[[...path]]/route.ts')).toBe(true);
    expect(tree.exists('apps/api/web/src/app/query-provider.tsx')).toBe(true);
  });
});
