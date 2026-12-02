import { type Tree } from '@nx/devkit';
import { pnpmMajorFromModulesManifest } from '@nx-archweave/template-engine';
import type { AddStorybookGeneratorSchema } from './schema.d.ts';
import { renderAddStorybookReport, type AddStorybookReport, type StorybookRefusal } from './render.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { runNxFor } from '../shared/run-nx.ts';
import { resolveToolTarget } from '../shared/tool-target.ts';
import { readToolkitConfig, treePackageManager } from '../shared/toolkit-config-file.ts';

type Framework = 'react-vite' | 'next';

const STORYBOOK_MAINS = ['main.ts', 'main.mts', 'main.js'];
const UI_FRAMEWORK: Record<Framework, string> = { 'react-vite': '@storybook/react-vite', next: '@storybook/nextjs' };

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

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
      `${nx} g @nx/storybook:configuration ${project} --uiFramework=${UI_FRAMEWORK[framework]} --interactionTests=false`,
      `${nx} g @clearlydev/nx-archweave:add-storybook${passedProject === undefined ? '' : ` --project=${passedProject}`}`,
    ],
    coreJsPure: pnpm && framework === 'next' && (major === undefined || major >= 11) ? ["pnpm approve-builds '!core-js-pure'", 'pnpm install'] : null,
  };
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
  if (storybookRange(tree, target.root) === null) return refusedReport(dryRun, { reason: 'no-storybook-dependency', project: target.project });

  return {
    dryRun,
    refusal: null,
    project: target.project,
    framework: target.framework,
    steps: [],
    dependencies: null,
    added: [],
    example: null,
    record: null,
    installCommand: null,
  };
}

export async function addStorybookGenerator(tree: Tree, options: AddStorybookGeneratorSchema): Promise<void> {
  console.log(renderAddStorybookReport(runAddStorybook(tree, { ...options, dryRun: resolveDryRun(options) })));
}

export default addStorybookGenerator;
