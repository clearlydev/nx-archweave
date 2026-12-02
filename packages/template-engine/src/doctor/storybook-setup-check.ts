import { posix } from 'node:path';
import { createDoctorCheck, type DoctorCheck } from '@nx-archweave/shared';
import { detectFramework } from '../frameworks/profiles.ts';
import { ensurePreviewImport, storiesCoverSource, storybookEslintStatus } from '../storybook/storybook-edits.ts';
import { tailwindEntryStylesheet } from '../tailwind/loaded-stylesheets.ts';
import type { DoctorProject } from './doctor-projects.ts';
import { diskFiles, recordedToolProjects } from './recorded-tools.ts';

const STORYBOOK_MAINS = ['main.ts', 'main.mts', 'main.js'];
const STORYBOOK_PREVIEWS = ['preview.ts', 'preview.tsx', 'preview.mts', 'preview.js', 'preview.jsx'];
const ESLINT_CONFIGS = ['eslint.config.mjs', 'eslint.config.js', 'eslint.config.cjs', 'eslint.config.ts', 'eslint.config.mts'];
const SOURCE_STORIES_GLOB = "'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'";

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

/** What is missing for one recorded app, as evidence lines; empty when it is all set up. */
function appProblems(root: string, project: DoctorProject, tailwindApps: string[]): string[] {
  const files = diskFiles(root);
  const exists = (path: string): boolean => files.read(path) !== null;
  const name = project.name;
  const appDir = prefixOf(project.root);
  const storybookDir = `${appDir}.storybook`;
  const framework = detectFramework({ exists, read: files.read, projectRoot: project.root }).id;
  if (framework !== 'react-vite' && framework !== 'next') {
    return [`${name}: not a React (Vite) or Next.js app (${framework}) — add-storybook supports those two`];
  }

  const main = STORYBOOK_MAINS.map((file) => `${storybookDir}/${file}`).find(exists);
  if (main === undefined) return [`${name}: no .storybook/main in ${project.root} — run Nx's Storybook setup (nx g @nx/storybook:configuration ${name})`];
  const problems: string[] = [];
  if (!storiesCoverSource(files.read(main) ?? '')) {
    problems.push(`${name}: ${main}'s stories don't reach every layer under ${project.sourceRoot} — use ${SOURCE_STORIES_GLOB}`);
  }

  const eslint = ESLINT_CONFIGS.map((file) => `${appDir}${file}`).find(exists);
  if (eslint !== undefined) {
    // an Nx app's config spreads the root one in, so an ignore there counts
    const rootConfig = appDir === '' ? undefined : ESLINT_CONFIGS.find(exists);
    const status = storybookEslintStatus(files.read(eslint) ?? '', rootConfig === undefined ? '' : (files.read(rootConfig) ?? ''));
    if (!status.plugin) problems.push(`${name}: ${eslint} does not load eslint-plugin-storybook`);
    if (!status.ignore) problems.push(`${name}: ${eslint} does not ignore storybook-static — lint reads the built Storybook otherwise`);
  }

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

/**
 * For each app toolkit.config.json records under `storybook.projects`: Nx's `.storybook/main`,
 * stories that reach the whole source root, the ESLint plugin and the `storybook-static`
 * ignore, and — for an app add-tailwind recorded too — the preview importing the app's
 * Tailwind stylesheet. A recorded app that no longer exists is reported, and the others are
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
  const problems = recorded.flatMap((name) => {
    const project = projects.find((candidate) => candidate.name === name);
    return project === undefined ? [`recorded project ${name} not found`] : appProblems(root, project, tailwindApps);
  });
  if (problems.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: `Storybook is set up in ${recorded.join(', ')}`, evidence: recorded });
  }
  return createDoctorCheck({
    ...base,
    status: 'warning',
    message: 'Storybook setup is incomplete in the recorded apps',
    evidence: problems,
    suggestedAction:
      "Add what each line names, or rerun add-storybook --project=<app> (--applyEslint for the ESLint lines). Remove an app that no longer exists from toolkit.config.json's storybook.projects.",
  });
}
