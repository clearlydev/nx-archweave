import { posix } from 'node:path';
import { readNxJson, type Tree } from '@nx/devkit';
import {
  detectYarnFlavor,
  ensureTailwindCss,
  layoutStylesheet,
  packageManagerCommands,
  postcssHasTailwind,
  prependStylesheetImport,
  stylesheetImportLine,
  TAILWIND_CSS_IMPORT,
  TAILWIND_DEPENDENCIES,
  TAILWIND_VITE_IMPORT,
  TAILWIND_VITE_PLUGIN,
  tailwindSourceLine,
  wireTailwindVitePlugin,
} from '@nx-archweave/template-engine';
import type { AddTailwindGeneratorSchema } from './schema.d.ts';
import { renderAddTailwindReport, type AddTailwindReport, type TailwindRefusal, type TailwindStep } from './render.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { applyJsonEdits } from '../shared/json-edit.ts';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';
import { resolveToolTarget } from '../shared/tool-target.ts';
import { readToolkitConfig, recordToolProject, treePackageManager } from '../shared/toolkit-config-file.ts';

type Framework = 'react-vite' | 'next';
interface AppTarget {
  root: string;
  sourceRoot: string;
  framework: Framework;
}

const VITE_CONFIGS = ['vite.config.mts', 'vite.config.ts', 'vite.config.mjs', 'vite.config.js', 'vite.config.cts', 'vite.config.cjs'];
const POSTCSS_CONFIGS = ['postcss.config.mjs', 'postcss.config.js', 'postcss.config.cjs', 'postcss.config.ts', 'postcss.config.mts', 'postcss.config.json'];
const TAILWIND_V3_CONFIGS = ['tailwind.config.js', 'tailwind.config.cjs', 'tailwind.config.mjs', 'tailwind.config.ts'];
/** Where the React + Vite app layer's stylesheet goes, from the source root. */
const VITE_STYLESHEET = 'app/styles/index.css';
/** How the app module imports it. */
const VITE_STYLESHEET_SPEC = './styles/index.css';

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);
const firstExisting = (tree: Tree, candidates: string[]): string | null => candidates.find((path) => tree.exists(path)) ?? null;

/** A local side-effect stylesheet import (`import './x.scss'`), as the module wrote it. */
function localStyleImports(text: string): string[] {
  return [...text.matchAll(/^\s*import\s+['"](\.\.?\/[^'"]+\.(?:css|scss|sass))['"]/gm)].map((match) => match[1]);
}

const isSass = (path: string): boolean => /\.s[ac]ss$/.test(path);

function readJsonObject(tree: Tree, path: string): { raw: string; parsed: Record<string, unknown> } | null {
  const raw = tree.read(path, 'utf-8');
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? { raw, parsed: parsed as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** Tailwind v3 in the root or app package.json (a range whose first major is below 4), or a v3
 * config file in the app or at the workspace root. */
function tailwindV3Evidence(tree: Tree, app: AppTarget): string[] {
  const evidence: string[] = [];
  for (const path of [...new Set(['package.json', `${prefixOf(app.root)}package.json`])]) {
    const pkg = readJsonObject(tree, path)?.parsed;
    for (const field of ['dependencies', 'devDependencies']) {
      const range = (pkg?.[field] as Record<string, unknown> | undefined)?.['tailwindcss'];
      const major = typeof range === 'string' ? /(\d+)/.exec(range)?.[1] : undefined;
      if (typeof range === 'string' && major !== undefined && Number(major) < 4) evidence.push(`${path}: tailwindcss ${range}`);
    }
  }
  for (const dir of [...new Set([prefixOf(app.root), ''])]) {
    for (const name of TAILWIND_V3_CONFIGS) if (tree.exists(`${dir}${name}`)) evidence.push(`${dir}${name}`);
  }
  return evidence;
}

/** Global styles written in Sass: React + Vite — the stylesheet index.html links, a styles.scss
 * next to the app code, or one main/app module imports; Next.js — one the root layout imports.
 * Component-level *.module.scss files don't count. */
function sassEvidence(tree: Tree, app: AppTarget): string[] {
  const evidence: string[] = [];
  const src = prefixOf(app.sourceRoot);
  if (app.framework === 'react-vite') {
    const html = tree.read(`${prefixOf(app.root)}index.html`, 'utf-8');
    for (const match of html?.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.s[ac]ss)["'][^>]*>/gi) ?? []) {
      evidence.push(`${prefixOf(app.root)}index.html links ${match[1]}`);
    }
    for (const name of ['styles.scss', 'styles.sass']) if (tree.exists(`${src}${name}`)) evidence.push(`${src}${name}`);
    for (const module of ['main.tsx', 'main.jsx', 'main.ts', 'main.js', 'app/app.tsx', 'app/app.jsx']) {
      const text = tree.read(`${src}${module}`, 'utf-8');
      for (const spec of text === null ? [] : localStyleImports(text).filter((spec) => isSass(spec) && !/\.module\.s[ac]ss$/.test(spec))) {
        evidence.push(`${src}${module} imports ${spec}`);
      }
    }
  } else {
    const layout = firstExisting(tree, [`${src}app/layout.tsx`, `${src}app/layout.jsx`]);
    const text = layout === null ? null : tree.read(layout, 'utf-8');
    for (const spec of text === null ? [] : localStyleImports(text).filter(isSass)) evidence.push(`${layout} imports ${spec}`);
  }
  return evidence;
}

/**
 * The stylesheet that loads Tailwind for an app: React + Vite — the app layer's
 * `app/styles/index.css`; Next.js — the one local stylesheet the root layout imports, or null
 * when that isn't one file. add-storybook imports it in Storybook's preview.
 */
export function tailwindStylesheet(tree: Tree, app: AppTarget): string | null {
  const src = prefixOf(app.sourceRoot);
  if (app.framework === 'react-vite') return `${src}${VITE_STYLESHEET}`;
  const layout = firstExisting(tree, [`${src}app/layout.tsx`, `${src}app/layout.jsx`]);
  const text = layout === null ? null : tree.read(layout, 'utf-8');
  const found = text === null ? null : layoutStylesheet(text);
  return layout !== null && found?.status === 'found' ? posix.normalize(posix.join(posix.dirname(layout), found.spec)) : null;
}

/** `@source` for the workspace libraries, as the stylesheet at `stylesheet` sees them. */
function sourceLineFor(tree: Tree, stylesheet: string): string {
  const libsDir = readNxJson(tree)?.workspaceLayout?.libsDir ?? 'libs';
  return tailwindSourceLine(posix.relative(posix.dirname(stylesheet), libsDir));
}

function stylesheetStep(tree: Tree, path: string, sourceLine: string, write: boolean): TailwindStep {
  const existing = tree.read(path, 'utf-8');
  if (existing === null) {
    if (write) {
      const [file] = renderTemplateFiles(posix.join(generatorFilesDir('add-tailwind', import.meta.url), 'react-vite'), posix.dirname(path), {
        tailwindImport: TAILWIND_CSS_IMPORT,
        sourceLine,
      });
      tree.write(path, file.content);
    }
    return { file: path, outcome: 'created' };
  }
  const result = ensureTailwindCss(existing, sourceLine);
  if (result.status === 'applied' && write) tree.write(path, result.text);
  return result.status === 'unrecognized'
    ? { file: path, outcome: 'not-wired', reason: result.reason, lines: [TAILWIND_CSS_IMPORT, sourceLine] }
    : { file: path, outcome: result.status };
}

function wireReactVite(tree: Tree, app: AppTarget, write: boolean): TailwindStep[] {
  const steps: TailwindStep[] = [];
  const appDir = prefixOf(app.root);
  const viteLines = [TAILWIND_VITE_IMPORT, `${TAILWIND_VITE_PLUGIN}  // in the plugins array, right after react()`];
  const configs = VITE_CONFIGS.map((name) => `${appDir}${name}`).filter((path) => tree.exists(path));
  if (configs.length !== 1) {
    steps.push({ file: configs[0] ?? `${appDir}vite.config.mts`, outcome: 'not-wired', reason: configs.length === 0 ? 'no-vite-config' : 'several-vite-configs', lines: viteLines });
  } else {
    const result = wireTailwindVitePlugin(tree.read(configs[0], 'utf-8') ?? '');
    if (result.status === 'applied' && write) tree.write(configs[0], result.text);
    steps.push(result.status === 'unrecognized' ? { file: configs[0], outcome: 'not-wired', reason: result.reason, lines: viteLines } : { file: configs[0], outcome: result.status });
  }

  const stylesheet = `${prefixOf(app.sourceRoot)}${VITE_STYLESHEET}`;
  steps.push(stylesheetStep(tree, stylesheet, sourceLineFor(tree, stylesheet), write));

  const importLine = stylesheetImportLine(VITE_STYLESHEET_SPEC);
  const module = firstExisting(tree, [`${prefixOf(app.sourceRoot)}app/app.tsx`, `${prefixOf(app.sourceRoot)}app/app.jsx`]);
  if (module === null) {
    steps.push({ file: `${prefixOf(app.sourceRoot)}app/app.tsx`, outcome: 'not-wired', reason: 'no-app-module', lines: [importLine] });
  } else {
    const result = prependStylesheetImport(tree.read(module, 'utf-8') ?? '', VITE_STYLESHEET_SPEC);
    if (result.status === 'applied' && write) tree.write(module, result.text);
    steps.push(result.status === 'unrecognized' ? { file: module, outcome: 'not-wired', reason: result.reason, lines: [importLine] } : { file: module, outcome: result.status });
  }
  return steps;
}

function wireNext(tree: Tree, app: AppTarget, write: boolean): TailwindStep[] {
  const steps: TailwindStep[] = [];
  const appDir = prefixOf(app.root);
  const postcss = firstExisting(tree, POSTCSS_CONFIGS.map((name) => `${appDir}${name}`));
  if (postcss === null) {
    const path = `${appDir}postcss.config.mjs`;
    if (write) {
      const [file] = renderTemplateFiles(posix.join(generatorFilesDir('add-tailwind', import.meta.url), 'next'), appDir === '' ? '.' : app.root, {});
      tree.write(path, file.content);
    }
    steps.push({ file: path, outcome: 'created' });
  } else if (postcssHasTailwind(tree.read(postcss, 'utf-8') ?? '')) {
    steps.push({ file: postcss, outcome: 'already-applied' });
  } else {
    steps.push({ file: postcss, outcome: 'not-wired', reason: 'postcss-config-without-tailwind', lines: ["'@tailwindcss/postcss': {},  // in the plugins object"] });
  }

  const src = prefixOf(app.sourceRoot);
  const layout = firstExisting(tree, [`${src}app/layout.tsx`, `${src}app/layout.jsx`]);
  const assumed = `${src}app/global.css`;
  const cssLines = (stylesheet: string) => [TAILWIND_CSS_IMPORT, sourceLineFor(tree, stylesheet), '(in the stylesheet the root layout imports)'];
  if (layout === null) {
    steps.push({ file: `${src}app/layout.tsx`, outcome: 'not-wired', reason: 'no-root-layout', lines: cssLines(assumed) });
    return steps;
  }
  const found = layoutStylesheet(tree.read(layout, 'utf-8') ?? '');
  if (found.status === 'unrecognized') {
    steps.push({ file: layout, outcome: 'not-wired', reason: found.reason, lines: cssLines(assumed) });
    return steps;
  }
  const stylesheet = posix.normalize(posix.join(posix.dirname(layout), found.spec));
  if (!tree.exists(stylesheet)) {
    steps.push({ file: stylesheet, outcome: 'not-wired', reason: 'stylesheet-missing', lines: cssLines(stylesheet) });
    return steps;
  }
  steps.push(stylesheetStep(tree, stylesheet, sourceLineFor(tree, stylesheet), write));
  return steps;
}

function addDependencies(tree: Tree, framework: Framework, write: boolean): { dependencies: 'added' | 'present' | 'unrecognized'; added: string[] } {
  const pkg = readJsonObject(tree, 'package.json');
  if (pkg === null) return { dependencies: 'unrecognized', added: [] };
  const declared = { ...(pkg.parsed['dependencies'] as Record<string, unknown> | undefined), ...(pkg.parsed['devDependencies'] as Record<string, unknown> | undefined) };
  const missing = Object.entries({ ...TAILWIND_DEPENDENCIES.common, ...TAILWIND_DEPENDENCIES[framework] }).filter(([name]) => declared[name] === undefined);
  if (missing.length === 0) return { dependencies: 'present', added: [] };
  if (write) tree.write('package.json', applyJsonEdits(pkg.raw, missing.map(([name, range]) => [['devDependencies', name], range])));
  return { dependencies: 'added', added: missing.map(([name]) => name) };
}

const refusedReport = (dryRun: boolean, refusal: AddTailwindReport['refusal']): AddTailwindReport => ({
  dryRun,
  refusal,
  project: null,
  framework: null,
  steps: [],
  dependencies: null,
  added: [],
  record: null,
  replacedSection: false,
  installCommand: null,
});

/**
 * add-tailwind: Tailwind CSS v4 for one React (Vite) or Next.js app. Every file gets only the
 * line it needs; a shape this generator doesn't recognise is left alone and its lines are
 * reported. The app is recorded even when some lines are left to the user, so doctor can
 * report what is still missing. A refusal writes and records nothing.
 */
export function runAddTailwind(tree: Tree, options: AddTailwindGeneratorSchema): AddTailwindReport {
  const dryRun = options.dryRun ?? false;
  const write = !dryRun;
  const target = resolveToolTarget(tree, options.project);
  if (target.kind === 'refused') return refusedReport(dryRun, target.refusal);
  const app: AppTarget = { root: target.root, sourceRoot: target.sourceRoot, framework: target.framework };

  const v3 = tailwindV3Evidence(tree, app);
  if (v3.length > 0) return refusedReport(dryRun, { reason: 'tailwind-v3', evidence: v3 } satisfies TailwindRefusal);
  const sass = sassEvidence(tree, app);
  if (sass.length > 0) return refusedReport(dryRun, { reason: 'sass', evidence: sass } satisfies TailwindRefusal);

  const steps = app.framework === 'react-vite' ? wireReactVite(tree, app, write) : wireNext(tree, app, write);
  const { dependencies, added } = addDependencies(tree, app.framework, write);

  const config = readToolkitConfig(tree);
  const section = config?.['tailwind'];
  const replacedSection = section !== undefined && (typeof section !== 'object' || section === null || Array.isArray(section));
  const record = recordToolProject(tree, 'tailwind', target.project, write);

  const known = treePackageManager(tree, config);
  const pm = known ?? 'pnpm';
  const install = packageManagerCommands(pm, pm === 'yarn' ? detectYarnFlavor((p) => tree.exists(p), (p) => tree.read(p, 'utf-8')) : undefined).install;
  return {
    dryRun,
    refusal: null,
    project: target.project,
    framework: app.framework,
    steps,
    dependencies,
    added,
    record,
    replacedSection: replacedSection && record !== 'unrecognized',
    installCommand: dependencies === 'added' ? install : null,
    ...(dependencies === 'added' && known === null ? { installAssumed: true as const } : {}),
  };
}

export async function addTailwindGenerator(tree: Tree, options: AddTailwindGeneratorSchema): Promise<void> {
  console.log(renderAddTailwindReport(runAddTailwind(tree, { ...options, dryRun: resolveDryRun(options) })));
}

export default addTailwindGenerator;
