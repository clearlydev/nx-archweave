import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDoctorCheck, type DoctorCheck, type ToolkitBackend } from '@nx-archweave/shared';
import { SHARED_TYPES_ENTRY_COMMENT } from '@nx-archweave/templates';
import { classifyBoundaryConstraints, ESLINT_CONFIG_CANDIDATES, loadsNxEslintPlugin, readBoundaryTags } from '../backend/eslint-boundaries.ts';
import { entryImportsItself, planSharedTypesSubpathEntry, readSharedTypesConfig, sharedTypesLayout } from '../backend/compose-backend-wiring.ts';
import { detectYarnFlavor, packageManagerCommands, workspaceDependencySpec, type SupportedPackageManager } from '../environment/package-manager.ts';
import type { DoctorProject } from './doctor-projects.ts';
import { projectImportsPackage } from './package-imports.ts';

const CONFIG_PATH = 'toolkit.config.json';

export const BACKEND_CHECK_IDS = [
  'backend-framework',
  'backend-config-consistency',
  'shared-types-lib',
  'shared-types-dependency',
  'shared-types-entry',
  'boundary-constraints-applied',
  'boundary-tags-exist',
  'boundary-untagged-projects',
] as const;

const CHECK_LABELS: Record<(typeof BACKEND_CHECK_IDS)[number], string> = {
  'backend-framework': 'Backend framework (root package.json only)',
  'backend-config-consistency': 'Backend config consistency',
  'shared-types-lib': 'shared-types library',
  'shared-types-dependency': 'shared-types declared where it is imported',
  'shared-types-entry': 'shared-types entry for Next.js',
  'boundary-constraints-applied': 'Module-boundary constraints',
  'boundary-tags-exist': 'Boundary tags exist',
  'boundary-untagged-projects': 'Projects without a boundary tag',
};

/** At most this many project names in the message; the rest are counted. */
const UNTAGGED_LISTED = 10;

/** An e2e project tests an app from outside — it has no side, so it needs no tag. */
function isEndToEndRoot(projectRoot: string): boolean {
  const base = projectRoot.split('/').pop() ?? '';
  return base === 'e2e' || base.endsWith('-e2e');
}

/** Bounded scan for scope tags — one level under apps/
 * and libs/, and one or two levels under packages/, reading project.json
 * tags and package.json nx.tags. Unparseable files are skipped: a broken
 * file is another check's finding, never a false boundary verdict. */
function collectScopeTags(root: string, projects?: DoctorProject[]): Set<string> {
  if (projects !== undefined) return new Set(projects.flatMap((project) => project.tags));
  const tags = new Set<string>();
  const dirsIn = (rel: string): string[] => {
    try {
      return readdirSync(join(root, rel), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => `${rel}/${entry.name}`);
    } catch {
      return [];
    }
  };
  // One nesting level everywhere: grouped Nx layouts (apps/group/web,
  // libs/shared/ui) keep their project files one level deeper.
  const apps = dirsIn('apps');
  const libs = dirsIn('libs');
  const packages = dirsIn('packages');
  const roots = [
    ...apps,
    ...apps.flatMap((p) => dirsIn(p)),
    ...libs,
    ...libs.flatMap((p) => dirsIn(p)),
    ...packages,
    ...packages.flatMap((p) => dirsIn(p)),
  ];
  for (const projectRoot of roots) {
    for (const [file, path] of [
      ['project.json', ['tags']],
      ['package.json', ['nx', 'tags']],
    ] as const) {
      try {
        let node: unknown = JSON.parse(readFileSync(join(root, projectRoot, file), 'utf-8'));
        for (const key of path) node = (node as Record<string, unknown> | null)?.[key];
        if (Array.isArray(node)) for (const tag of node) if (typeof tag === 'string') tags.add(tag);
      } catch {
        // missing or unparseable — skip
      }
    }
  }
  return tags;
}

function notApplicable(message: string): DoctorCheck[] {
  return BACKEND_CHECK_IDS.map((id) =>
    createDoctorCheck({ id, label: CHECK_LABELS[id], status: 'not-applicable', message, evidence: [] }),
  );
}

function readConfigObject(root: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(root, CONFIG_PATH), 'utf-8'));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** toolkit.config.json says `frontend: none` — a backend-only workspace. */
function readsBackendOnly(root: string): boolean {
  try {
    return (JSON.parse(readFileSync(join(root, CONFIG_PATH), 'utf-8')) as { frontend?: unknown }).frontend === 'none';
  } catch {
    return false;
  }
}

/** Reads the configured backend from toolkit.config.json. `null` means "no
 * usable backend claim" — file absent, unparseable, or backend missing/'none';
 * every backend check is then not-applicable. An unusable config is
 * already escalated by the review config-consistency check — no double error. */
function readConfiguredBackend(root: string): ToolkitBackend | 'invalid' | null {
  const configPath = join(root, CONFIG_PATH);
  if (!existsSync(configPath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(configPath, 'utf-8')) as { backend?: unknown };
    const backend = parsed.backend;
    if (backend === undefined || backend === 'none') return null;
    if (backend === 'express' || backend === 'nest') return backend;
    return 'invalid';
  } catch {
    return null;
  }
}

/** The four backend-axis checks. Read-only, root-level files only —
 * the same root-only caveat as the frontend framework checks. */
export function buildBackendChecks(root: string, projects?: DoctorProject[], packageManager?: SupportedPackageManager): DoctorCheck[] {
  const backend = readConfiguredBackend(root);
  if (backend === null) {
    return notApplicable('Skipped — no backend configured in toolkit.config.json');
  }

  const checks: DoctorCheck[] = [];

  if (backend === 'invalid') {
    checks.push(
      createDoctorCheck({
        id: 'backend-framework',
        label: CHECK_LABELS['backend-framework'],
        status: 'not-applicable',
        message: 'Skipped — backend value in toolkit.config.json is not recognized',
        evidence: [CONFIG_PATH],
      }),
      createDoctorCheck({
        id: 'backend-config-consistency',
        label: CHECK_LABELS['backend-config-consistency'],
        status: 'error',
        message: "toolkit.config.json declares an unknown backend (expected 'express', 'nest', or 'none')",
        evidence: [CONFIG_PATH],
        suggestedAction: 'Fix the backend field, then re-run doctor.',
      }),
    );
  } else {
    // dependency detection, root package.json only
    let hasDependency: boolean;
    try {
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf-8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const packageName = backend === 'nest' ? '@nestjs/core' : 'express';
      hasDependency = Boolean(pkg.dependencies?.[packageName] ?? pkg.devDependencies?.[packageName]);
    } catch {
      hasDependency = false;
    }
    checks.push(
      createDoctorCheck({
        id: 'backend-framework',
        label: CHECK_LABELS['backend-framework'],
        status: hasDependency ? 'pass' : 'warning',
        message: hasDependency
          ? `${backend} dependency detected in the root package.json`
          : `backend is configured as ${backend} but its dependency was not found in the root package.json`,
        evidence: hasDependency ? ['package.json'] : [],
        suggestedAction: hasDependency ? undefined : 'Run the official generator commands shown by add-backend.',
      }),
      createDoctorCheck({
        id: 'backend-config-consistency',
        label: CHECK_LABELS['backend-config-consistency'],
        status: 'pass',
        message: `backend '${backend}' is a recognized value`,
        evidence: [CONFIG_PATH],
      }),
    );
  }

  const config = readConfigObject(root);
  const sharedTypesConfig = readSharedTypesConfig(config);
  if (sharedTypesConfig === false) {
    checks.push(
      createDoctorCheck({
        id: 'shared-types-lib',
        label: CHECK_LABELS['shared-types-lib'],
        status: 'not-applicable',
        message: 'no shared-types lib (sharedTypes: false in toolkit.config.json)',
        evidence: [CONFIG_PATH],
      }),
    );
  } else {
    // Earlier releases shipped shared-types as a project.json library — recognized so
    // those workspaces never get a false warning.
    const current = `${sharedTypesConfig.path}/package.json`;
    const legacy = `${sharedTypesConfig.path}/project.json`;
    const sharedTypesCurrent = existsSync(join(root, current));
    const sharedTypesLegacy = !sharedTypesCurrent && existsSync(join(root, legacy));
    checks.push(
      createDoctorCheck({
        id: 'shared-types-lib',
        label: CHECK_LABELS['shared-types-lib'],
        status: sharedTypesCurrent || sharedTypesLegacy ? 'pass' : 'warning',
        message: sharedTypesCurrent
          ? `${sharedTypesConfig.path} present`
          : sharedTypesLegacy
            ? `${sharedTypesConfig.path} present (legacy project.json shape)`
            : `${sharedTypesConfig.path} not found — run add-backend to wire it`,
        evidence: sharedTypesCurrent ? [current] : sharedTypesLegacy ? [legacy] : [],
      }),
    );
  }
  checks.push(buildSharedTypesDependencyCheck(root, sharedTypesConfig === false ? false : sharedTypesConfig.path, projects, packageManager));
  checks.push(buildSharedTypesEntryCheck(root, sharedTypesConfig === false ? false : sharedTypesConfig.path, projects));
  const boundaryTags = readBoundaryTags(config);

  const eslintPath = ESLINT_CONFIG_CANDIDATES.find((candidate) => existsSync(join(root, candidate)));
  const classification = eslintPath
    ? classifyBoundaryConstraints(readFileSync(join(root, eslintPath), 'utf-8'), boundaryTags)
    : 'unknown';
  checks.push(
    createDoctorCheck({
      id: 'boundary-constraints-applied',
      label: CHECK_LABELS['boundary-constraints-applied'],
      status: classification === 'enforced' ? 'pass' : 'warning',
      message:
        classification === 'enforced'
          ? `${boundaryTags.frontend} / ${boundaryTags.backend} depConstraints are enforced`
          : classification === 'allow-all'
            ? 'ESLint still has the allow-all default — boundaries are NOT enforced'
            : 'could not verify the ESLint config (missing or unrecognized shape)',
      evidence: eslintPath ? [eslintPath] : [],
      suggestedAction:
        classification === 'enforced' ? undefined : 'Run add-backend with --applyEslint, or merge its snippet yourself.',
    }),
  );

  // Boundary tag existence: enforced rules that reference tags no
  // project carries are dead letters — the moat looks on but does nothing.
  if (classification !== 'enforced') {
    for (const id of ['boundary-tags-exist', 'boundary-untagged-projects'] as const) {
      checks.push(
        createDoctorCheck({
          id,
          label: CHECK_LABELS[id],
          status: 'not-applicable',
          message: 'Skipped — boundary constraints are not enforced (see boundary-constraints-applied)',
          evidence: [],
        }),
      );
    }
  } else {
    const tags = collectScopeTags(root, projects);
    // A backend-only workspace (frontend: none) has no frontend to tag yet — the frontend
    // deny rule waits for one; only the backend tag must be carried.
    const required = readsBackendOnly(root) ? [boundaryTags.backend] : [boundaryTags.frontend, boundaryTags.backend];
    const missing = required.filter((tag) => !tags.has(tag));
    checks.push(
      createDoctorCheck({
        id: 'boundary-tags-exist',
        label: CHECK_LABELS['boundary-tags-exist'],
        status: missing.length === 0 ? 'pass' : 'warning',
        message:
          missing.length === 0
            ? required.length === 1
              ? `${boundaryTags.backend} is carried by at least one project (backend-only workspace — no frontend to tag)`
              : `both ${boundaryTags.frontend} and ${boundaryTags.backend} are carried by at least one project`
            : `the toolkit's enforced deny rules reference ${missing.join(' and ')}, but no project ${projects === undefined ? 'in the scanned directories (apps/, libs/, packages/) ' : ''}carries ${missing.length === 1 ? 'it' : 'them'} — the boundary is a dead letter`,
        evidence: missing.length === 0 ? [] : missing,
        suggestedAction:
          missing.length === 0
            ? undefined
            : 'Add the missing tag(s) to the app project.json tags or package.json nx.tags (add-backend does this for the two apps).',
      }),
    );
    checks.push(buildUntaggedProjectsCheck(projects, [boundaryTags.frontend, boundaryTags.backend, boundaryTags.shared]));
  }

  return checks;
}

/** The deny rules only constrain projects that carry a role tag, so a library added later
 * without one (`nx g @nx/js:lib` tags nothing) sits outside them: the backend may import it
 * even when it is frontend code. Needs Nx's project list; the folder scan sees tags, not
 * which project carries them. */
function buildUntaggedProjectsCheck(projects: DoctorProject[] | undefined, roleTags: string[]): DoctorCheck {
  const id = 'boundary-untagged-projects';
  if (projects === undefined) {
    return createDoctorCheck({
      id,
      label: CHECK_LABELS[id],
      status: 'not-applicable',
      message: "Skipped — needs the workspace's Nx project list (run doctor through nx g)",
      evidence: [],
    });
  }
  const untagged = projects
    .filter((project) => project.root !== '' && project.root !== '.' && !isEndToEndRoot(project.root))
    .filter((project) => !project.tags.some((tag) => roleTags.includes(tag)))
    .map((project) => project.name);
  if (untagged.length === 0) {
    return createDoctorCheck({ id, label: CHECK_LABELS[id], status: 'pass', message: `every project carries one of ${roleTags.join(', ')}`, evidence: [] });
  }
  const listed = untagged.slice(0, UNTAGGED_LISTED).join(', ');
  const more = untagged.length > UNTAGGED_LISTED ? ` and ${untagged.length - UNTAGGED_LISTED} more` : '';
  return createDoctorCheck({
    id,
    label: CHECK_LABELS[id],
    status: 'warning',
    message: `${untagged.length} project(s) carry none of ${roleTags.join(', ')}, so the frontend/backend deny rules don't cover them: ${listed}${more}`,
    evidence: untagged,
    suggestedAction: `Give each one the tag of its side (${roleTags.join(', ')}) in package.json nx.tags or project.json tags. When you generate a library, pass it right away: nx g @nx/js:lib libs/<name> --tags=${roleTags[2]}.`,
  });
}

/** The package name in a package.json, or null when it can't be read. */
function readPackageName(path: string): string | null {
  try {
    const name = (JSON.parse(readFileSync(path, 'utf-8')) as { name?: unknown }).name;
    return typeof name === 'string' && name.length > 0 ? name : null;
  } catch {
    return null;
  }
}

/** tsconfig.base.json maps the package in `paths` — an integrated layout, linked without the
 * workspace. A file JSON.parse rejects (comments) is matched as text. */
function tsconfigPathsMap(root: string, packageName: string): boolean {
  let raw: string;
  try {
    raw = readFileSync(join(root, 'tsconfig.base.json'), 'utf-8');
  } catch {
    return false;
  }
  try {
    const paths = (JSON.parse(raw) as { compilerOptions?: { paths?: Record<string, unknown> } }).compilerOptions?.paths;
    return paths?.[packageName] !== undefined;
  } catch {
    return raw.includes(`"${packageName}"`);
  }
}

/** pnpm and bun link a workspace package only into the projects that declare it, so a project
 * importing shared-types without declaring it fails there; npm and yarn hoist it to the root,
 * where it resolves until the layout changes. The projects are the ones whose source imports
 * the package — 0.7.0 recorded no list of the apps add-backend wired. Read-only. */
function buildSharedTypesDependencyCheck(
  root: string,
  sharedTypesPath: string | false,
  projects: DoctorProject[] | undefined,
  packageManager: SupportedPackageManager | undefined,
): DoctorCheck {
  const id = 'shared-types-dependency';
  const label = CHECK_LABELS[id];
  const skip = (message: string, evidence: string[] = []): DoctorCheck =>
    createDoctorCheck({ id, label, status: 'not-applicable', message, evidence });
  if (sharedTypesPath === false) return skip('no shared-types lib (sharedTypes: false in toolkit.config.json)', [CONFIG_PATH]);
  const manifest = `${sharedTypesPath}/package.json`;
  const packageName = readPackageName(join(root, manifest));
  if (packageName === null) return skip(`Skipped — ${manifest} not found or has no name`);
  if (tsconfigPathsMap(root, packageName)) {
    return skip(`Skipped — tsconfig.base.json paths resolve ${packageName} (integrated layout), so there is no workspace link to declare`, ['tsconfig.base.json']);
  }
  if (projects === undefined) return skip("Skipped — needs the workspace's Nx project list (run doctor through nx g)");

  const importing = projects
    .filter((project) => project.root !== '' && project.root !== '.' && project.root !== sharedTypesPath && project.packageName !== packageName)
    .filter((project) => projectImportsPackage(root, project.sourceRoot || `${project.root}/src`, packageName));
  if (importing.length === 0) {
    return createDoctorCheck({ id, label, status: 'pass', message: `no project imports ${packageName} yet`, evidence: [] });
  }
  // DoctorProject.dependencies holds dependencies and devDependencies; peer and optional
  // dependencies aren't installed for the project itself, so they don't count.
  const missing = importing.filter((project) => !(project.dependencies ?? []).includes(packageName));
  if (missing.length === 0) {
    return createDoctorCheck({ id, label, status: 'pass', message: `every project that imports ${packageName} lists it in dependencies or devDependencies`, evidence: [] });
  }

  const listOf = (items: string[]): string =>
    `${items.slice(0, UNTAGGED_LISTED).join(', ')}${items.length > UNTAGGED_LISTED ? ` and ${items.length - UNTAGGED_LISTED} more` : ''}`;
  const names = listOf(missing.map((project) => project.name));
  // No dependency list means the plugin found no package.json it could read for the project.
  const withManifest = missing.filter((project) => project.dependencies !== undefined);
  const withoutManifest = missing.filter((project) => project.dependencies === undefined);
  const flavor = packageManager === 'yarn' ? detectYarnFlavor((p) => existsSync(join(root, p)), (p) => readText(join(root, p))) : undefined;
  const missingIt = `${names} import ${packageName} without listing it in dependencies or devDependencies`;
  let message: string;
  if (packageManager === undefined || packageManager === 'pnpm' || packageManager === 'bun') {
    message = `${missingIt} — ${packageManager ?? 'pnpm and bun'} ${packageManager === undefined ? 'link' : 'links'} a workspace package only into projects that declare it, so the import fails there`;
  } else if (packageManager === 'npm' || flavor === 'classic' || yarnUsesNodeModules(root)) {
    message = `${missingIt} — it resolves today only because ${packageManager} hoists workspace packages to the root`;
  } else {
    // yarn 2+ with Plug'n'Play (its default) or its pnpm linker hoists nothing
    message = missingIt;
  }
  const actions: string[] = [];
  if (withManifest.length > 0) {
    const files = listOf(withManifest.map((project) => `${project.root}/package.json`));
    actions.push(
      packageManager === undefined
        ? `Add "${packageName}" to "dependencies" in ${files} — "workspace:*" with pnpm, yarn 2+ and bun, "*" with npm and yarn 1 — then run your package manager's install.`
        : `Add "${packageName}": "${workspaceDependencySpec(packageManager, flavor)}" to "dependencies" in ${files}, then run \`${packageManagerCommands(packageManager, flavor).install}\`.`,
    );
  }
  if (withoutManifest.length > 0) {
    const listed = listOf(withoutManifest.map((project) => project.name));
    actions.push(`${listed} ${withoutManifest.length === 1 ? 'has' : 'have'} no package.json doctor can read to list ${withManifest.length > 0 ? 'it' : packageName} in.`);
  }
  return createDoctorCheck({ id, label, status: 'warning', message, evidence: missing.map((project) => project.name), suggestedAction: actions.join(' ') });
}

/** yarn 2+ installs into node_modules only with `nodeLinker: node-modules` in .yarnrc.yml. */
function yarnUsesNodeModules(root: string): boolean {
  return /^nodeLinker:\s*["']?node-modules["']?\s*$/m.test(readText(join(root, '.yarnrc.yml')) ?? '');
}

const NEXT_CONFIGS = ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs', 'next.config.mts'];

/** A file-level eslint-disable that covers @nx/enforce-module-boundaries: rule-less, or naming it. */
const ENTRY_DISABLE = /\/\*\s*eslint-disable(?:\s*(?:--|\*\/)|\s+[^*]*@nx\/enforce-module-boundaries)/;

/** Next.js builds with Turbopack, which can't map a relative `.js` re-export in the shared-types
 * entry to its `.ts` file, so a value imported from the package fails a Next.js app's build (types
 * are erased and pass). Workspaces made before 0.8.0 have that entry; add-backend rewrites it while
 * it is still the template. Where tsconfig paths link the lib, the relative entry stays by design.
 * The subpath entry needs its eslint-disable comment where @nx/eslint-plugin runs: the module-
 * boundaries rule reports a package importing itself by name, and `eslint --fix` in a workspace
 * without the plugin may drop the comment as unused. */
function buildSharedTypesEntryCheck(root: string, sharedTypesPath: string | false, projects: DoctorProject[] | undefined): DoctorCheck {
  const id = 'shared-types-entry';
  const label = CHECK_LABELS[id];
  const skip = (message: string, evidence: string[] = []): DoctorCheck => createDoctorCheck({ id, label, status: 'not-applicable', message, evidence });
  if (sharedTypesPath === false) return skip('no shared-types lib (sharedTypes: false in toolkit.config.json)', [CONFIG_PATH]);
  const manifest = `${sharedTypesPath}/package.json`;
  const packageName = readPackageName(join(root, manifest));
  if (packageName === null) return skip(`Skipped — ${manifest} not found or has no name`);
  // the same reading add-backend makes, so the two never disagree on what to do
  const layout = sharedTypesLayout(readText(join(root, 'tsconfig.base.json')));
  if (layout === 'tsconfig-paths') {
    return skip(`Skipped — tsconfig.base.json paths link ${packageName}, so its entry keeps the relative re-export`, ['tsconfig.base.json']);
  }
  if (layout === 'unreadable') {
    return skip(
      "Skipped — tsconfig.base.json isn't plain JSON (comments or trailing commas?), and add-backend reads it the same way: it keeps the relative entry",
      ['tsconfig.base.json'],
    );
  }
  if (projects === undefined) return skip("Skipped — needs the workspace's Nx project list (run doctor through nx g)");
  const entry = `${sharedTypesPath}/src/index.ts`;
  const text = readText(join(root, entry));
  if (text === null) return skip(`Skipped — ${entry} not found`);
  const nextApps = projects.filter(
    (project) => project.root !== '' && project.root !== '.' && NEXT_CONFIGS.some((file) => existsSync(join(root, project.root, file))),
  );
  const names = nextApps.map((project) => project.name).join(', ');

  if (planSharedTypesSubpathEntry(text, undefined, packageName).status === 'present') {
    const eslintConfig = ESLINT_CONFIG_CANDIDATES.map((candidate) => readText(join(root, candidate))).find((config) => config !== null);
    if (entryImportsItself(text, packageName) && !ENTRY_DISABLE.test(text) && eslintConfig !== undefined && eslintConfig !== null && loadsNxEslintPlugin(eslintConfig)) {
      return createDoctorCheck({
        id,
        label,
        status: 'warning',
        message: `${entry} re-exports through package subpaths but lacks its eslint-disable comment — @nx/enforce-module-boundaries reports those imports and suggests relative ones, which Turbopack can't resolve`,
        evidence: [entry],
        suggestedAction: `Put this line back at the top of ${entry}: ${SHARED_TYPES_ENTRY_COMMENT} — don't switch to relative imports (Turbopack can't resolve them in a Next.js build).`,
      });
    }
    return createDoctorCheck({
      id,
      label,
      status: 'pass',
      message: nextApps.length === 0 ? `${entry} re-exports without relative imports` : `${entry} re-exports without relative imports, so ${names} can import its values`,
      evidence: [entry],
    });
  }
  if (nextApps.length === 0) return skip('no Next.js app in this workspace');
  return createDoctorCheck({
    id,
    label,
    status: 'warning',
    message: `${entry} re-exports by relative path, which Turbopack can't resolve — importing a value (an enum or a const) from ${packageName} fails the build of ${names}; types are fine`,
    evidence: [entry, ...nextApps.map((project) => project.name)],
    suggestedAction: `Run add-backend again: it rewrites ${entry} if it is still the 0.7 template. Otherwise start ${entry} with ${SHARED_TYPES_ENTRY_COMMENT}, re-export through the package's subpaths — export * from '${packageName}/lib/api-types'; (a line per lib file) — and add "./lib/*" to "exports" in ${manifest}. Don't switch back to relative imports: Turbopack can't resolve them.`,
  });
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf-8');
  } catch {
    return null;
  }
}
