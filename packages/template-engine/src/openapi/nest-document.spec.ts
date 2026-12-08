import { execFileSync } from 'node:child_process';
import { nestAppModuleImport, nestGlobalPrefix, nestWebpackTsconfig, wireOpenApiWebpack } from './nest-document.ts';

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });

const LINES = {
  entry: "additionalEntryPoints: [{ entryName: 'openapi', entryPath: './src/openapi.ts' }],",
  tsConfig: "tsConfig: './tsconfig.webpack.json',",
  transformer: "transformers: [{ name: '@nestjs/swagger/plugin', options: { introspectComments: true } }],",
};

/** The multi-line layout of the lines add-openapi passes in (the templates spec pins the same text). */
const MULTI_LINE = {
  entry: "additionalEntryPoints: [\n  { entryName: 'openapi', entryPath: './src/openapi.ts' },\n],",
  tsConfig: "tsConfig: './tsconfig.webpack.json',",
  transformer: "transformers: [\n  {\n    name: '@nestjs/swagger/plugin',\n    options: { introspectComments: true },\n  },\n],",
};

/** apps/api/webpack.config.js as Nx 24.1.0's @nx/nest:application writes it. */
const NX_WEBPACK = [
  "const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');",
  "const { join } = require('path');",
  '',
  'module.exports = {',
  '  output: {',
  "    path: join(__dirname, 'dist'),",
  '    clean: true,',
  "    ...(process.env.NODE_ENV !== 'production' && {",
  "      devtoolModuleFilenameTemplate: '[absolute-resource-path]',",
  '    }),',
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

const WIRED = NX_WEBPACK.replace(
  "      main: './src/main.ts',\n      tsConfig: './tsconfig.app.json',\n",
  "      main: './src/main.ts',\n      additionalEntryPoints: [{ entryName: 'openapi', entryPath: './src/openapi.ts' }],\n      tsConfig: './tsconfig.webpack.json',\n",
).replace(
  '      sourceMap: true,\n    }),',
  "      sourceMap: true,\n      transformers: [{ name: '@nestjs/swagger/plugin', options: { introspectComments: true } }],\n    }),",
);

describe('nestAppModuleImport', () => {
  it("reads where main.ts imports AppModule from: Nx's layout, Nest CLI's, beside other names", () => {
    expect(nestAppModuleImport("import { NestFactory } from '@nestjs/core';\nimport { AppModule } from './app/app.module';\n")).toBe('./app/app.module');
    expect(nestAppModuleImport('import { AppModule } from "./app.module";\n')).toBe('./app.module');
    expect(nestAppModuleImport("import { Logger, AppModule } from './root';\n")).toBe('./root');
  });

  it('is null when that import is renamed, missing, only in a comment, or there twice', () => {
    for (const main of [
      "import { AppModule as Root } from './app.module';\n",
      "import { RootModule } from './root.module';\n",
      "// import { AppModule } from './app/app.module';\n",
      "import { AppModule } from './a';\nimport { AppModule } from './b';\n",
    ]) {
      expect(nestAppModuleImport(main)).toBeNull();
    }
  });
});

describe('nestGlobalPrefix', () => {
  it("nestGlobalPrefix reads Nx's const globalPrefix, a literal, none, or reports an expression", () => {
    expect(nestGlobalPrefix("  const globalPrefix = 'api';\n  app.setGlobalPrefix(globalPrefix);\n")).toEqual({ kind: 'prefix', prefix: 'api' });
    expect(nestGlobalPrefix('  app.setGlobalPrefix("v1");\n')).toEqual({ kind: 'prefix', prefix: 'v1' });
    expect(nestGlobalPrefix("  // app.setGlobalPrefix('old');\n  await app.listen(3000);\n")).toEqual({ kind: 'none' });
    expect(nestGlobalPrefix('  app.setGlobalPrefix(process.env.PREFIX);\n')).toEqual({
      kind: 'unrecognized',
      line: 'app.setGlobalPrefix(process.env.PREFIX);',
    });
    expect(nestGlobalPrefix("  app.setGlobalPrefix('a');\n  app.setGlobalPrefix('b');\n")).toEqual({
      kind: 'unrecognized',
      line: "app.setGlobalPrefix('a');",
    });
  });
});

describe('wireOpenApiWebpack', () => {
  it("wireOpenApiWebpack adds the entry, swaps the tsconfig and adds the transformer to Nx's webpack config", () => {
    expect(wireOpenApiWebpack(NX_WEBPACK, LINES)).toEqual({ status: 'applied', text: WIRED });
  });

  it("wireOpenApiWebpack indents every line of a multi-line option, and Nx's config with add-openapi's lines is what Prettier leaves", () => {
    const result = wireOpenApiWebpack(NX_WEBPACK, MULTI_LINE);
    expect(result.status).toBe('applied');
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain("      additionalEntryPoints: [\n        { entryName: 'openapi', entryPath: './src/openapi.ts' },\n      ],\n");
    expect(prettier('webpack.config.js', text)).toBe(text);
    expect(wireOpenApiWebpack(text, MULTI_LINE)).toEqual({ status: 'already-applied' });
  });

  it('wireOpenApiWebpack is already-applied on its own output', () => {
    expect(wireOpenApiWebpack(WIRED, LINES)).toEqual({ status: 'already-applied' });
  });

  it('wireOpenApiWebpack leaves a config without exactly one NxAppWebpackPlugin call unrecognized', () => {
    expect(wireOpenApiWebpack('module.exports = { entry: "./src/main.ts" };\n', LINES)).toEqual({ status: 'unrecognized', reason: 'no-nx-webpack-plugin' });
    const twice = NX_WEBPACK.replace('  plugins: [\n', '  plugins: [\n    new NxAppWebpackPlugin({ main: "./src/other.ts" }),\n');
    expect(wireOpenApiWebpack(twice, LINES)).toEqual({ status: 'unrecognized', reason: 'several-nx-webpack-plugins' });
    const commented = NX_WEBPACK.replace('    new NxAppWebpackPlugin({', '    // new NxAppWebpackPlugin({ main: "./x.ts" }),\n    new NxAppWebpackPlugin({');
    expect(wireOpenApiWebpack(commented, LINES).status).toBe('applied');
  });

  it('wireOpenApiWebpack leaves a config that already sets transformers or additionalEntryPoints unrecognized', () => {
    const transformers = NX_WEBPACK.replace('      sourceMap: true,\n', "      sourceMap: true,\n      transformers: [{ name: 'other' }],\n");
    expect(wireOpenApiWebpack(transformers, LINES)).toEqual({ status: 'unrecognized', reason: 'options-already-set' });
    const entries = NX_WEBPACK.replace('      sourceMap: true,\n', "      sourceMap: true,\n      additionalEntryPoints: [],\n");
    expect(wireOpenApiWebpack(entries, LINES)).toEqual({ status: 'unrecognized', reason: 'options-already-set' });
  });

  it('wireOpenApiWebpack leaves another tsConfig, a missing main or a last option without a comma unrecognized', () => {
    expect(wireOpenApiWebpack(NX_WEBPACK.replace("'./tsconfig.app.json'", "'./tsconfig.build.json'"), LINES)).toEqual({ status: 'unrecognized', reason: 'tsconfig-shape' });
    expect(wireOpenApiWebpack(NX_WEBPACK.replace("      main: './src/main.ts',\n", ''), LINES)).toEqual({ status: 'unrecognized', reason: 'main-shape' });
    expect(wireOpenApiWebpack(NX_WEBPACK.replace('      sourceMap: true,\n', '      sourceMap: true\n'), LINES)).toEqual({ status: 'unrecognized', reason: 'no-trailing-comma' });
  });

  it('wireOpenApiWebpack keeps CRLF line endings', () => {
    const result = wireOpenApiWebpack(NX_WEBPACK.replace(/\n/g, '\r\n'), LINES);
    expect(result).toEqual({ status: 'applied', text: WIRED.replace(/\n/g, '\r\n') });
  });
});

describe('nestWebpackTsconfig', () => {
  const NX_APP = { include: ['src/**/*.ts'], exclude: ['out-tsc', 'dist', 'src/**/*.spec.ts', 'eslint.config.mjs'] };
  const SHARED = '../../libs/shared-types/src';

  it("keeps the app's include and exclude and adds shared-types' sources without generated.ts and tests", () => {
    expect(nestWebpackTsconfig({ apiRoot: 'apps/api', sharedTypesRoot: 'libs/shared-types', appTsconfig: NX_APP })).toMatchObject({
      rootDir: '../..',
      include: ['src/**/*.ts', `${SHARED}/**/*.ts`],
      exclude: ['out-tsc', 'dist', 'src/**/*.spec.ts', 'eslint.config.mjs', `${SHARED}/generated.ts`, `${SHARED}/**/*.spec.ts`, `${SHARED}/**/*.test.ts`],
    });
  });

  it('reaches shared-types and the workspace root from wherever the api and shared-types are', () => {
    expect(nestWebpackTsconfig({ apiRoot: 'services/backend/api', sharedTypesRoot: 'packages/contracts', appTsconfig: NX_APP })).toMatchObject({
      rootDir: '../../..',
      include: ['src/**/*.ts', '../../../packages/contracts/src/**/*.ts'],
    });
    expect(nestWebpackTsconfig({ apiRoot: '.', sharedTypesRoot: 'libs/shared-types', appTsconfig: NX_APP })).toMatchObject({
      rootDir: '.',
      include: ['src/**/*.ts', 'libs/shared-types/src/**/*.ts'],
    });
  });

  it("with no exclude in tsconfig.app.json, leaves out its outDir and declarationDir as TypeScript's default does", () => {
    const appTsconfig = { include: ['src/**/*.ts'], compilerOptions: { outDir: 'dist', declarationDir: 'types' } };
    expect(nestWebpackTsconfig({ apiRoot: 'apps/api', sharedTypesRoot: 'libs/shared-types', appTsconfig }).exclude).toEqual([
      'node_modules',
      'bower_components',
      'jspm_packages',
      'dist',
      'types',
      `${SHARED}/generated.ts`,
      `${SHARED}/**/*.spec.ts`,
      `${SHARED}/**/*.test.ts`,
    ]);
    // an exclude of its own already says what to leave out
    expect(nestWebpackTsconfig({ apiRoot: 'apps/api', sharedTypesRoot: 'libs/shared-types', appTsconfig: { ...appTsconfig, exclude: ['x'] } }).exclude[0]).toBe('x');
  });

  it("falls back to TypeScript's own defaults when tsconfig.app.json has no include or exclude", () => {
    for (const appTsconfig of [null, {}, { include: 'src', exclude: [1] }]) {
      expect(nestWebpackTsconfig({ apiRoot: 'apps/api', sharedTypesRoot: 'libs/shared-types', appTsconfig })).toMatchObject({
        include: ['**/*', `${SHARED}/**/*.ts`],
        exclude: ['node_modules', 'bower_components', 'jspm_packages', `${SHARED}/generated.ts`, `${SHARED}/**/*.spec.ts`, `${SHARED}/**/*.test.ts`],
      });
    }
  });

  it('writes include and exclude as Prettier prints them, short or long', () => {
    for (const [apiRoot, sharedTypesRoot] of [['apps/api', 'libs/shared-types'], ['apps/a-long-backend-folder/api', 'libs/a-long-shared-types-folder-name']]) {
      const { includeProperty, excludeProperty } = nestWebpackTsconfig({ apiRoot, sharedTypesRoot, appTsconfig: NX_APP });
      const file = `{\n  "extends": "./tsconfig.app.json",\n${includeProperty}\n${excludeProperty}\n}\n`;
      expect(prettier('tsconfig.webpack.json', file)).toBe(file);
    }
  });
});
