import { getProjects, type Tree } from '@nx/devkit';
import type { ToolkitFrontend } from '@nx-archweave/shared';
import { readBoundaryTags } from '@nx-archweave/template-engine';
import { isBackend, resolveFrontendApp, sourceRootOf } from './frontend-app.ts';
import { resolveProjectType } from './project-type.ts';
import { readToolkitConfig, recordedFrontends } from './toolkit-config-file.ts';

/** Why no app could take a frontend tool (Tailwind, Storybook) — the report names what to pass. */
export type ToolTargetRefusal =
  | { reason: 'project-not-found'; project: string }
  /** More than one frontend app and no --project: the recorded frontends, else the apps found. */
  | { reason: 'ambiguous-frontend'; candidates: string[] }
  | { reason: 'no-frontend-app'; otherProjects: string[] }
  | { reason: 'invalid-project-json'; detail: string }
  /** --project names a backend or a library, or an app outside toolkit.config.json's `frontends`. */
  | { reason: 'not-a-frontend'; project: string; recordedFrontends: string[] }
  /** The tools support React (Vite) and Next.js only. */
  | { reason: 'unsupported-framework'; project: string; framework: ToolkitFrontend }
  /** A library named with --project whose setup the tool can't finish (add-storybook: a
   * Storybook framework other than @storybook/react-vite). */
  | { reason: 'unsupported-library'; project: string; root: string; framework: string }
  /** A backend library named with --project, for a tool that takes libraries. */
  | { reason: 'backend-library'; project: string };

/** For a tool that also takes libraries: what the named library's own setup says —
 * supported, not set up yet (the tool reports what to run), or another framework. */
export type LibraryCheck = 'react-vite' | 'unknown' | { unsupported: string };

export interface ToolTargetOptions {
  libraries?: (tree: Tree, root: string) => LibraryCheck;
}

export type ToolTarget =
  | { kind: 'found'; project: string; root: string; sourceRoot: string; framework: 'react-vite' | 'next'; projectType: 'application' | 'library' }
  | { kind: 'refused'; refusal: ToolTargetRefusal };

const refused = (refusal: ToolTargetRefusal): ToolTarget => ({ kind: 'refused', refusal });

/**
 * The frontend app a tool is added to. With `frontends` recorded (init --project), only those
 * apps qualify and one of several needs --project; without it, the same lookup the FSD
 * generators use, where several apps also need --project. A named project must be a frontend
 * application — never a backend or a library — on React (Vite) or Next.js. A tool that passes
 * `libraries` also takes a library, but only one named with --project (never picked on its
 * own), whatever toolkit.config.json's `frontends` records.
 */
export function resolveToolTarget(tree: Tree, project: string | undefined, options: ToolTargetOptions = {}): ToolTarget {
  const config = readToolkitConfig(tree);
  if (project !== undefined && options.libraries !== undefined) {
    const library = namedLibrary(tree, project, readBoundaryTags(config).backend, options.libraries);
    if (library !== null) return library;
  }
  const recorded = recordedFrontends(config);
  let wanted = project;
  if (recorded.length > 0) {
    if (wanted !== undefined && !recorded.includes(wanted)) return refused({ reason: 'not-a-frontend', project: wanted, recordedFrontends: recorded });
    if (wanted === undefined && recorded.length > 1) return refused({ reason: 'ambiguous-frontend', candidates: recorded });
    wanted ??= recorded[0];
  }

  const app = resolveFrontendApp(tree, wanted);
  if (app.kind === 'not-found') return refused({ reason: 'project-not-found', project: app.project });
  if (app.kind === 'ambiguous') return refused({ reason: 'ambiguous-frontend', candidates: app.candidates });
  if (app.kind === 'none') return refused({ reason: 'no-frontend-app', otherProjects: app.otherProjects });
  if (app.kind === 'invalid-project-json') return refused({ reason: 'invalid-project-json', detail: app.detail });

  // A project named outright (or recorded) skipped the lookup's frontend filter: apply it here.
  if (wanted !== undefined && app.inferredRoot !== true) {
    const projectConfig = getProjects(tree).get(app.project) ?? { root: app.root };
    const backendTag = readBoundaryTags(config).backend;
    if (isBackend(app.root, projectConfig, backendTag) || resolveProjectType(tree, app.root, projectConfig.projectType) === 'library') {
      return refused({ reason: 'not-a-frontend', project: app.project, recordedFrontends: recorded });
    }
  }
  if (app.framework !== 'react-vite' && app.framework !== 'next') {
    return refused({ reason: 'unsupported-framework', project: app.project, framework: app.framework });
  }
  return { kind: 'found', project: app.project, root: app.root, sourceRoot: app.sourceRoot, framework: app.framework, projectType: 'application' };
}

/** The library --project names, or null when it names none (an app, or no project: the app
 * lookup reports those). */
function namedLibrary(tree: Tree, project: string, backendTag: string, check: NonNullable<ToolTargetOptions['libraries']>): ToolTarget | null {
  let projectConfig;
  try {
    projectConfig = getProjects(tree).get(project);
  } catch {
    return null;
  }
  if (projectConfig === undefined || resolveProjectType(tree, projectConfig.root, projectConfig.projectType) !== 'library') return null;
  if (isBackend(projectConfig.root, projectConfig, backendTag)) return refused({ reason: 'backend-library', project });
  const result = check(tree, projectConfig.root);
  if (typeof result === 'object') return refused({ reason: 'unsupported-library', project, root: projectConfig.root, framework: result.unsupported });
  return { kind: 'found', project, root: projectConfig.root, sourceRoot: sourceRootOf(tree, projectConfig), framework: 'react-vite', projectType: 'library' };
}
