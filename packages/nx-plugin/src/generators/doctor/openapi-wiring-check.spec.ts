import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { runAddOpenApi } from '../add-openapi/generator.ts';
import { buildOpenApiWiringCheck } from './openapi-wiring-check.ts';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const readJson = (tree: Tree, path: string) => JSON.parse(tree.read(path, 'utf-8') ?? 'null');
const changes = (tree: Tree) => new Map(tree.listChanges().map((change) => [change.path, change.content?.toString('utf-8')]));
// Nx 24.1.0's api webpack config and main.ts, as create-nx-archweave's react-vite + nest workspace has them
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
const MAIN_TS = "import { NestFactory } from '@nestjs/core';\nimport { AppModule } from './app/app.module';\n\nasync function bootstrap() {\n  const app = await NestFactory.create(AppModule);\n  app.setGlobalPrefix('api');\n  await app.listen(3000);\n}\n\nbootstrap();\n";

/** A React (Vite) app and a Nest api, wired by add-openapi with `input`. */
function wired(input: 'nest' | 'url' = 'nest'): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('package.json', json({ name: '@a/source', private: true, dependencies: { react: '19.2.0' }, devDependencies: { nx: '24.1.0', vite: '^8.0.0' } }));
  tree.write('pnpm-workspace.yaml', "packages:\n  - 'apps/*'\n  - 'libs/shared-types'\n");
  tree.write('tsconfig.base.json', json({ compilerOptions: { strict: true } }));
  tree.write('libs/shared-types/project.json', json({ name: '@a/shared-types', projectType: 'library', sourceRoot: 'libs/shared-types/src' }));
  tree.write('libs/shared-types/package.json', json({ name: '@a/shared-types', private: true, exports: { '.': './src/index.ts', './lib/*': './src/lib/*.ts' } }));
  tree.write('libs/shared-types/src/index.ts', "export * from '@a/shared-types/lib/api-types';\n");
  tree.write('libs/shared-types/src/lib/api-types.ts', 'export interface ApiError { message: string }\n');
  tree.write('apps/api/project.json', json({ name: '@a/api', projectType: 'application', sourceRoot: 'apps/api/src' }));
  tree.write('apps/api/tsconfig.app.json', json({ extends: '../../tsconfig.base.json' }));
  tree.write('apps/api/eslint.config.mjs', "import baseConfig from '../../eslint.config.mjs';\n\nexport default [...baseConfig];\n");
  tree.write('apps/api/webpack.config.js', WEBPACK);
  tree.write('apps/api/src/main.ts', MAIN_TS);
  tree.write('apps/web/project.json', json({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web/src' }));
  tree.write('apps/web/vite.config.mts', "import { defineConfig } from 'vite';\nexport default defineConfig(() => ({ server: { port: 4200 } }));\n");
  tree.write('apps/web/index.html', '<script type="module" src="/src/main.tsx"></script>\n');
  tree.write('apps/web/tsconfig.app.json', json({ extends: '../../tsconfig.base.json' }));
  tree.write('apps/web/src/main.tsx', '');
  const report = runAddOpenApi(tree, { input });
  if (report.refusal !== null) throw new Error(`add-openapi refused: ${JSON.stringify(report.refusal)}`);
  return tree;
}
const withoutKey = (tree: Tree, path: string, keys: string[]) => {
  const value = readJson(tree, path);
  let node = value;
  for (const key of keys.slice(0, -1)) node = node[key];
  delete node[keys[keys.length - 1]];
  tree.write(path, json(value));
};

describe('doctor — add-openapi wiring', () => {
  it('passes, with nothing to check, where add-openapi never ran', () => {
    const check = buildOpenApiWiringCheck(createTreeWithEmptyWorkspace());
    expect([check.id, check.status, check.message]).toEqual(['openapi-wiring', 'pass', 'add-openapi has not set up an app here — nothing to check']);
  });

  it('passes with the five pieces in place (nest input, React on Vite)', () => {
    const check = buildOpenApiWiringCheck(wired());
    expect([check.status, check.evidence]).toEqual([
      'pass',
      [
        'orval.config.mjs: the @a/web entry',
        'apps/api/project.json: the openapi target',
        'apps/api/webpack.config.js: the openapi entry',
        'libs/shared-types/package.json: the ./generated export',
        '@a/web: build waits for ^generate-api',
        '@a/web: typecheck waits for ^generate-api',
      ],
    ]);
  });

  it.each([
    ['orval.config.mjs deleted', (tree: Tree) => tree.delete('orval.config.mjs'), 'missing: orval.config.mjs (no orval config)'],
    ["the app's orval entry gone", (tree: Tree) => tree.write('orval.config.mjs', 'export default {};\n'), 'missing: orval.config.mjs: the @a/web entry'],
    ["the api's openapi target gone", (tree: Tree) => withoutKey(tree, 'apps/api/project.json', ['targets', 'openapi']), 'missing: apps/api/project.json: the openapi target'],
    ['the webpack lines gone', (tree: Tree) => tree.write('apps/api/webpack.config.js', WEBPACK), 'missing: apps/api/webpack.config.js: the openapi entry'],
    ['the ./generated export gone', (tree: Tree) => withoutKey(tree, 'libs/shared-types/package.json', ['exports', './generated']), 'missing: libs/shared-types/package.json: the ./generated export'],
    ["the app's build no longer waiting", (tree: Tree) => withoutKey(tree, 'apps/web/project.json', ['targets', 'build']), 'missing: @a/web: build waits for ^generate-api'],
  ])('warns, writing nothing, with %s', (_, change, said) => {
    const tree = wired();
    change(tree);
    const before = changes(tree);
    const check = buildOpenApiWiringCheck(tree);
    expect([check.status, check.evidence.filter((line) => line.startsWith('missing: ')), changes(tree)]).toEqual(['warning', [said], before]);
    expect(check.message).toBe(said);
    expect(check.suggestedAction).toBe('Rerun nx g @clearlydev/nx-archweave:add-openapi --project=@a/web --input=nest (try --dryRun first): it adds what is missing and leaves the rest.');
  });

  it('url input: no api pieces to check', () => {
    const check = buildOpenApiWiringCheck(wired('url'));
    expect([check.status, check.evidence.some((line) => line.includes('apps/api'))]).toEqual(['pass', false]);
  });

  it('warns about a recorded app that is gone, and a nest input with no Nest app', () => {
    const tree = wired();
    const record = readJson(tree, 'toolkit.config.json');
    tree.write('toolkit.config.json', json({ ...record, openapi: { ...record.openapi, projects: ['@a/web', '@a/admin'] } }));
    tree.delete('apps/api/src/main.ts');
    const check = buildOpenApiWiringCheck(tree);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain('missing: @a/admin (recorded in toolkit.config.json, no such project)');
    expect(check.evidence).toContain('missing: the Nest app --input=nest builds the document from (a folder named api, or the api.root add-backend recorded)');
  });
});
