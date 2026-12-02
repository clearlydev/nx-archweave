import { posix } from 'node:path';
import { createDoctorCheck, type DoctorCheck } from '@nx-archweave/shared';
import { detectFramework } from '../frameworks/profiles.ts';
import {
  ensurePreviewImport,
  storiesCoverSource,
  STORYBOOK_TAILWIND_CSS,
  STORYBOOK_UNKNOWN_VITE_TARGET,
  STORYBOOK_VITE_CONFIG_PLUGIN_TARGET,
  STORYBOOK_VITE_PLUGIN_TARGET,
  storybookDefaultViteConfig,
  storybookEslintStatus,
  storybookMainFramework,
  storybookViteTarget,
} from '../storybook/storybook-edits.ts';
import { tailwindEntryStylesheet } from '../tailwind/loaded-stylesheets.ts';
import { ensureTailwindCss, loadsTailwindVitePlugin, TAILWIND_VITE_IMPORT } from '../tailwind/tailwind-edits.ts';
import type { DoctorProject } from './doctor-projects.ts';
import { diskFiles, recordedToolProjects } from './recorded-tools.ts';

const STORYBOOK_MAINS = ['main.ts', 'main.mts', 'main.js'];
const STORYBOOK_PREVIEWS = ['preview.ts', 'preview.tsx', 'preview.mts', 'preview.js', 'preview.jsx'];
const ESLINT_CONFIGS = ['eslint.config.mjs', 'eslint.config.js', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts'];
const SOURCE_STORIES_GLOB = "'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'";
const REACT_VITE = '@storybook/react-vite';
const NEXTJS = '@storybook/nextjs';
const LIBRARY_SOURCE_LINE = '@source "../src";';

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

/** The stories glob and the ESLint lines, for an app and a library alike. */
function commonProblems(root: string, project: DoctorProject, main: string): string[] {
  const files = diskFiles(root);
  const exists = (path: string): boolean => files.read(path) !== null;
  const name = project.name;
  const dir = prefixOf(project.root);
  const problems: string[] = [];
  if (!storiesCoverSource(files.read(main) ?? '')) {
    problems.push(`${name}: ${main}'s stories don't reach every layer under ${project.sourceRoot} — use ${SOURCE_STORIES_GLOB}`);
  }

  const eslint = ESLINT_CONFIGS.map((file) => `${dir}${file}`).find(exists);
  if (eslint !== undefined) {
    // an Nx project's config spreads the root one in, so an ignore there counts
    const rootConfig = dir === '' ? undefined : ESLINT_CONFIGS.find(exists);
    const status = storybookEslintStatus(files.read(eslint) ?? '', rootConfig === undefined ? '' : (files.read(rootConfig) ?? ''));
    if (!status.plugin) problems.push(`${name}: ${eslint} does not load eslint-plugin-storybook`);
    if (!status.ignore) problems.push(`${name}: ${eslint} does not ignore storybook-static — lint reads the built Storybook otherwise`);
  }
  return problems;
}

/** What is missing for one recorded app, as evidence lines; empty when it is all set up. */
function appProblems(root: string, project: DoctorProject, tailwindApps: string[]): string[] {
  const files = diskFiles(root);
  const exists = (path: string): boolean => files.read(path) !== null;
  const name = project.name;
  const storybookDir = `${prefixOf(project.root)}.storybook`;
  const framework = detectFramework({ exists, read: files.read, projectRoot: project.root }).id;
  if (framework !== 'react-vite' && framework !== 'next') {
    return [`${name}: not a React (Vite) or Next.js app (${framework}) — add-storybook supports those two`];
  }

  const main = STORYBOOK_MAINS.map((file) => `${storybookDir}/${file}`).find(exists);
  if (main === undefined) return [`${name}: no .storybook/main in ${project.root} — run Nx's Storybook setup (nx g @nx/storybook:configuration ${name})`];
  const problems = commonProblems(root, project, main);

  if (tailwindApps.includes(name)) {
    const stylesheet = tailwindEntryStylesheet({ root: project.root, sourceRoot: project.sourceRoot, framework }, files);
    const preview = STORYBOOK_PREVIEWS.map((file) => `${storybookDir}/${file}`).find(exists) ?? `${storybookDir}/preview.ts`;
    if (stylesheet !== null && !exists(stylesheet)) {
      problems.push(`${name}: the app's Tailwind stylesheet ${stylesheet} is missing (see tailwind-setup), so the preview can't import it`);
    } else if (stylesheet !== null) {
      const relative = posix.relative(storybookDir, stylesheet);
      const spec = relative.startsWith('.') ? relative : `./${relative}`;
      const text = files.read(preview);
      if (text === null || ensurePreviewImport(text, spec).status !== 'already-applied') {
        problems.push(`${name}: ${preview} does not import ${stylesheet} — add import '${spec}'; first`);
      }
    }
  }
  return problems;
}

/** A recorded library: a @storybook/react-vite Storybook, and — when `storybook.tailwind`
 * records it — Tailwind's Vite plugin where its Storybook takes Vite plugins from (viteFinal, the
 * viteConfigPath config, or else the library's own vite.config), its own `.storybook/tailwind.css`
 * scanning src/, and the preview importing that file. */
function libraryProblems(root: string, project: DoctorProject, tailwindLibraries: string[]): string[] {
  const files = diskFiles(root);
  const exists = (path: string): boolean => files.read(path) !== null;
  const name = project.name;
  const storybookDir = `${prefixOf(project.root)}.storybook`;
  const main = STORYBOOK_MAINS.map((file) => `${storybookDir}/${file}`).find(exists);
  if (main === undefined) {
    return [`${name}: no .storybook/main in ${project.root} — run Nx's Storybook setup (nx g @nx/storybook:configuration ${name} --uiFramework=${REACT_VITE})`];
  }
  const mainText = files.read(main) ?? '';
  const framework = storybookMainFramework(mainText);
  if (framework !== null && framework !== REACT_VITE) {
    // add-storybook lists the steps that switch a @storybook/nextjs library; other frameworks get none
    const steps = framework === NEXTJS ? `; rerun add-storybook --project=${name} for the steps that switch it` : '';
    return [`${name}: its Storybook uses ${framework} — add-storybook supports React (Vite) libraries only${steps}`];
  }
  const problems = commonProblems(root, project, main);
  if (!tailwindLibraries.includes(name)) return problems;

  const add = `add ${TAILWIND_VITE_IMPORT} and tailwindcss() in`;
  const target = storybookViteTarget(mainText);
  if (target.kind === 'viteFinal' && !loadsTailwindVitePlugin(mainText)) {
    problems.push(`${name}: ${main} does not load Tailwind — ${add} ${STORYBOOK_VITE_PLUGIN_TARGET}`);
  } else if (target.kind === 'viteConfigPath') {
    const viteConfig = posix.join(project.root, target.path);
    if (!loadsTailwindVitePlugin(files.read(viteConfig) ?? '')) {
      problems.push(`${name}: ${viteConfig} does not load Tailwind — its Storybook loads this Vite config (viteConfigPath); ${add} ${STORYBOOK_VITE_CONFIG_PLUGIN_TARGET}`);
    }
  } else if (target.kind === 'none') {
    const viteConfig = storybookDefaultViteConfig(project.root, exists);
    if (viteConfig === null) {
      problems.push(`${name}: ${main} has no viteFinal or viteConfigPath — ${add} ${STORYBOOK_UNKNOWN_VITE_TARGET}`);
    } else if (!loadsTailwindVitePlugin(files.read(viteConfig) ?? '')) {
      problems.push(`${name}: ${viteConfig} does not load Tailwind — .storybook/main names no viteConfigPath, so its Storybook loads this Vite config; ${add} ${STORYBOOK_VITE_CONFIG_PLUGIN_TARGET}`);
    }
  }
  const css = `${storybookDir}/tailwind.css`;
  const cssText = files.read(css);
  if (cssText === null) {
    problems.push(`${name}: ${css} is missing — rerun add-storybook --project=${name}`);
  } else if (ensureTailwindCss(cssText, LIBRARY_SOURCE_LINE).status !== 'already-applied') {
    problems.push(`${name}: ${css} does not load Tailwind with @source "../src" — add @import "tailwindcss"; and ${LIBRARY_SOURCE_LINE}`);
  }
  const preview = STORYBOOK_PREVIEWS.map((file) => `${storybookDir}/${file}`).find(exists) ?? `${storybookDir}/preview.ts`;
  const previewText = files.read(preview);
  if (previewText === null || ensurePreviewImport(previewText, STORYBOOK_TAILWIND_CSS).status !== 'already-applied') {
    problems.push(`${name}: ${preview} does not import ${STORYBOOK_TAILWIND_CSS} — add import '${STORYBOOK_TAILWIND_CSS}'; first`);
  }
  return problems;
}

/**
 * For each app or library toolkit.config.json records under `storybook.projects`: Nx's
 * `.storybook/main`, stories that reach the whole source root, the ESLint plugin and the
 * `storybook-static` ignore. An app add-tailwind recorded too has its preview import the app's
 * Tailwind stylesheet; a library `storybook.tailwind` records has its own Tailwind setup (see
 * libraryProblems). A recorded project that no longer exists is reported, and the others are
 * still checked.
 */
export function buildStorybookSetupCheck(root: string, projects?: DoctorProject[]): DoctorCheck {
  const recorded = recordedToolProjects(root, 'storybook');
  const base = { id: 'storybook-setup', label: 'Storybook setup' } as const;
  if (recorded.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: 'Storybook was not added by nx-archweave — nothing to check', evidence: [] });
  }
  if (projects === undefined) {
    return createDoctorCheck({
      ...base,
      status: 'warning',
      message: 'Could not read the workspace projects — the recorded Storybook apps were not checked',
      evidence: recorded.map((name) => `recorded: ${name}`),
      suggestedAction: 'Fix the project.json that Nx cannot parse, then run doctor again.',
    });
  }
  const tailwindApps = recordedToolProjects(root, 'tailwind');
  const tailwindLibraries = recordedToolProjects(root, 'storybook', 'tailwind');
  const problems = recorded.flatMap((name) => {
    const project = projects.find((candidate) => candidate.name === name);
    if (project === undefined) return [`recorded project ${name} not found`];
    return project.projectType === 'library' ? libraryProblems(root, project, tailwindLibraries) : appProblems(root, project, tailwindApps);
  });
  if (problems.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: `Storybook is set up in ${recorded.join(', ')}`, evidence: recorded });
  }
  return createDoctorCheck({
    ...base,
    status: 'warning',
    message: 'Storybook setup is incomplete in the recorded projects',
    evidence: problems,
    suggestedAction:
      "Add what each line names, or rerun add-storybook --project=<project> (--applyEslint for the ESLint lines). Remove a project that no longer exists from toolkit.config.json's storybook.projects.",
  });
}
