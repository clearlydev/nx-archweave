import { posix } from 'node:path';
import { type Tree } from '@nx/devkit';
import {
  applyStorybookEslintConfig,
  detectYarnFlavor,
  ensurePreviewImport,
  packageManagerCommands,
  pnpmMajorFromModulesManifest,
  STORYBOOK_ESLINT_IGNORE,
  STORYBOOK_ESLINT_IMPORT,
  STORYBOOK_ESLINT_PLUGIN,
  STORYBOOK_ESLINT_SPREAD,
  STORYBOOK_IGNORE_REASON,
  stylesheetImportLine,
  tailwindEntryStylesheet,
  widenStoriesGlob,
  type StylesheetFiles,
} from '@nx-archweave/template-engine';
import type { AddStorybookGeneratorSchema } from './schema.d.ts';
import { renderAddStorybookReport, type AddStorybookReport, type ExampleOutcome, type StorybookRefusal, type StorybookStep } from './render.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { applyJsonEdits } from '../shared/json-edit.ts';
import { runNxFor } from '../shared/run-nx.ts';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';
import { resolveToolTarget } from '../shared/tool-target.ts';
import { readToolkitConfig, recordedToolProjects, recordToolProject, treePackageManager } from '../shared/toolkit-config-file.ts';

type Framework = 'react-vite' | 'next';

const STORYBOOK_MAINS = ['main.ts', 'main.mts', 'main.js'];
const STORYBOOK_PREVIEWS = ['preview.ts', 'preview.tsx', 'preview.mts', 'preview.js', 'preview.jsx'];
const ESLINT_CONFIGS = ['eslint.config.mjs', 'eslint.config.js', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts'];
/** The stories glob that reaches every FSD layer under the source root. */
const SOURCE_STORIES_GLOB = "'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'";
const UI_FRAMEWORK: Record<Framework, string> = { 'react-vite': '@storybook/react-vite', next: '@storybook/nextjs' };

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

const treeFiles = (tree: Tree): StylesheetFiles => ({
  read: (path) => tree.read(path, 'utf-8'),
  children: (dir) => tree.children(dir),
  isFile: (path) => tree.isFile(path),
});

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
  const result = applyStorybookEslintConfig(tree.read(config, 'utf-8') ?? '');
  if (result.status === 'already-applied') return { file: config, outcome: 'already-applied' };
  if (result.status === 'unrecognized') return { file: config, outcome: 'not-wired', reason: result.reason, lines, note: STORYBOOK_IGNORE_REASON };
  if (!applyEslint) return { file: config, outcome: 'not-wired', reason: 'without-apply-eslint', lines, note: STORYBOOK_IGNORE_REASON };
  if (write) tree.write(config, result.text);
  return { file: config, outcome: 'applied' };
}

/** A Tailwind app's Storybook loads the stylesheet the app loads Tailwind from. */
function previewStep(tree: Tree, app: AppTarget, storybookDir: string, write: boolean): StorybookStep | null {
  if (!recordedToolProjects(readToolkitConfig(tree), 'tailwind').includes(app.project)) return null;
  const preview = STORYBOOK_PREVIEWS.map((name) => `${storybookDir}/${name}`).find((path) => tree.exists(path)) ?? `${storybookDir}/preview.ts`;
  const stylesheet = tailwindEntryStylesheet(app, treeFiles(tree));
  if (stylesheet === null) return { file: preview, outcome: 'not-wired', reason: 'no-tailwind-stylesheet', lines: [] };
  const relative = posix.relative(storybookDir, stylesheet);
  const spec = relative.startsWith('.') ? relative : `./${relative}`;
  const text = tree.read(preview, 'utf-8');
  if (text === null) return { file: preview, outcome: 'not-wired', reason: 'no-preview', lines: [stylesheetImportLine(spec)] };
  const result = ensurePreviewImport(text, spec);
  if (result.status === 'applied' && write) tree.write(preview, result.text);
  return result.status === 'unrecognized' ? { file: preview, outcome: 'not-wired', reason: result.reason, lines: [stylesheetImportLine(spec)] } : { file: preview, outcome: result.status };
}

/** `eslint-plugin-storybook` at the range `storybook` has, in the root devDependencies, unless
 * the root or the app's package.json already declares it. */
function addDependencies(tree: Tree, app: AppTarget, range: string, write: boolean): { dependencies: 'added' | 'present' | 'unrecognized'; added: string[] } {
  const raw = tree.read('package.json', 'utf-8');
  if (raw === null || readJsonObject(tree, 'package.json') === null) return { dependencies: 'unrecognized', added: [] };
  const declared = [...new Set(['package.json', `${prefixOf(app.root)}package.json`])].some((path) =>
    ['dependencies', 'devDependencies'].some((field) => (readJsonObject(tree, path)?.[field] as Record<string, unknown> | undefined)?.[STORYBOOK_ESLINT_PLUGIN] !== undefined),
  );
  if (declared) return { dependencies: 'present', added: [] };
  if (write) tree.write('package.json', applyJsonEdits(raw, [[['devDependencies', STORYBOOK_ESLINT_PLUGIN], range]]));
  return { dependencies: 'added', added: [STORYBOOK_ESLINT_PLUGIN] };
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
  framework: null,
  steps: [],
  dependencies: null,
  added: [],
  example: null,
  record: null,
  replacedSection: false,
  installCommand: null,
});

/**
 * add-storybook: finishes Nx's Storybook setup of one React (Vite) or Next.js app for FSD.
 * Nx's own setup (`@nx/storybook:configuration`) comes first; without it the report lists the
 * commands that run it. A refusal writes and records nothing.
 */
export function runAddStorybook(tree: Tree, options: AddStorybookGeneratorSchema): AddStorybookReport {
  const dryRun = options.dryRun ?? false;
  const target = resolveToolTarget(tree, options.project);
  if (target.kind === 'refused') return refusedReport(dryRun, target.refusal);
  const storybookDir = `${prefixOf(target.root)}.storybook`;
  const main = STORYBOOK_MAINS.map((name) => `${storybookDir}/${name}`).find((path) => tree.exists(path));
  if (main === undefined) return refusedReport(dryRun, setupCommands(tree, target.project, target.framework, options.project));

  const range = storybookRange(tree, target.root);
  if (range === null) return refusedReport(dryRun, { reason: 'no-storybook-dependency', project: target.project });

  const write = !dryRun;
  const app: AppTarget = { project: target.project, root: target.root, sourceRoot: target.sourceRoot, framework: target.framework };
  const steps = [storiesStep(tree, main, write), eslintStep(tree, app, options.applyEslint ?? false, write)];
  const preview = previewStep(tree, app, storybookDir, write);
  if (preview !== null) steps.push(preview);
  const { dependencies, added } = addDependencies(tree, app, range, write);
  const example = options.example ? exampleFiles(tree, app, write) : null;

  const config = readToolkitConfig(tree);
  const section = config?.['storybook'];
  const replacedSection = section !== undefined && (typeof section !== 'object' || section === null || Array.isArray(section));
  const record = recordToolProject(tree, 'storybook', app.project, write);

  const known = treePackageManager(tree, config);
  const pm = known ?? 'pnpm';
  const install = packageManagerCommands(pm, pm === 'yarn' ? detectYarnFlavor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8')) : undefined).install;
  return {
    dryRun,
    refusal: null,
    project: app.project,
    framework: app.framework,
    steps,
    dependencies,
    added,
    example,
    record,
    replacedSection: replacedSection && record !== 'unrecognized',
    installCommand: dependencies === 'added' ? install : null,
    ...(dependencies === 'added' && known === null ? { installAssumed: true as const } : {}),
  };
}

export async function addStorybookGenerator(tree: Tree, options: AddStorybookGeneratorSchema): Promise<void> {
  console.log(renderAddStorybookReport(runAddStorybook(tree, { ...options, dryRun: resolveDryRun(options) })));
}

export default addStorybookGenerator;
