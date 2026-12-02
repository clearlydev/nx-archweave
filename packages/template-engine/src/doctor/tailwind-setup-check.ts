import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { createDoctorCheck, type DoctorCheck } from '@nx-archweave/shared';
import { tailwindSourceLine } from '@nx-archweave/templates';
import { detectFramework } from '../frameworks/profiles.ts';
import { hasTailwindImport, layoutStylesheet, postcssHasTailwind, tailwindSourcePaths } from '../tailwind/tailwind-edits.ts';
import type { DoctorProject } from './doctor-projects.ts';

const VITE_CONFIGS = ['vite.config.mts', 'vite.config.ts', 'vite.config.mjs', 'vite.config.js', 'vite.config.cts', 'vite.config.cjs'];
const POSTCSS_CONFIGS = ['postcss.config.mjs', 'postcss.config.js', 'postcss.config.cjs', 'postcss.config.ts', 'postcss.config.mts', 'postcss.config.json'];
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
/** Enough files to find the import, few enough to stay quick on a large app. */
const SCAN_LIMIT = 2000;

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);
const within = (path: string, dir: string): boolean => dir === '' || dir === '.' || path === dir || path.startsWith(`${dir}/`);

function recordedTailwindProjects(root: string): string[] {
  try {
    const config: unknown = JSON.parse(readFileSync(join(root, 'toolkit.config.json'), 'utf-8'));
    const section = typeof config === 'object' && config !== null ? (config as Record<string, unknown>)['tailwind'] : undefined;
    const projects = typeof section === 'object' && section !== null ? (section as Record<string, unknown>)['projects'] : undefined;
    return Array.isArray(projects) ? projects.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

/** Source files under `dir`, workspace-relative, skipping node_modules and dot folders. */
function sourceFiles(root: string, dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(join(root, dir));
  } catch {
    return out;
  }
  for (const name of entries) {
    if (out.length >= SCAN_LIMIT) break;
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = dir === '' || dir === '.' ? name : `${dir}/${name}`;
    try {
      if (statSync(join(root, path)).isDirectory()) sourceFiles(root, path, out);
      else if (SOURCE_FILE.test(name)) out.push(path);
    } catch {
      // a broken link: nothing to read
    }
  }
  return out;
}

/** The local stylesheets a React + Vite app loads: the ones its source modules import and the
 * ones its index.html links (`/src/x.css` is from the app root, Vite's root in an Nx app). */
function viteStylesheets(root: string, project: DoctorProject, read: (path: string) => string | null): string[] {
  const appDir = prefixOf(project.root);
  const sheets = new Set<string>();
  for (const file of sourceFiles(root, project.sourceRoot)) {
    for (const match of (read(file) ?? '').matchAll(/^\s*import\s+['"](\.\.?\/[^'"]+\.css)['"]/gm)) {
      sheets.add(posix.normalize(posix.join(posix.dirname(file), match[1])));
    }
  }
  for (const match of (read(`${appDir}index.html`) ?? '').matchAll(/<link\b[^>]*\bhref=["']([^"':]+\.css)["'][^>]*>/gi)) {
    const href = match[1];
    sheets.add(posix.normalize(href.startsWith('/') ? `${appDir}${href.slice(1)}` : posix.join(project.root, href)));
  }
  return [...sheets];
}

/** What is missing for one recorded app, as evidence lines; empty when it is all wired. */
function appProblems(root: string, project: DoctorProject, projects: DoctorProject[]): string[] {
  const read = (path: string): string | null => {
    try {
      return readFileSync(join(root, path), 'utf-8');
    } catch {
      return null;
    }
  };
  const exists = (path: string): boolean => read(path) !== null;
  const name = project.name;
  const appDir = prefixOf(project.root);
  const src = prefixOf(project.sourceRoot);
  const framework = detectFramework({ exists, read, projectRoot: project.root }).id;
  const problems: string[] = [];
  let stylesheet: string | null = null;

  if (framework === 'react-vite') {
    const configs = VITE_CONFIGS.map((file) => `${appDir}${file}`).filter(exists);
    if (!configs.some((path) => (read(path) ?? '').includes('@tailwindcss/vite'))) {
      problems.push(`${name}: ${configs[0] ?? `${appDir}vite.config.mts`} does not load @tailwindcss/vite`);
    }
    const loaded = viteStylesheets(root, project, read);
    const wired = loaded.filter((path) => hasTailwindImport(read(path) ?? ''));
    const appLayer = `${src}app/styles/index.css`;
    if (wired.length > 0) {
      stylesheet = wired.includes(appLayer) ? appLayer : wired[0];
    } else {
      const css = read(appLayer);
      if (css === null) {
        problems.push(`${name}: no stylesheet the app loads has @import "tailwindcss", and ${appLayer} is missing`);
      } else {
        if (!loaded.includes(appLayer)) {
          problems.push(`${name}: nothing under ${project.sourceRoot} imports ${appLayer} — add import './styles/index.css'; to ${src}app/app.tsx`);
        }
        stylesheet = appLayer;
      }
    }
  } else if (framework === 'next') {
    if (!POSTCSS_CONFIGS.map((file) => `${appDir}${file}`).some((path) => postcssHasTailwind(read(path) ?? ''))) {
      problems.push(`${name}: no PostCSS config in ${project.root} loads @tailwindcss/postcss`);
    }
    const layout = [`${src}app/layout.tsx`, `${src}app/layout.jsx`].find(exists) ?? null;
    const found = layout === null ? null : layoutStylesheet(read(layout) ?? '');
    if (layout === null || found === null || found.status !== 'found') {
      problems.push(`${name}: ${layout ?? `${src}app/layout.tsx`} imports no single local stylesheet to load Tailwind from`);
    } else {
      stylesheet = posix.normalize(posix.join(posix.dirname(layout), found.spec));
    }
  } else {
    problems.push(`${name}: not a React (Vite) or Next.js app (${framework}) — add-tailwind supports those two`);
  }

  const css = stylesheet === null ? null : read(stylesheet);
  if (stylesheet !== null && css === null) problems.push(`${name}: ${stylesheet} is missing`);
  if (stylesheet !== null && css !== null) {
    if (!hasTailwindImport(css)) problems.push(`${name}: ${stylesheet} has no @import "tailwindcss"`);
    const sources = tailwindSourcePaths(css).map((path) => posix.normalize(posix.join(posix.dirname(stylesheet), path)));
    for (const dependency of project.dependencies ?? []) {
      const library = projects.find((other) => other.packageName === dependency && other.name !== project.name);
      if (library === undefined || within(library.root, project.root) || sources.some((source) => within(library.root, source))) continue;
      const line = tailwindSourceLine(posix.relative(posix.dirname(stylesheet), library.root));
      problems.push(`${name}: depends on ${dependency} (${library.root}), which no @source in ${stylesheet} covers — add ${line}`);
    }
  }
  return problems;
}

/**
 * For each app toolkit.config.json records under `tailwind.projects`: the build integration
 * (Vite plugin or PostCSS), a stylesheet the app loads with `@import "tailwindcss"` (React +
 * Vite: any one a module imports or index.html links, so Tailwind wired by hand counts), and an
 * `@source` in it for every workspace library the app depends on (by its package.json) that
 * lives outside the app. A recorded app that no longer exists is reported,
 * and the others are still checked.
 */
export function buildTailwindSetupCheck(root: string, projects?: DoctorProject[]): DoctorCheck {
  const recorded = recordedTailwindProjects(root);
  const base = { id: 'tailwind-setup', label: 'Tailwind setup' } as const;
  if (recorded.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: 'Tailwind was not added by nx-archweave — nothing to check', evidence: [] });
  }
  if (projects === undefined) {
    return createDoctorCheck({
      ...base,
      status: 'warning',
      message: 'Could not read the workspace projects — the recorded Tailwind apps were not checked',
      evidence: recorded.map((name) => `recorded: ${name}`),
      suggestedAction: 'Fix the project.json that Nx cannot parse, then run doctor again.',
    });
  }
  const problems = recorded.flatMap((name) => {
    const project = projects.find((candidate) => candidate.name === name);
    return project === undefined ? [`recorded project ${name} not found`] : appProblems(root, project, projects);
  });
  if (problems.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: `Tailwind CSS v4 is wired in ${recorded.join(', ')}`, evidence: recorded });
  }
  return createDoctorCheck({
    ...base,
    status: 'warning',
    message: 'Tailwind setup is incomplete in the recorded apps',
    evidence: problems,
    suggestedAction:
      "Add what each line names, or rerun add-tailwind --project=<app>. Remove an app that no longer exists from toolkit.config.json's tailwind.projects.",
  });
}
