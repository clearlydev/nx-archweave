import { posix } from 'node:path';
import { type Tree } from '@nx/devkit';
import {
  applyStorybookEslintConfig,
  detectYarnFlavor,
  ensurePreviewImport,
  ensureTailwindCss,
  packageManagerCommands,
  pnpmMajorFromModulesManifest,
  STORYBOOK_ESLINT_IGNORE,
  STORYBOOK_ESLINT_IMPORT,
  STORYBOOK_ESLINT_PLUGIN,
  STORYBOOK_ESLINT_SPREAD,
  STORYBOOK_IGNORE_REASON,
  STORYBOOK_PLUGIN_REACT,
  STORYBOOK_PLUGIN_REACT_RANGE,
  STORYBOOK_TAILWIND_CSS,
  STORYBOOK_UNKNOWN_VITE_TARGET,
  STORYBOOK_VITE_CONFIG_PLUGIN_TARGET,
  STORYBOOK_VITE_PLUGIN_TARGET,
  storybookDefaultViteConfig,
  storybookMainFramework,
  storybookViteTarget,
  stylesheetImportLine,
  TAILWIND_CSS_IMPORT,
  TAILWIND_DEPENDENCIES,
  TAILWIND_VITE_IMPORT,
  TAILWIND_VITE_PLUGIN,
  tailwindSourceLine,
  widenStoriesGlob,
  wireTailwindVitePlugin,
} from '@nx-archweave/template-engine';
import type { AddStorybookGeneratorSchema } from './schema.d.ts';
import { renderAddStorybookReport, type AddStorybookReport, type ExampleOutcome, type StorybookRefusal, type StorybookStep } from './render.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { refusalFailure } from '../shared/refusal-exit.ts';
import { applyJsonEdits } from '../shared/json-edit.ts';
import { runNxFor } from '../shared/run-nx.ts';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';
import { storybookPreviewStep } from '../shared/storybook-preview.ts';
import { resolveToolTarget, type LibraryCheck, type ToolTargetRefusal } from '../shared/tool-target.ts';
import { readToolkitConfig, recordedToolProjects, recordToolProject, treePackageManager } from '../shared/toolkit-config-file.ts';

type Framework = 'react-vite' | 'next';

const STORYBOOK_MAINS = ['main.ts', 'main.mts', 'main.js'];
const STORYBOOK_PREVIEWS = ['preview.ts', 'preview.tsx', 'preview.mts', 'preview.js', 'preview.jsx'];
const ESLINT_CONFIGS = ['eslint.config.mjs', 'eslint.config.js', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts'];
/** The stories glob that reaches every FSD layer under the source root. */
const SOURCE_STORIES_GLOB = "'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'";
const UI_FRAMEWORK: Record<Framework, string> = { 'react-vite': '@storybook/react-vite', next: '@storybook/nextjs' };

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);
const storybookDirOf = (root: string): string => `${prefixOf(root)}.storybook`;
const mainOf = (tree: Tree, root: string): string | undefined => STORYBOOK_MAINS.map((name) => `${storybookDirOf(root)}/${name}`).find((path) => tree.exists(path));

/** A library named with --project is taken when its Storybook is @storybook/react-vite, or not
 * set up yet (the report then lists Nx's setup with that framework). */
function libraryCheck(tree: Tree, root: string): LibraryCheck {
  const main = mainOf(tree, root);
  const framework = main === undefined ? null : storybookMainFramework(tree.read(main, 'utf-8') ?? '');
  if (framework === null) return 'unknown';
  return framework === UI_FRAMEWORK['react-vite'] ? 'react-vite' : { unsupported: framework };
}

/** Rerunning Nx's setup over an existing .storybook/ changes nothing, so switching a
 * @storybook/nextjs library to @storybook/react-vite starts by removing its setup; the report
 * lists the whole order. Other frameworks get the refusal alone: no switch was measured there. */
function switchLibraryCommands(tree: Tree, refusal: Extract<ToolTargetRefusal, { reason: 'unsupported-library' }>): StorybookRefusal {
  const nx = runNxFor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8'));
  return {
    reason: 'library-framework',
    project: refusal.project,
    root: refusal.root,
    framework: refusal.framework,
    commands: [`${nx} g @nx/storybook:configuration ${refusal.project} --uiFramework=${UI_FRAMEWORK['react-vite']}`, `${nx} g @clearlydev/nx-archweave:add-storybook --project=${refusal.project}`],
  };
}

function readJsonObject(tree: Tree, path: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(tree.read(path, 'utf-8') ?? 'null');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The `storybook` range the root or the app's package.json declares, if any. */
export function storybookRange(tree: Tree, appRoot: string): string | null {
  for (const path of [...new Set(['package.json', `${prefixOf(appRoot)}package.json`])]) {
    const pkg = readJsonObject(tree, path);
    for (const field of ['devDependencies', 'dependencies']) {
      const range = (pkg?.[field] as Record<string, unknown> | undefined)?.['storybook'];
      if (typeof range === 'string') return range;
    }
  }
  return null;
}

/** pnpm's major version: package.json's `packageManager`, else the one that wrote node_modules. */
function pnpmMajor(tree: Tree): number | undefined {
  const declared = /^pnpm@(\d+)\./.exec(String(readJsonObject(tree, 'package.json')?.['packageManager'] ?? ''))?.[1];
  if (declared !== undefined) return Number(declared);
  const modules = tree.read('node_modules/.modules.yaml', 'utf-8');
  return modules === null ? undefined : pnpmMajorFromModulesManifest(modules);
}

/** The steps that run Nx's own Storybook setup for the app, and add-storybook after it. pnpm 11
 * stops the Next.js install on core-js-pure's skipped build (its postinstall only prints a
 * banner), so the two commands that settle it come along there — also when pnpm's version is
 * unknown, where showing them is the safe side. */
function setupCommands(tree: Tree, project: string, framework: Framework, passedProject: string | undefined): StorybookRefusal {
  const nx = runNxFor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8'));
  const major = pnpmMajor(tree);
  const pnpm = treePackageManager(tree, readToolkitConfig(tree)) === 'pnpm';
  return {
    reason: 'no-storybook-config',
    project,
    commands: [
      `${nx} add @nx/storybook`,
      `${nx} g @nx/storybook:configuration ${project} --uiFramework=${UI_FRAMEWORK[framework]}`,
      `${nx} g @clearlydev/nx-archweave:add-storybook${passedProject === undefined ? '' : ` --project=${passedProject}`}`,
    ],
    coreJsPure: pnpm && framework === 'next' && (major === undefined || major >= 11) ? ["pnpm approve-builds '!core-js-pure'", 'pnpm install'] : null,
  };
}

interface AppTarget {
  project: string;
  root: string;
  sourceRoot: string;
  framework: Framework;
}

/** `.storybook/main`'s stories reach the whole source root (Nx's React + Vite glob covers only
 * the app layer). */
function storiesStep(tree: Tree, main: string, write: boolean): StorybookStep {
  const result = widenStoriesGlob(tree.read(main, 'utf-8') ?? '');
  if (result.status === 'applied' && write) tree.write(main, result.text);
  return result.status === 'unrecognized'
    ? { file: main, outcome: 'not-wired', reason: result.reason, lines: [SOURCE_STORIES_GLOB], target: 'the stories array' }
    : { file: main, outcome: result.status };
}

/** The app's ESLint config learns Storybook: written only with --applyEslint, else the three
 * lines are shown to paste. */
function eslintStep(tree: Tree, app: AppTarget, applyEslint: boolean, write: boolean): StorybookStep {
  const lines = [STORYBOOK_ESLINT_IMPORT, STORYBOOK_ESLINT_IGNORE, STORYBOOK_ESLINT_SPREAD];
  const config = ESLINT_CONFIGS.map((name) => `${prefixOf(app.root)}${name}`).find((path) => tree.exists(path));
  if (config === undefined) return { file: `${prefixOf(app.root)}eslint.config.mjs`, outcome: 'not-wired', reason: 'no-eslint-config', lines, note: STORYBOOK_IGNORE_REASON };
  // an Nx app's config spreads the root one in, so an ignore there counts
  const rootConfig = prefixOf(app.root) === '' ? undefined : ESLINT_CONFIGS.find((name) => tree.exists(name));
  const result = applyStorybookEslintConfig(tree.read(config, 'utf-8') ?? '', rootConfig === undefined ? '' : (tree.read(rootConfig, 'utf-8') ?? ''));
  if (result.status === 'already-applied') return { file: config, outcome: 'already-applied' };
  if (result.status === 'unrecognized') return { file: config, outcome: 'not-wired', reason: result.reason, lines, note: STORYBOOK_IGNORE_REASON };
  if (!applyEslint) return { file: config, outcome: 'not-wired', reason: 'without-apply-eslint', lines, note: STORYBOOK_IGNORE_REASON };
  if (write) tree.write(config, result.text);
  return { file: config, outcome: 'applied' };
}

/** A Tailwind app's Storybook loads the stylesheet the app loads Tailwind from. */
function previewStep(tree: Tree, app: AppTarget, write: boolean): StorybookStep | null {
  if (!recordedToolProjects(readToolkitConfig(tree), 'tailwind').includes(app.project)) return null;
  return storybookPreviewStep(tree, app, write, { stylesheetMustExist: true });
}

/** What the run adds to the root devDependencies, unless the root or the project's package.json
 * already declares it: `eslint-plugin-storybook` at the range `storybook` has, and for a library
 * the Tailwind packages and @vitejs/plugin-react when it needs them. */
function addDependencies(tree: Tree, root: string, wanted: Array<[string, string]>, write: boolean): { dependencies: 'added' | 'present' | 'unrecognized'; added: string[] } {
  const raw = tree.read('package.json', 'utf-8');
  const missing = wanted.filter(([name]) => !declares(tree, root, name));
  if (raw === null || readJsonObject(tree, 'package.json') === null) return { dependencies: 'unrecognized', added: missing.map(([name]) => name) };
  if (missing.length === 0) return { dependencies: 'present', added: [] };
  if (write) tree.write('package.json', applyJsonEdits(raw, missing.map(([name, range]) => [['devDependencies', name], range])));
  return { dependencies: 'added', added: missing.map(([name]) => name) };
}

function declares(tree: Tree, root: string, name: string): boolean {
  return [...new Set(['package.json', `${prefixOf(root)}package.json`])].some((path) =>
    ['dependencies', 'devDependencies'].some((field) => (readJsonObject(tree, path)?.[field] as Record<string, unknown> | undefined)?.[name] !== undefined),
  );
}

const PLUGIN_REACT_IMPORT = /^\s*import\s[^;]*?\bfrom\s*['"]@vitejs\/plugin-react['"]/m;

/** Tailwind's Vite plugin where the library's Storybook takes its Vite plugins from: `viteFinal`
 * in its main (Nx's setup without a bundler), the Vite config `viteConfigPath` names (Nx's setup
 * for a library built with Vite), or else the library's one vite.config, which Storybook loads by
 * default. A main with none of these is left to the user. */
function libraryVitePluginStep(tree: Tree, root: string, main: string, write: boolean): StorybookStep {
  const mainText = tree.read(main, 'utf-8') ?? '';
  const target = storybookViteTarget(mainText);
  // the Vite config to edit; null for viteFinal, which is in main
  const viteConfig = target.kind === 'viteConfigPath' ? posix.join(root, target.path) : target.kind === 'none' ? storybookDefaultViteConfig(root, (path) => tree.exists(path)) : null;
  if (target.kind === 'none' && viteConfig === null) {
    return { file: main, outcome: 'not-wired', what: 'tailwind-plugin', reason: 'no-vite-target', lines: [TAILWIND_VITE_IMPORT, `${TAILWIND_VITE_PLUGIN}  // in ${STORYBOOK_UNKNOWN_VITE_TARGET}`] };
  }
  const file = viteConfig ?? main;
  const what = target.kind === 'viteFinal' ? 'tailwind-plugin' : target.kind === 'viteConfigPath' ? 'tailwind-plugin-vite-config' : 'tailwind-plugin-default-vite-config';
  const lines = [TAILWIND_VITE_IMPORT, `${TAILWIND_VITE_PLUGIN}  // in ${target.kind === 'viteFinal' ? STORYBOOK_VITE_PLUGIN_TARGET : STORYBOOK_VITE_CONFIG_PLUGIN_TARGET}`];
  const text = target.kind === 'viteFinal' ? mainText : tree.read(file, 'utf-8');
  if (text === null) return { file, outcome: 'not-wired', what, reason: 'no-vite-config', lines };
  const result = wireTailwindVitePlugin(text);
  if (result.status === 'applied' && write) tree.write(file, result.text);
  return result.status === 'unrecognized' ? { file, outcome: 'not-wired', what, reason: result.reason, lines } : { file, outcome: result.status, what };
}

/** A library's Storybook loads Tailwind: the Vite plugin (see libraryVitePluginStep), its own
 * `.storybook/tailwind.css` scanning the library's src/, and the preview importing it first.
 * Each part is added when missing, so a rerun completes what a hand edit removed. */
function libraryTailwindSteps(tree: Tree, root: string, main: string, write: boolean): StorybookStep[] {
  const storybookDir = storybookDirOf(root);
  const steps: StorybookStep[] = [libraryVitePluginStep(tree, root, main, write)];

  const css = `${storybookDir}/tailwind.css`;
  const cssText = tree.read(css, 'utf-8');
  if (cssText === null) {
    const files = renderTemplateFiles(posix.join(generatorFilesDir('add-storybook', import.meta.url), 'library'), storybookDir, {});
    if (write) for (const file of files) tree.write(file.filePath, file.content);
    steps.push({ file: css, outcome: 'created' });
  } else {
    const sourceLine = tailwindSourceLine('../src');
    const result = ensureTailwindCss(cssText, sourceLine);
    if (result.status === 'applied' && write) tree.write(css, result.text);
    steps.push(result.status === 'unrecognized' ? { file: css, outcome: 'not-wired', reason: result.reason, lines: [TAILWIND_CSS_IMPORT, sourceLine] } : { file: css, outcome: result.status });
  }

  const preview = STORYBOOK_PREVIEWS.map((name) => `${storybookDir}/${name}`).find((path) => tree.exists(path));
  if (preview === undefined) {
    steps.push({ file: `${storybookDir}/preview.ts`, outcome: 'not-wired', reason: 'no-preview', lines: [stylesheetImportLine(STORYBOOK_TAILWIND_CSS)] });
  } else {
    const result = ensurePreviewImport(tree.read(preview, 'utf-8') ?? '', STORYBOOK_TAILWIND_CSS);
    if (result.status === 'applied' && write) tree.write(preview, result.text);
    steps.push(result.status === 'unrecognized' ? { file: preview, outcome: 'not-wired', reason: result.reason, lines: [stylesheetImportLine(STORYBOOK_TAILWIND_CSS)] } : { file: preview, outcome: result.status });
  }
  return steps;
}

/** `--example`: a Button, its story and shared/ui's public API — all three, or none when any
 * of them is already there. */
function exampleFiles(tree: Tree, app: AppTarget, write: boolean): ExampleOutcome {
  const target = `${prefixOf(app.sourceRoot)}shared/ui`;
  const files = renderTemplateFiles(posix.join(generatorFilesDir('add-storybook', import.meta.url), 'example'), target, { storybookFramework: UI_FRAMEWORK[app.framework] });
  const existing = files.map((file) => file.filePath).filter((path) => tree.exists(path));
  if (existing.length > 0) return { outcome: 'skipped', existing };
  if (write) for (const file of files) tree.write(file.filePath, file.content);
  return { outcome: 'created', files: files.map((file) => file.filePath) };
}

const refusedReport = (dryRun: boolean, refusal: AddStorybookReport['refusal']): AddStorybookReport => ({
  dryRun,
  refusal,
  project: null,
  projectType: null,
  framework: null,
  steps: [],
  dependencies: null,
  added: [],
  example: null,
  record: null,
  tailwindRecord: null,
  replacedSection: false,
  installCommand: null,
});

/**
 * add-storybook: finishes Nx's Storybook setup of one React (Vite) or Next.js app, or of a
 * React (Vite) library named with --project, for FSD. Nx's own setup
 * (`@nx/storybook:configuration`) comes first; without it the report lists the commands that run
 * it. A refusal writes and records nothing.
 */
export function runAddStorybook(tree: Tree, options: AddStorybookGeneratorSchema): AddStorybookReport {
  const dryRun = options.dryRun ?? false;
  const target = resolveToolTarget(tree, options.project, { libraries: libraryCheck });
  if (target.kind === 'refused') {
    const { refusal } = target;
    return refusedReport(dryRun, refusal.reason === 'unsupported-library' && refusal.framework === UI_FRAMEWORK.next ? switchLibraryCommands(tree, refusal) : refusal);
  }
  const main = mainOf(tree, target.root);
  if (main === undefined) return refusedReport(dryRun, setupCommands(tree, target.project, target.framework, options.project));

  const range = storybookRange(tree, target.root);
  if (range === null) {
    const nx = runNxFor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8'));
    return refusedReport(dryRun, { reason: 'no-storybook-dependency', project: target.project, command: `${nx} add @nx/storybook` });
  }

  const write = !dryRun;
  const library = target.projectType === 'library';
  const app: AppTarget = { project: target.project, root: target.root, sourceRoot: target.sourceRoot, framework: target.framework };
  const mainImportsPluginReact = PLUGIN_REACT_IMPORT.test(tree.read(main, 'utf-8') ?? '');
  const steps = [storiesStep(tree, main, write), eslintStep(tree, app, options.applyEslint ?? false, write)];
  const wanted: Array<[string, string]> = [[STORYBOOK_ESLINT_PLUGIN, range]];
  // a recorded library keeps its Tailwind on a run without --tailwind, and gets back what's missing
  const tailwind = library && (options.tailwind === true || recordedToolProjects(readToolkitConfig(tree), 'storybook', 'tailwind').includes(app.project));
  if (tailwind) {
    steps.push(...libraryTailwindSteps(tree, app.root, main, write));
    wanted.push(...Object.entries({ ...TAILWIND_DEPENDENCIES.common, ...TAILWIND_DEPENDENCIES['react-vite'] }));
  }
  if (!library) {
    const preview = previewStep(tree, app, write);
    if (preview !== null) steps.push(preview);
  }
  // Nx's library setup in a Next.js workspace imports the plugin without adding it
  if (library && mainImportsPluginReact) wanted.push([STORYBOOK_PLUGIN_REACT, STORYBOOK_PLUGIN_REACT_RANGE]);
  const { dependencies, added } = addDependencies(tree, app.root, wanted, write);
  const example: ExampleOutcome | null = !options.example ? null : library ? { outcome: 'not-for-libraries' } : exampleFiles(tree, app, write);

  const config = readToolkitConfig(tree);
  const section = config?.['storybook'];
  const replacedSection = section !== undefined && (typeof section !== 'object' || section === null || Array.isArray(section));
  const record = recordToolProject(tree, 'storybook', app.project, write);
  const tailwindOutcome = tailwind ? recordToolProject(tree, 'storybook', app.project, write, 'tailwind') : null;
  // a dry run didn't create the file the first record would have: the second one updates it
  const tailwindRecord = tailwindOutcome === 'created' && record === 'created' ? 'updated' : tailwindOutcome;

  const known = treePackageManager(tree, config);
  const pm = known ?? 'pnpm';
  const install = packageManagerCommands(pm, pm === 'yarn' ? detectYarnFlavor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8')) : undefined).install;
  return {
    dryRun,
    refusal: null,
    project: app.project,
    projectType: target.projectType,
    framework: app.framework,
    steps,
    dependencies,
    added,
    pluginReact: dependencies !== 'present' && added.includes(STORYBOOK_PLUGIN_REACT),
    example,
    record,
    tailwindRecord,
    replacedSection: replacedSection && record !== 'unrecognized',
    installCommand: dependencies === 'added' ? install : null,
    ...(dependencies === 'added' && known === null ? { installAssumed: true as const } : {}),
    ...(!library && options.tailwind === true ? { tailwindIgnored: true as const } : {}),
  };
}

export async function addStorybookGenerator(tree: Tree, options: AddStorybookGeneratorSchema): Promise<void> {
  const report = runAddStorybook(tree, { ...options, dryRun: resolveDryRun(options) });
  console.log(renderAddStorybookReport(report));
  const failure = refusalFailure('add-storybook', report.refusal !== null ? 'refused' : null);
  if (failure !== null) throw failure;
}

export default addStorybookGenerator;
