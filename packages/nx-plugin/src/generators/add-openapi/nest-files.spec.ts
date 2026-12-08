import { execFileSync } from 'node:child_process';
import { parse, type ParseError } from 'jsonc-parser';
import { nestWebpackTsconfig } from '@nx-archweave/template-engine';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';

const NEST_FILES = `${generatorFilesDir('add-openapi', import.meta.url)}/nest`;

/** tsconfig.app.json as Nx's Nest generator writes it (include and exclude are what matter here). */
const NX_APP_TSCONFIG = { include: ['src/**/*.ts'], exclude: ['out-tsc', 'dist', 'src/**/*.test.ts', 'src/**/*.spec.ts', 'eslint.config.mjs'] };
const webpackTsconfig = (sharedTypesRoot = 'libs/shared-types') => nestWebpackTsconfig({ apiRoot: 'apps/api', sharedTypesRoot, appTsconfig: NX_APP_TSCONFIG });

function render(globalPrefix: string, appModule = './app/app.module'): Map<string, string> {
  const files = renderTemplateFiles(NEST_FILES, 'apps/api', {
    project: '@acme/api',
    title: 'api',
    appModule,
    globalPrefix,
    snapshot: 'libs/shared-types/openapi/api.json',
    ...webpackTsconfig(),
  });
  return new Map(files.map((file) => [file.filePath, file.content]));
}

const openapi = (globalPrefix = 'api'): string => render(globalPrefix).get('apps/api/src/openapi.ts') ?? '';

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });

describe('add-openapi Nest files', () => {
  it('renders exactly openapi.ts and tsconfig.webpack.json', () => {
    expect([...render('api').keys()]).toEqual(['apps/api/src/openapi.ts', 'apps/api/tsconfig.webpack.json']);
  });

  it('renders openapi.ts with preview on, logger off and abortOnError off', () => {
    expect(openapi()).toContain('NestFactory.create(AppModule, {\n    preview: true,\n    logger: false,\n    abortOnError: false,\n  })');
    expect(openapi()).toContain("import { AppModule } from './app/app.module';");
    expect(openapi()).toContain("const SNAPSHOT = 'libs/shared-types/openapi/api.json';");
    expect(openapi()).toContain('writeDocument(process.argv[2] ?? SNAPSHOT)');
    expect(openapi()).toContain("const TITLE = 'api';");
    expect(openapi()).toContain('.setTitle(TITLE)');
    expect(openapi()).toContain('nx run @acme/api:openapi');
  });

  it('imports AppModule from where main.ts does', () => {
    expect(render('api', './app.module').get('apps/api/src/openapi.ts')).toContain("import { AppModule } from './app.module';");
  });

  it('renders the global prefix from main.ts, and none when main.ts sets none', () => {
    expect(openapi('api')).toContain("  app.setGlobalPrefix('api');\n");
    expect(openapi('')).not.toContain('setGlobalPrefix');
    expect(openapi('')).toContain('    abortOnError: false,\n  });\n  const config');
  });

  it('names operations <resource>_<method>', () => {
    expect(openapi()).toContain(
      "const operationIdFactory = (controller: string, method: string): string =>\n  `${controller.replace(/Controller$/, '')}_${method}`;",
    );
    expect(openapi()).toContain('SwaggerModule.createDocument(app, config, {\n    operationIdFactory,\n  })');
  });

  it('fails with one line naming the operationId, its controller and both routes when two routes share one', () => {
    const text = openapi();
    expect(text).toContain(
      "`operationId ${id} is used by more than one route (${id.slice(0, split)}Controller.${id.slice(split + 1)}): ${list.join(', ')}`",
    );
    expect(text).toContain("throw new Error(`${shared.join('; ')}. Rename one controller or method.`);");
    expect(text).toContain('const reason = error instanceof Error ? error.message : String(error);');
    expect(text).toContain('console.error(`openapi: could not build the document — ${reason}`);');
    expect(text).toContain('process.exit(1);');
    // the check runs before anything is written
    expect(text.indexOf('sharedOperationIds(document)')).toBeLessThan(text.indexOf('writeFileSync(out'));
  });

  it('drops servers at every level before writing', () => {
    const text = openapi();
    expect(text).toContain('delete (document as { servers?: unknown }).servers;');
    expect(text).toContain('delete (item as { servers?: unknown }).servers;');
    expect(text).toContain('delete (operation as { servers?: unknown }).servers;');
    expect(text.indexOf('dropServers(document)')).toBeLessThan(text.indexOf('writeFileSync(out'));
  });

  it('says on which Nest version it was checked', () => {
    expect(openapi()).toContain('Checked on Nest 12.6.3.');
  });

  it("renders files Prettier leaves as they are with a new Nx workspace's settings", () => {
    for (const globalPrefix of ['api', '']) {
      for (const [path, content] of render(globalPrefix)) expect(prettier(path, content)).toBe(content);
    }
    // the title and the snapshot path sit alone on a line: up to 63 and 60 characters keep this shape
    const long = renderTemplateFiles(NEST_FILES, 'apps/api', {
      project: '@a-long-organisation-name/a-long-api-project-name',
      title: '@a-long-organisation-name/a-long-api-project-name-to-63-charsxy',
      appModule: './app/app.module',
      globalPrefix: 'api/v1',
      snapshot: 'libs/a-long-shared-types-folder-name/openapi/api-to-60x.json',
      ...webpackTsconfig('libs/a-long-shared-types-folder-name'),
    });
    expect(long.find((file) => file.filePath.endsWith('openapi.ts'))?.content).toContain("  app.setGlobalPrefix('api/v1');");
    // both shapes of an array reach the Prettier check: include on one line here, below its key in the long case
    expect(render('api').get('apps/api/tsconfig.webpack.json')).toContain('  "include": ["src/**/*.ts", "../../libs/shared-types/src/**/*.ts"],\n');
    expect(long.find((file) => file.filePath.endsWith('tsconfig.webpack.json'))?.content).toContain('  "include": [\n    "src/**/*.ts",\n');
    for (const { filePath, content } of long) expect(prettier(filePath, content)).toBe(content);
  });

  it("renders tsconfig.webpack.json extending tsconfig.app.json with a full emit, and shared-types' sources as its own", () => {
    const errors: ParseError[] = [];
    const config: unknown = parse(render('api').get('apps/api/tsconfig.webpack.json') ?? '', errors);
    expect(errors).toEqual([]);
    expect(config).toEqual({
      extends: './tsconfig.app.json',
      compilerOptions: { emitDeclarationOnly: false, composite: false, declaration: false, declarationMap: false, tsBuildInfoFile: null, rootDir: '../..' },
      include: ['src/**/*.ts', '../../libs/shared-types/src/**/*.ts'],
      exclude: [
        ...NX_APP_TSCONFIG.exclude,
        '../../libs/shared-types/src/generated.ts',
        '../../libs/shared-types/src/**/*.spec.ts',
        '../../libs/shared-types/src/**/*.test.ts',
      ],
    });
  });
});
