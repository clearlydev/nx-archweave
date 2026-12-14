import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAbsolute, join, posix } from 'node:path';
import { getProjects, visitNotIgnoredFiles, type Tree } from '@nx/devkit';
import { parse as parseJsonc } from 'jsonc-parser';
import {
  addApiLintRule,
  addViteApiProxy,
  nestAppModuleImport,
  nestWebpackTsconfig,
  nextRouterBase,
  fetchOpenApiTarget,
  openApiCiLines,
  runNxCommand,
  belowOpenApiMinimum,
  detectYarnFlavor,
  missingOpenApiDependencies,
  OPENAPI_DEPENDENCIES,
  openApiBuildDecisions,
  outdatedDependencyLine,
  packageManagerCommands,
  pnpmMajorFromModulesManifest,
  apiLintRule,
  NX_NEST_DEV_ORIGIN,
  nextProxyRoute,
  viteApiProxyLine,
  viteProxyAssumptionLine,
  viteProxyReportLines,
  appendOrvalEntry,
  orvalAppEntry,
  orvalConfigFile,
  planGeneratedExport,
  planSharedTypesSubpathEntry,
  chainAppToGenerateApi,
  generateApiTarget,
  openApiTarget,
  ORVAL_CONFIG_FILES,
  placeTarget,
  type NxTarget,
  type TargetPlacement,
  nestGlobalPrefix,
  nextApiRoutes,
  OPENAPI_WEBPACK_LINES,
  readOpenApiDocument,
  readSharedTypesConfig,
  sharedTypesLayout,
  wireOpenApiWebpack,
  type EditResult,
} from '@nx-archweave/template-engine';
import type { AddOpenApiGeneratorSchema } from './schema.d.ts';
import { renderAddOpenApiReport, type AddOpenApiReport, type OpenApiInputKind, type OpenApiRefusal, type OpenApiStep, type OpenApiTargetStep } from './render.ts';
import { readApiRecord } from '../shared/api-record.ts';
import { refusalFailure } from '../shared/refusal-exit.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { resolveProjectType } from '../shared/project-type.ts';
import { applyJsonEdits, setJsonValue } from '../shared/json-edit.ts';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';
import { resolveToolTarget, type ToolTargetRefusal } from '../shared/tool-target.ts';
import { readToolkitConfigFile, TOOLKIT_CONFIG_PATH, treePackageManager, type AiHostsRecordOutcome } from '../shared/toolkit-config-file.ts';

const FILES = generatorFilesDir('add-openapi', import.meta.url);
/** add-backend's api app: its folder name, as add-backend looks it up. */
const API_FOLDER = 'api';

const baseNameOf = (root: string): string => root.split('/').pop() ?? root;

/** The Nest app add-backend creates: a project in an `api` folder (declared an application, or one
 * Nx infers with tsconfig.app.json) whose src/main.ts imports @nestjs/core. */
/** The Nest app at `root`, or without one, in a folder named api. */
export function findNestApp(tree: Tree, root: string | null): { project: string; root: string } | null {
  for (const [project, config] of getProjects(tree)) {
    if (root === null ? baseNameOf(config.root) !== API_FOLDER : config.root !== root) continue;
    const application =
      config.projectType === 'application' ||
      (config.projectType === undefined && resolveProjectType(tree, config.root, undefined) === 'application' && tree.exists(`${config.root}/tsconfig.app.json`));
    if (application && /['"]@nestjs\/core['"]/.test(tree.read(`${config.root}/src/main.ts`, 'utf-8') ?? '')) return { project, root: config.root };
  }
  return null;
}

/** Every file under `root` that Nx doesn't ignore, as workspace paths. */
function filesUnder(tree: Tree, root: string): string[] {
  const files: string[] = [];
  visitNotIgnoredFiles(tree, root, (path) => files.push(path));
  return files;
}

export const SNAPSHOT_FILE = 'openapi/api.json';

/** Where the docs say which next.config.js setting an API whose routes end in a slash needs. */
export const TRAILING_SLASH_DOCS = 'https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md#trailing-slashes-with-nextjs';

const UNRECOGNIZED: Record<string, string> = {
  'no-nx-webpack-plugin': 'no NxAppWebpackPlugin call',
  'several-nx-webpack-plugins': 'more than one NxAppWebpackPlugin call',
  'options-already-set': 'its options already set additionalEntryPoints or transformers',
  'main-shape': "no single `main:` option of Nx's shape",
  'tsconfig-shape': "no `tsConfig: './tsconfig.app.json'` option",
  'no-trailing-comma': 'the last option has no trailing comma',
  'options-shape': "the options aren't laid out the way Nx writes them",
  'not-nx-app-config': 'not the config Nx writes — add this object to its config array',
  missing: 'no such file',
};

/** Writes `content` at `path` unless a file is there: the same text is already set up, a file an
 * earlier version wrote and nobody changed (its SHA-256 in `previous`) is replaced, another is kept
 * as it is (and reported). Line endings don't count: a CRLF checkout of the same text is unchanged. */
function writeFile(tree: Tree, path: string, content: string, write: boolean, keptReason?: string, previous: string[] = []): OpenApiStep {
  const raw = tree.read(path, 'utf-8');
  if (raw === null) {
    if (write) tree.write(path, content);
    return { file: path, outcome: 'created' };
  }
  const existing = raw.replace(/\r\n/g, '\n');
  if (existing === content) return { file: path, outcome: 'already-applied' };
  if (previous.includes(createHash('sha256').update(existing).digest('hex'))) {
    if (write) tree.write(path, content);
    const lineEndings = raw === existing ? '' : '; written with LF line endings';
    return { file: path, outcome: 'applied', reason: `the previous template, unchanged${lineEndings}` };
  }
  return keptReason === undefined ? { file: path, outcome: 'kept' } : { file: path, outcome: 'kept', reason: keptReason };
}

/** Applies an edit's result to `path`; a shape the edit doesn't touch is reported with `lines`. */
function editFile(tree: Tree, path: string, edit: (text: string) => EditResult, lines: string[], write: boolean): OpenApiStep {
  const text = tree.read(path, 'utf-8');
  if (text === null) return { file: path, outcome: 'not-wired', reason: UNRECOGNIZED['missing'], lines };
  const result = edit(text);
  if (result.status === 'applied' && write) tree.write(path, result.text);
  if (result.status === 'unrecognized') return { file: path, outcome: 'not-wired', reason: UNRECOGNIZED[result.reason] ?? result.reason, lines };
  return { file: path, outcome: result.status };
}

/** A project's own file and where its targets sit: project.json `targets`, else package.json
 * `nx.targets`. */
export function projectTargets(tree: Tree, root: string): { path: string; base: string[]; targets: Record<string, unknown> } | null {
  for (const [file, base] of [['project.json', ['targets']], ['package.json', ['nx', 'targets']]] as const) {
    const path = posix.join(root, file);
    const raw = tree.read(path, 'utf-8');
    if (raw === null) continue;
    try {
      let node: unknown = JSON.parse(raw);
      for (const key of base) node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[key] : undefined;
      return { path, base: [...base], targets: typeof node === 'object' && node !== null ? (node as Record<string, unknown>) : {} };
    } catch {
      return null;
    }
  }
  return null;
}

const targetLines = (target: NxTarget | unknown): string[] => JSON.stringify(target, null, 2).split('\n');

/** Puts one target into a project's file as `placement` says; a conflict is reported. */
function placeInProject(context: Context, project: string, root: string, name: string, placement: (existing: unknown) => TargetPlacement, wanted?: NxTarget): void {
  const file = projectTargets(context.tree, root);
  if (file === null) {
    context.targets.push({ project, target: name, outcome: 'not-written', reason: `${root} has no project.json or package.json add-openapi can read`, lines: targetLines(wanted ?? {}) });
    return;
  }
  const result = placement(file.targets[name]);
  if (result.status === 'conflict') {
    context.targets.push({ project, target: name, outcome: 'conflict', lines: targetLines(wanted ?? {}) });
    return;
  }
  if (result.status === 'present') {
    context.targets.push({ project, target: name, outcome: 'present' });
    return;
  }
  if (context.write) context.tree.write(file.path, setJsonValue(context.tree.read(file.path, 'utf-8') ?? '', [...file.base, name], result.target));
  context.targets.push({ project, target: name, outcome: result.status === 'added' ? 'added' : 'extended' });
}

/** Nx's webpack config writes the build to `<api root>/dist`; any other output path is the user's. */
const NX_WEBPACK_OUTPUT = /\bpath\s*:\s*join\(\s*__dirname\s*,\s*['"]dist['"]\s*\)/;

interface Context {
  tree: Tree;
  write: boolean;
  steps: OpenApiStep[];
  targets: OpenApiTargetStep[];
  warnings: string[];
  nextSteps: string[];
  sharedTypesRoot: string;
  sharedTypesPackage: string;
  sharedTypesProject: string;
  snapshot: string;
}

/** The Nest app: openapi.ts (repeating main.ts's global prefix), webpack's own tsconfig, the
 * webpack lines that build it, and the lint rule that keeps the api off the generated types. */
function wireNestApp(context: Context, api: { project: string; root: string }): void {
  const { tree, write, steps } = context;
  const mainPath = posix.join(api.root, 'src/main.ts');
  const webpackPath = posix.join(api.root, 'webpack.config.js');
  const mainText = tree.read(mainPath, 'utf-8') ?? '';
  const prefix = nestGlobalPrefix(mainText);
  const appModule = nestAppModuleImport(mainText);
  const openapiPath = posix.join(api.root, 'src/openapi.ts');
  const rule = apiLintRule(context.sharedTypesPackage);
  const lintStep = (): OpenApiStep => editFile(tree, posix.join(api.root, 'eslint.config.mjs'), (text) => addApiLintRule(text, (quote) => apiLintRule(context.sharedTypesPackage, quote)), rule.lines, write);
  const webpackLines = [
    ...OPENAPI_WEBPACK_LINES.entry.split('\n'),
    `${OPENAPI_WEBPACK_LINES.tsConfig}  // instead of './tsconfig.app.json'`,
    ...OPENAPI_WEBPACK_LINES.transformer.split('\n'),
  ];
  const substitutions = {
    project: api.project,
    title: api.project,
    appModule: appModule ?? "<AppModule's import, as main.ts has it>",
    globalPrefix: prefix.kind === 'prefix' ? prefix.prefix : '',
    snapshot: context.snapshot,
    ...nestWebpackTsconfig({
      apiRoot: api.root,
      sharedTypesRoot: context.sharedTypesRoot,
      appTsconfig: parseJsonc(tree.read(posix.join(api.root, 'tsconfig.app.json'), 'utf-8') ?? 'null', [], { allowTrailingComma: true }),
    }),
  };
  const files = renderTemplateFiles(posix.join(FILES, 'nest'), api.root, substitutions);
  if (appModule === null) {
    // openapi.ts must import AppModule the way main.ts does; without that the api's build would break
    const openapi = files.find((file) => file.filePath === openapiPath)?.content ?? '';
    steps.push(
      { file: openapiPath, outcome: 'not-wired', reason: `${mainPath} doesn't import AppModule as \`import { AppModule } from '…'\`, so openapi.ts wasn't written; write it with AppModule's import`, lines: openapi.trimEnd().split('\n') },
      { file: webpackPath, outcome: 'not-wired', reason: 'left until openapi.ts is there; then add these options and a tsconfig.webpack.json (see the docs)', lines: webpackLines },
      lintStep(),
    );
    context.targets.push({ project: api.project, target: 'openapi', outcome: 'not-written', reason: 'openapi.ts was not written', lines: targetLines(openApiTarget({ apiRoot: api.root, distDir: posix.join(api.root, 'dist'), snapshot: context.snapshot })) });
    return;
  }
  if (prefix.kind === 'unrecognized') {
    context.warnings.push(
      `${mainPath} sets the global prefix in a way add-openapi can't read (${prefix.line}), so ${openapiPath} was written without one. ` +
        "Repeat that setting in openapi.ts: until then the document's paths lack the prefix, the generated client calls paths without the prefix, " +
        "and the dev proxy's /api no longer matches the API's routes.",
    );
  }
  for (const file of files) steps.push(writeFile(tree, file.filePath, file.content, write));
  steps.push(editFile(tree, webpackPath, (text) => wireOpenApiWebpack(text, OPENAPI_WEBPACK_LINES), webpackLines, write));
  steps.push(lintStep());

  const webpack = tree.read(webpackPath, 'utf-8') ?? '';
  if (!NX_WEBPACK_OUTPUT.test(webpack)) {
    const wanted = openApiTarget({ apiRoot: api.root, distDir: '<the folder webpack writes to>', snapshot: context.snapshot });
    context.targets.push({
      project: api.project,
      target: 'openapi',
      outcome: 'not-written',
      reason: "the webpack config doesn't write the build to dist the way Nx's does, so the path to openapi.js isn't known",
      lines: targetLines(wanted),
    });
    return;
  }
  const wanted = openApiTarget({ apiRoot: api.root, distDir: posix.join(api.root, 'dist'), snapshot: context.snapshot });
  placeInProject(context, api.project, api.root, 'openapi', (existing) => placeTarget(existing, wanted), wanted);
}


/** The app's entry in the orval config: a new orval.config.mjs, or appended to the config there. */
function wireOrval(context: Context, app: { project: string; root: string; sourceRoot: string }): string {
  const { tree, write } = context;
  const tsconfig = ['tsconfig.app.json', 'tsconfig.json'].map((name) => posix.join(app.root, name)).find((path) => tree.exists(path)) ?? posix.join(app.root, 'tsconfig.json');
  const entry = orvalAppEntry({
    name: app.project,
    sourceRoot: app.sourceRoot,
    tsconfig,
    sharedTypesPackage: context.sharedTypesPackage,
    sharedTypesRoot: context.sharedTypesRoot,
  });
  const existing = ORVAL_CONFIG_FILES.find((name) => tree.exists(name));
  if (existing === undefined) {
    context.steps.push(writeFile(tree, 'orval.config.mjs', orvalConfigFile(entry, context.sharedTypesProject), write));
    return 'orval.config.mjs';
  }
  const lines = entry.trimEnd().split('\n');
  const result = appendOrvalEntry(tree.read(existing, 'utf-8') ?? '', app.project, entry);
  if (result.status === 'applied' && write) tree.write(existing, result.text);
  if (result.status === 'name-taken') {
    context.steps.push({ file: existing, outcome: 'not-wired', reason: `an entry named ${app.project} is there and holds something else`, lines });
  } else if (result.status === 'unrecognized') {
    const reasons = { 'no-default-object': "its default export isn't an object literal", spread: 'its entries use a spread', 'computed-key': 'its entries use computed names' };
    context.steps.push({ file: existing, outcome: 'not-wired', reason: `${reasons[result.reason]} — add this entry to the exported object`, lines });
  } else {
    context.steps.push({ file: existing, outcome: result.status });
  }
  return existing;
}

/** shared-types' entry re-exports its lib files through the package's own subpaths (the 0.7
 * template is rewritten, an edited entry is reported), and its exports map gets ./generated, the
 * file generate-api writes — add-backend leaves that entry out. */
function wireSharedTypesEntry(context: Context): void {
  const { tree, write } = context;
  const indexPath = `${context.sharedTypesRoot}/src/index.ts`;
  const pkgPath = `${context.sharedTypesRoot}/package.json`;
  let raw = tree.read(pkgPath, 'utf-8') ?? '{}';
  let exports = (JSON.parse(raw) as { exports?: unknown }).exports;
  const plan = planSharedTypesSubpathEntry(tree.read(indexPath, 'utf-8'), exports, context.sharedTypesPackage);
  let pkgChanged = false;
  if (plan.status === 'converted') {
    raw = setJsonValue(raw, ['exports'], plan.exports);
    exports = plan.exports;
    pkgChanged = true;
    if (write) tree.write(indexPath, plan.index);
    context.steps.push({ file: indexPath, outcome: 'applied' });
  } else if (plan.status === 'present') {
    context.steps.push({ file: indexPath, outcome: 'already-applied' });
  } else {
    context.steps.push({
      file: indexPath,
      outcome: 'not-wired',
      reason: `edited by hand, so it was left as it is. It should read as below${Object.keys(plan.exportsToAdd).length > 0 ? `, with these entries in ${pkgPath}'s exports` : ''}`,
      lines: [...plan.index.trimEnd().split('\n'), ...(Object.keys(plan.exportsToAdd).length > 0 ? JSON.stringify(plan.exportsToAdd, null, 2).split('\n') : [])],
    });
  }
  const generated = planGeneratedExport(exports);
  if (generated.status === 'add') {
    raw = setJsonValue(raw, ['exports', './generated'], generated.entry['./generated']);
    pkgChanged = true;
  }
  if (pkgChanged) {
    if (write) tree.write(pkgPath, raw);
    context.steps.push({ file: pkgPath, outcome: 'applied' });
  } else if (generated.status === 'present') {
    context.steps.push({ file: pkgPath, outcome: 'already-applied' });
  } else {
    context.steps.push({
      file: pkgPath,
      outcome: 'not-wired',
      reason: `its "exports" isn't a map of subpaths, so the entry ${context.sharedTypesPackage}/generated resolves through wasn't added — make "exports" a map of subpaths ("." and the rest) with this entry in it`,
      lines: JSON.stringify(generated.entry, null, 2).split('\n'),
    });
  }
}

const VITE_CONFIGS = ['vite.config.mts', 'vite.config.ts', 'vite.config.mjs', 'vite.config.js', 'vite.config.cts', 'vite.config.cjs'];

/** Why an existing app file was kept, by its name. */
const KEPT: [string, string][] = [
  ['shared/api/fetcher.ts', "orval's client calls its apiFetch and types errors with its ErrorType, so it must export both"],
  ['shared/api/index.ts', "it should re-export './fetcher' and './generated' (export * from './fetcher'; export * from './generated';)"],
  ['shared/proxy/index.ts', "it should re-export './proxy' (export * from './proxy';), which the /api route imports"],
  ['shared/proxy/proxy.ts', 'the /api route calls its proxyToApi(request); it differs from the proxy this version writes — to take the new one, move yours aside, run add-openapi again and carry your changes over'],
  ['app/query-provider.tsx', 'the generated hooks need a QueryClientProvider above them'],
];
const keptReason = (path: string): string | undefined => KEPT.find(([end]) => path === end || path.endsWith(`/${end}`))?.[1];

/** SHA-256 of app files as earlier versions wrote them (LF line endings), by name: a file still equal
 * to one is replaced on a re-run. shared/proxy/proxy.ts: 0.8.0–0.9.2, then 0.9.3–0.9.4. */
const PREVIOUS: [string, string[]][] = [
  ['shared/proxy/proxy.ts', ['11f23620a774c11c6aa2ed619fed66fa989f6d8fc4e45bdb49d6ad63d15de1ee', 'caf404596612776d8eb873f7238bfe86fc0ef992f0add23f5a091b09f9102b64']],
];
const previousHashes = (path: string): string[] => PREVIOUS.find(([end]) => path === end || path.endsWith(`/${end}`))?.[1] ?? [];

/** Renders a template folder whose files sit under `src/` into the app's source root. */
function appFiles(folder: string, sourceRoot: string, substitutions: Record<string, unknown> = {}): { filePath: string; content: string }[] {
  return renderTemplateFiles(posix.join(FILES, folder), '.', substitutions).map((file) => ({
    filePath: posix.join(sourceRoot, file.filePath.replace(/^src\//, '')),
    content: file.content,
  }));
}

function writeAppFiles(context: Context, files: { filePath: string; content: string }[]): void {
  for (const file of files) context.steps.push(writeFile(context.tree, file.filePath, file.content, context.write, keptReason(file.filePath), previousHashes(file.filePath)));
}

/** The app tsconfig.json's `paths` and `baseUrl` (each undefined when it isn't there or can't be read). */
function readTsconfigPaths(tree: Tree, root: string): { paths?: unknown; baseUrl?: unknown } {
  try {
    const parsed = JSON.parse(tree.read(posix.join(root, 'tsconfig.json'), 'utf-8') ?? '{}') as { compilerOptions?: { paths?: unknown; baseUrl?: unknown } };
    return { paths: parsed.compilerOptions?.paths, baseUrl: parsed.compilerOptions?.baseUrl };
  } catch {
    return {};
  }
}

/** The client side: React (Vite) gets the fetcher, the provider and, with the Nest input, the dev
 * proxy; Next.js gets the fetcher, shared/proxy, and the Route Handler and query provider in its router. */
function wireApp(context: Context, app: { root: string; sourceRoot: string; framework: 'react-vite' | 'next' }, input: OpenApiInputKind): void {
  const { tree, write } = context;
  if (app.framework === 'react-vite') {
    writeAppFiles(context, appFiles('react-vite', app.sourceRoot));
    const config = VITE_CONFIGS.map((name) => posix.join(app.root, name)).find((path) => tree.exists(path)) ?? posix.join(app.root, 'vite.config.mts');
    if (input === 'nest') {
      const line = viteApiProxyLine(NX_NEST_DEV_ORIGIN);
      context.steps.push(editFile(tree, config, (text) => addViteApiProxy(text, line), [`${line}  // in the server block`], write));
      context.nextSteps.push(viteProxyAssumptionLine(config));
    } else {
      context.nextSteps.push(...viteProxyReportLines(config));
    }
    context.nextSteps.push(
      `Wrap the app in QueryProvider, in ${posix.join(app.sourceRoot, 'main.tsx')}:`,
      "  import { QueryProvider } from './app/query-provider';",
      '  <QueryProvider><App /></QueryProvider>',
    );
    return;
  }
  writeAppFiles(context, appFiles('next', app.sourceRoot));
  const files = filesUnder(tree, app.root);
  const tsconfig = readTsconfigPaths(tree, app.root);
  const { importFrom } = nextProxyRoute(app.root, app.sourceRoot, files, tsconfig.paths, tsconfig.baseUrl);
  const routerDir = posix.join(nextRouterBase(app.root, files), 'app');
  for (const file of renderTemplateFiles(posix.join(FILES, 'next-app'), routerDir, { importFrom })) {
    context.steps.push(writeFile(tree, file.filePath, file.content, write, keptReason(file.filePath)));
  }
  const served = nextApiRoutes(app.root, files).served;
  if (served.length > 0) {
    context.nextSteps.push('These routes under /api are answered by Next.js itself, so their paths never reach the API:', ...served.map((route) => `  - ${route}`));
  }
  // a Nest app's routes answer with and without a trailing slash; another API's may not
  if (input !== 'nest') {
    context.nextSteps.push(`If your API's routes end in a slash, see: ${TRAILING_SLASH_DOCS}`);
  }
  context.nextSteps.push(
    `Wrap the root layout's children in QueryProvider, in ${routerDir}/layout.tsx:`,
    "  import { QueryProvider } from './query-provider';",
    '  <QueryProvider>{children}</QueryProvider>',
  );
}

function readJsonObject(tree: Tree, path: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(tree.read(path, 'utf-8') ?? 'null');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const declaredIn = (manifest: Record<string, unknown> | null): Record<string, string> =>
  Object.assign({}, ...['dependencies', 'devDependencies'].map((field) => (manifest?.[field] ?? {}) as Record<string, string>));

/** The root package.json gets what the input needs (unless the root or the app declares it);
 * one already there below the version add-openapi was checked on is reported, never changed.
 * pnpm: the build scripts those packages bring are recorded as not allowed where undecided. */
function wireDependencies(context: Context, app: { root: string }, input: OpenApiInputKind, config: Record<string, unknown> | null): Pick<AddOpenApiReport, 'dependencies' | 'buildScripts' | 'installCommand' | 'installAssumed'> {
  const { tree, write } = context;
  const known = treePackageManager(tree, config);
  const pm = known ?? 'pnpm';
  const commands = packageManagerCommands(pm, pm === 'yarn' ? detectYarnFlavor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8')) : undefined);
  const root = readJsonObject(tree, 'package.json');
  if (root === null) return { dependencies: { added: [], outdated: [], unrecognized: true }, buildScripts: null, installCommand: null };
  const declared = { ...declaredIn(root), ...declaredIn(app.root === '.' || app.root === '' ? null : readJsonObject(tree, posix.join(app.root, 'package.json'))) };
  const added = missingOpenApiDependencies(input, declared, OPENAPI_DEPENDENCIES);
  if (added.length > 0 && write) {
    tree.write('package.json', applyJsonEdits(tree.read('package.json', 'utf-8'), added.map((dependency) => [[dependency.field, dependency.name], dependency.range])));
  }
  const found = Object.fromEntries(
    OPENAPI_DEPENDENCIES.map((dependency) => {
      const installed = readJsonObject(tree, `node_modules/${dependency.name}/package.json`)?.['version'];
      return [dependency.name, typeof installed === 'string' ? installed : declared[dependency.name]];
    }),
  );
  const byName = new Map(OPENAPI_DEPENDENCIES.map((dependency) => [dependency.name, dependency]));
  const outdated = belowOpenApiMinimum(input, found, OPENAPI_DEPENDENCIES).flatMap(({ name, found: version }) => {
    const dependency = byName.get(name);
    if (dependency === undefined) return [];
    const spec = `${name}@${dependency.range}`;
    return [outdatedDependencyLine(dependency, version, dependency.field === 'devDependencies' ? commands.addDevAtRoot(spec) : commands.addAtRoot(spec))];
  });

  let buildScripts: AddOpenApiReport['buildScripts'] = null;
  const yaml = tree.read('pnpm-workspace.yaml', 'utf-8');
  if (pm === 'pnpm' && yaml !== null) {
    const pnpmMajor = pnpmMajorFromModulesManifest(tree.read('node_modules/.modules.yaml', 'utf-8') ?? '');
    const result = openApiBuildDecisions('pnpm', yaml, input, OPENAPI_DEPENDENCIES, { pnpmMajor });
    if (result.status === 'updated' && write) tree.write('pnpm-workspace.yaml', result.text);
    if (result.status === 'unrecognized') buildScripts = { recorded: [], unrecognized: result.reason };
    else if (result.status === 'updated' || result.status === 'unchanged') {
      buildScripts = { recorded: result.status === 'updated' ? result.changes.filter((change) => change.previous === 'absent' || change.previous === 'pending').map((change) => change.name) : [] };
    }
  }
  return {
    dependencies: { added, outdated, unrecognized: false },
    buildScripts,
    installCommand: added.length > 0 ? commands.install : null,
    ...(added.length > 0 && known === null ? { installAssumed: true as const } : {}),
  };
}

/** toolkit.config.json's `openapi`: the input and the apps, each once. No URL, no file path. */
function recordOpenApi(tree: Tree, project: string, input: OpenApiInputKind, write: boolean): AiHostsRecordOutcome {
  const { raw, parsed } = readToolkitConfigFile(tree);
  if (raw !== null && parsed === null) return 'unrecognized';
  const section = parsed?.['openapi'];
  const record = typeof section === 'object' && section !== null && !Array.isArray(section) ? (section as Record<string, unknown>) : null;
  const projects = Array.isArray(record?.['projects']) ? (record['projects'] as unknown[]).filter((entry): entry is string => typeof entry === 'string') : [];
  if (record?.['input'] === input && projects.includes(project)) return 'unchanged';
  if (write) {
    const next = projects.includes(project) ? projects : [...projects, project];
    tree.write(TOOLKIT_CONFIG_PATH, applyJsonEdits(raw, record === null ? [[['openapi'], { input, projects: next }]] : [[['openapi', 'input'], input], [['openapi', 'projects'], next]]));
  }
  return raw === null ? 'created' : 'updated';
}

/** Where the document comes from besides the Nest app: url — the fetch script and its target;
 * file — the normalized copy in the snapshot (the source path is used for nothing else). */
function wireDocumentSource(context: Context, input: OpenApiInputKind, fileDocument: string | null): void {
  const { tree, write } = context;
  if (input === 'url') {
    for (const file of renderTemplateFiles(posix.join(FILES, 'fetch'), '.', { snapshot: context.snapshot })) {
      context.steps.push(writeFile(tree, file.filePath, file.content, write));
    }
    const wanted = fetchOpenApiTarget(context.snapshot);
    placeInProject(context, context.sharedTypesProject, context.sharedTypesRoot, 'fetch-openapi', (existing) => placeTarget(existing, wanted), wanted);
  } else if (input === 'file' && fileDocument !== null) {
    const existing = tree.read(context.snapshot, 'utf-8');
    if (existing !== fileDocument && write) tree.write(context.snapshot, fileDocument);
    context.steps.push({ file: context.snapshot, outcome: existing === null ? 'created' : existing === fileDocument ? 'already-applied' : 'applied' });
  }
}

/** What to run next: generate, for each input; the CI check; the api's own DTOs. */
function nextStepsFor(context: Context, input: OpenApiInputKind, nestApp: { project: string } | null, runNx: string): string[] {
  const generate = `${runNx} run ${context.sharedTypesProject}:generate-api`;
  const lines =
    input === 'nest'
      ? [`Generate the types and the client: ${generate} (it builds ${nestApp?.project ?? 'the api'} and writes its document first).`]
      : input === 'url'
        ? [
            'Fetch the document, then generate, in this order:',
            '  1. set OPENAPI_URL (and OPENAPI_AUTHORIZATION if the document needs it) in your shell or CI secrets — nothing records them',
            `  2. ${runNx} run ${context.sharedTypesProject}:fetch-openapi`,
            `  3. ${generate}`,
            `  Commit ${context.snapshot}; rerun 2 and 3 when the API changes.`,
          ]
        : [`Generate the types and the client: ${generate}. To refresh it, copy the new document (JSON) over ${context.snapshot} and run it again.`];
  if (input === 'nest' && nestApp !== null) {
    lines.push(
      `${nestApp.project} keeps using its own DTOs: ${context.sharedTypesPackage}/generated is built from ${nestApp.project}'s document, after it builds.`,
    );
  }
  lines.push('In CI, check that the generated files are committed:', ...openApiCiLines(context.sharedTypesProject).map((line) => `  ${line}`));
  return lines;
}

/** shared-types' generate-api, and the app's build and typecheck waiting for it. */
function wireTargets(context: Context, input: OpenApiInputKind, nestApp: { project: string } | null, app: { project: string; root: string; sourceRoot: string; framework: 'react-vite' | 'next' }, configFile: string): void {
  const generate = generateApiTarget({
    input: input === 'nest' && nestApp !== null ? { kind: 'nest', apiProject: nestApp.project } : { kind: input === 'file' ? 'file' : 'url' },
    configFile,
    sharedTypesRoot: context.sharedTypesRoot,
    apps: [{ sourceRoot: app.sourceRoot }],
  });
  placeInProject(context, context.sharedTypesProject, context.sharedTypesRoot, 'generate-api', (existing) => placeTarget(existing, generate), generate);
  const explicit = projectTargets(context.tree, app.root)?.targets;
  for (const { name, placement } of chainAppToGenerateApi(app.framework, explicit)) {
    placeInProject(context, app.project, app.root, name, () => placement);
  }
}

const refused = (dryRun: boolean, input: OpenApiInputKind, refusal: ToolTargetRefusal | OpenApiRefusal): AddOpenApiReport => ({
  dryRun,
  refusal,
  project: null,
  framework: null,
  input,
  sharedTypesProject: null,
  steps: [],
  targets: [],
  dependencies: null,
  buildScripts: null,
  installCommand: null,
  record: null,
  warnings: [],
  nextSteps: [],
});

/**
 * add-openapi: types in shared-types' src/generated.ts and a React Query client in one React (Vite)
 * or Next.js app, generated by orval from an OpenAPI document — built from the Nest app, fetched
 * from a URL, or copied from a file — and chained into Nx so builds follow the document. Every
 * check runs before anything is written; a refusal writes nothing.
 */
export function runAddOpenApi(tree: Tree, options: AddOpenApiGeneratorSchema): AddOpenApiReport {
  const dryRun = options.dryRun ?? false;
  const input: OpenApiInputKind = options.input ?? 'nest';
  const config = readToolkitConfigFile(tree).parsed;

  const sharedTypes = readSharedTypesConfig(config);
  if (sharedTypes === false) return refused(dryRun, input, { reason: 'shared-types-disabled' });
  const sharedTypesManifest = posix.join(sharedTypes.path, 'package.json');
  if (!tree.exists(sharedTypesManifest)) return refused(dryRun, input, { reason: 'no-shared-types', root: sharedTypes.path });
  const sharedTypesPackage = readJsonObject(tree, sharedTypesManifest)?.['name'];
  if (typeof sharedTypesPackage !== 'string' || sharedTypesPackage === '') {
    return refused(dryRun, input, { reason: 'unreadable-shared-types-package', path: sharedTypesManifest });
  }
  const layout = sharedTypesLayout(tree.read('tsconfig.base.json', 'utf-8'));
  if (layout === 'tsconfig-paths') return refused(dryRun, input, { reason: 'tsconfig-paths-layout' });
  if (layout === 'unreadable') return refused(dryRun, input, { reason: 'unreadable-tsconfig' });

  const section = config?.['openapi'];
  const recordedInput = typeof section === 'object' && section !== null ? (section as Record<string, unknown>)['input'] : undefined;
  const recordedProjects = typeof section === 'object' && section !== null ? (section as Record<string, unknown>)['projects'] : undefined;
  if (typeof recordedInput === 'string' && recordedInput !== input) return refused(dryRun, input, { reason: 'input-mismatch', recorded: recordedInput, input });

  const target = resolveToolTarget(tree, options.project);
  if (target.kind === 'refused') return refused(dryRun, input, target.refusal);

  // orval's clean empties this folder on every run: files someone else put there would be lost
  const generatedFolder = posix.join(target.sourceRoot, 'shared/api/generated');
  const recorded = Array.isArray(recordedProjects) && recordedProjects.includes(target.project);
  if (!recorded && filesUnder(tree, generatedFolder).length > 0) return refused(dryRun, input, { reason: 'existing-generated-folder', folder: generatedFolder });

  // the api add-backend recorded, else the one in a folder named api
  const apiRecord = input === 'nest' ? readApiRecord(config) : ({ kind: 'none' } as const);
  if (apiRecord.kind === 'invalid') return refused(dryRun, input, { reason: 'invalid-api-record' });
  const nestApp = input === 'nest' ? findNestApp(tree, apiRecord.kind === 'root' ? apiRecord.root : null) : null;
  if (input === 'nest' && nestApp === null) {
    return refused(dryRun, input, apiRecord.kind === 'root' ? { reason: 'recorded-api-not-nest', root: apiRecord.root } : { reason: 'no-nest-app' });
  }
  let fileDocument: string | null = null;
  if (input === 'file') {
    if (options.file === undefined || options.file === '') return refused(dryRun, input, { reason: 'no-file' });
    let text: string;
    try {
      text = readFileSync(isAbsolute(options.file) ? options.file : join(tree.root, options.file), 'utf-8');
    } catch {
      return refused(dryRun, input, { reason: 'file-not-found' });
    }
    const document = readOpenApiDocument(text);
    if (document.kind === 'refused') return refused(dryRun, input, { reason: 'file-refused', refusal: document.reason });
    fileDocument = document.text;
  }
  if (target.framework === 'next') {
    // add-openapi's own route, from an earlier run, isn't in the way
    const conflicting = nextApiRoutes(target.root, filesUnder(tree, target.root)).conflicting.filter(
      (route) => !(tree.read(route, 'utf-8') ?? '').startsWith('import { proxyToApi } from '),
    );
    if (conflicting.length > 0) return refused(dryRun, input, { reason: 'existing-api-route', routes: conflicting });
  }

  // --- every check passed: from here on the run writes (unless --dryRun) ---
  const write = !dryRun;
  const context: Context = {
    tree,
    write,
    steps: [],
    warnings: [],
    targets: [],
    nextSteps: [],
    sharedTypesRoot: sharedTypes.path,
    sharedTypesPackage,
    sharedTypesProject: [...getProjects(tree)].find(([, project]) => project.root === sharedTypes.path)?.[0] ?? sharedTypesPackage,
    snapshot: `${sharedTypes.path}/${SNAPSHOT_FILE}`,
  };
  if (nestApp !== null) wireNestApp(context, nestApp);
  wireDocumentSource(context, input, fileDocument);
  wireSharedTypesEntry(context);
  wireApp(context, target, input);
  const configFile = wireOrval(context, target);
  wireTargets(context, input, nestApp, target, configFile);
  const dependencies = wireDependencies(context, target, input, config);
  const record = recordOpenApi(tree, target.project, input, write);
  context.nextSteps.unshift(...nextStepsFor(context, input, nestApp, runNxCommand(treePackageManager(tree, config))));

  return {
    ...refused(dryRun, input, { reason: 'no-file' }),
    refusal: null,
    project: target.project,
    framework: target.framework,
    sharedTypesProject: context.sharedTypesProject,
    steps: context.steps,
    targets: context.targets,
    warnings: context.warnings,
    nextSteps: context.nextSteps,
    ...dependencies,
    record,
  };
}

export async function addOpenApiGenerator(tree: Tree, options: AddOpenApiGeneratorSchema): Promise<void> {
  const report = runAddOpenApi(tree, { ...options, dryRun: resolveDryRun(options) });
  console.log(renderAddOpenApiReport(report));
  const failure = refusalFailure('add-openapi', report.refusal !== null ? 'refused' : null);
  if (failure !== null) throw failure;
}

export default addOpenApiGenerator;
