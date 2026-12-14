import type { ProjectConfiguration, Tree } from '@nx/devkit';
import { getProjects } from '@nx/devkit';
import {
  addSharedTypesNpmWorkspace,
  addSharedTypesWorkspaceGlob,
  detectYarnFlavor,
  packageManagerCommands,
  workspaceDependencySpec,
  applyBoundaryConstraints,
  buildBoundarySnippet,
  composeBackendWiring,
  entryImportsItself,
  planSharedTypesSubpathEntry,
  sharedTypesLayout,
  ESLINT_CONFIG_CANDIDATES,
  loadsNxEslintPlugin,
  readBoundaryTags,
  readSharedTypesConfig,
  INSTALL_ASSUMES_PNPM,
  runNxCommand,
} from '@nx-archweave/template-engine';
import type { AddBackendGeneratorSchema } from './schema.d.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { refusalFailure } from '../shared/refusal-exit.ts';
import { readToolkitConfig, readToolkitConfigFile, TOOLKIT_CONFIG_PATH, treePackageManager } from '../shared/toolkit-config-file.ts';
import { appendJsonArrayItem, applyJsonEdits, setJsonValue } from '../shared/json-edit.ts';
import { resolveProjectType } from '../shared/project-type.ts';
import { apiRecordEdit, readApiRecord } from '../shared/api-record.ts';
import { renderAddBackendReport, type AddBackendReport, type TagResult } from './render.ts';

export interface AddBackendOptions {
  backend: 'express' | 'nest';
  apiName?: string;
  /** Escape hatch for workspaces with several apps — skips the auto-detection. */
  frontendProject?: string;
  applyEslint?: boolean;
  dryRun?: boolean;
}

interface ParsedTagFile {
  path: string;
  raw: string;
  /** 'project' → tags at parsed.tags; 'package' → tags at parsed.nx.tags
   * (the fullstack template's apps are package.json projects — E2E finding). */
  kind: 'project' | 'package';
  parsed: { tags?: string[]; nx?: { tags?: string[] } } & Record<string, unknown>;
}

/**
 * Orchestration core. Like every other run* core: a
 * failed precondition is a refusal REPORT, never a throw, and a refusal writes
 * nothing. Every target file is read AND parsed before the first write, so a
 * broken project.json can never leave a half-wired tree behind. The official
 * @nx generator is never invoked here — when the api app is missing, the
 * report carries the exact commands to run instead.
 */
const BACKEND_MAIN = /\bfrom\s+['"](?:@nestjs\/core|express)['"]|\brequire\(\s*['"]express['"]\s*\)/;

export function runAddBackend(tree: Tree, options: AddBackendOptions): AddBackendReport {
  const backend = options.backend;
  // --apiName names the api's folder; without it, the folder toolkit.config.json records, else api
  const record = options.apiName === undefined ? readApiRecord(readToolkitConfig(tree)) : ({ kind: 'none' } as const);
  const apiName = options.apiName ?? (record.kind === 'root' ? (record.root.split('/').pop() ?? record.root) : 'api');
  const applyEslint = options.applyEslint ?? false;
  const dryRun = options.dryRun ?? false;
  const write = !dryRun;

  const base = { backend, apiName } as const;
  const refusalShape: Pick<AddBackendReport, 'sharedTypes' | 'tags' | 'tsconfigPaths' | 'eslint'> = {
    sharedTypes: 'skipped',
    tags: [],
    tsconfigPaths: 'unrecognized',
    eslint: 'snippet-only',
  };
  if (record.kind === 'invalid') return { ...base, refused: 'invalid-api-record', ...refusalShape };

  // devkit's getProjects throws on ANY unparseable project.json — fold that
  // into the refusal contract instead of letting it escape as an exception.
  let projects: ReturnType<typeof getProjects>;
  try {
    projects = getProjects(tree);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const pathMatch = /Cannot parse ([^:]+):/.exec(message);
    return {
      ...base,
      refused: 'invalid-project-json',
      invalidProjects: [pathMatch ? pathMatch[1] : message],
      ...refusalShape,
    };
  }

  // --- frontend resolution: explicit option first, then auto-detection ---
  // Matching is by the project ROOT's basename, not the project name: Nx's
  // fullstack template names its projects with an npm scope (@org/api,
  // @org/shop) while their directories stay apps/api, apps/shop (E2E
  // finding, 2026-10-05). The directory is the convention we own.
  const detectedPm = treePackageManager(tree, readToolkitConfig(tree));
  const packageManager = detectedPm ?? 'pnpm';
  const yarnFlavor = packageManager === 'yarn' ? detectYarnFlavor((p) => tree.exists(p), (p) => tree.read(p, 'utf-8')) : undefined;
  const pmCommands = packageManagerCommands(packageManager, yarnFlavor);
  // nx commands run through npx nx when the manager is unknown; install commands keep pnpm's form.
  const runNx = runNxCommand(detectedPm);
  const packageManagerNote =
    detectedPm === null
      ? `the package manager could not be detected (no pnpm, yarn, bun or npm markers) — nx commands use ${runNx}; ${INSTALL_ASSUMES_PNPM}.`
      : undefined;
  const baseNameOf = (root: string): string => root.split('/').pop() ?? root;
  // Two tiers, so inference never changes a workspace that already worked:
  // declared applications first; only when a lookup finds none there do
  // UNDECLARED projects count, typed the way Nx itself infers them — classic-
  // preset Nx 23 apps are bare package.json projects (2026-10-14 finding). The
  // workspace root is never inferred (a root package.json with an `nx` field is a
  // project, and Nx's rule would call it an application).
  type Entry = [string, ProjectConfiguration];
  const entries: Entry[] = [...projects.entries()];
  const declaredApp = ([, config]: Entry): boolean => config.projectType === 'application';
  const inferredApp = ([, config]: Entry): boolean =>
    config.projectType === undefined &&
    config.root !== '' &&
    config.root !== '.' &&
    resolveProjectType(tree, config.root, undefined) === 'application';
  const apiNamed = entries.filter(([, config]) => (record.kind === 'root' ? config.root === record.root : baseNameOf(config.root) === apiName));
  // An inferred api must also carry tsconfig.app.json — every official backend
  // app generator emits one, a types-only package named `api` does not.
  const apiEntry =
    apiNamed.find(declaredApp) ??
    apiNamed.find((entry) => inferredApp(entry) && tree.exists(`${entry[1].root}/tsconfig.app.json`));
  if (record.kind === 'root' && apiEntry === undefined) return { ...base, refused: 'recorded-api-missing', apiRoot: record.root, ...refusalShape };
  // A Nest or Express app (its src/main.ts imports @nestjs/core or express) is never a frontend; with
  // no app in the api folder, one elsewhere is what --apiName should name.
  const backendApp = (entry: Entry): boolean =>
    (declaredApp(entry) || inferredApp(entry)) && BACKEND_MAIN.test(tree.read(`${entry[1].root}/src/main.ts`, 'utf-8') ?? '');
  const backendsElsewhere = apiEntry ? [] : entries.filter((entry) => baseNameOf(entry[1].root) !== apiName && backendApp(entry));
  if (backendsElsewhere.length > 0) {
    const backendApps = backendsElsewhere.map(([project, config]) => ({ project, root: config.root })).sort((a, b) => a.root.localeCompare(b.root));
    return { ...base, refused: 'api-elsewhere', backendApps, ...refusalShape };
  }

  // undefined = a backend-only workspace: no frontend app, an api app to wire.
  let frontendProject: string | undefined;
  if (options.frontendProject !== undefined) {
    if (!projects.has(options.frontendProject)) {
      return { ...base, refused: 'frontend-not-found', frontendProject: options.frontendProject, ...refusalShape };
    }
    frontendProject = options.frontendProject;
  } else {
    const eligible = entries.filter(([, config]) => {
      const dir = baseNameOf(config.root);
      return dir !== apiName && dir !== 'e2e' && !dir.endsWith('-e2e');
    }).filter((entry) => !backendApp(entry));
    const declared = eligible.filter(declaredApp);
    const candidates = (declared.length > 0 ? declared : eligible.filter(inferredApp)).map(([name]) => name).sort();
    if (candidates.length === 0 && !apiEntry) {
      return { ...base, refused: 'no-frontend', ...refusalShape };
    }
    if (candidates.length > 1) {
      return { ...base, refused: 'ambiguous-frontend', frontendCandidates: candidates, ...refusalShape };
    }
    // No frontend but the api app is there: a backend-only workspace (Nx's express/nest
    // preset). It gets the same wiring minus the frontend tag; the deny rules then guard
    // whichever frontend joins later.
    frontendProject = candidates[0];
  }

  if (!apiEntry) {
    // Without an api there is no backend-only reading: a frontend was found above.
    if (frontendProject === undefined) return { ...base, refused: 'no-frontend', ...refusalShape };
    // Pin the copy-paste install to the workspace's nx version when known —
    // the same version the CLI pins against.
    let nxPin = '';
    let expressDeclared = false;
    const rootPkgRaw = tree.read('package.json', 'utf-8');
    if (rootPkgRaw !== null) {
      try {
        const pkg = JSON.parse(rootPkgRaw) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
        const nxVersion = pkg.devDependencies?.['nx'] ?? pkg.dependencies?.['nx'];
        // only a real version/range pins — 'catalog:', 'workspace:*', 'latest'
        // would render a broken or wrong command
        if (nxVersion && /^[~^]?\d/.test(nxVersion)) nxPin = `@${nxVersion}`;
        // dependencies/devDependencies only — an express pinned through a pnpm
        // catalog, overrides or peerDependencies is not seen, which only costs one
        // redundant (harmless) express line below.
        expressDeclared = pkg.dependencies?.['express'] !== undefined || pkg.devDependencies?.['express'] !== undefined;
      } catch {
        // unreadable root package.json — fall back to the unpinned command
      }
    }
    // Since Nx 20 the generator's positional is a DIRECTORY relative to the
    // workspace root. Put the api beside the frontend (apps/web → apps/api, web → api); a
    // frontend at the workspace root itself gets apps/api. The lookup above matches by basename.
    const frontendRoot = projects.get(frontendProject)?.root ?? '';
    const frontendParent = frontendRoot.split('/').slice(0, -1).join('/');
    const apiDirectory =
      frontendRoot === '' || frontendRoot === '.' ? `apps/${apiName}` : `${frontendParent === '' ? '' : `${frontendParent}/`}${apiName}`;
    // @nx/express's init adds express@^5 unless express is already declared, while
    // @nx/react (23.2/23.3) peers on express ^4.21.2 — npm refuses that tree
    // (ERESOLVE). Declaring express in @nx/react's own range first makes the
    // official generator keep it and pick the matching @types/express.
    const expressAlignment = backend === 'express' && !expressDeclared ? readExpressPeerRange(tree) : undefined;
    const quotedExpress = expressAlignment ? `"express@${expressAlignment}"` : undefined;
    return {
      ...base,
      refused: 'missing-api-project',
      frontendProject,
      ...(expressAlignment !== undefined ? { expressRange: expressAlignment } : {}),
      commands: [
        pmCommands.addDevAtRoot(`@nx/${backend}${nxPin}`),
        ...(quotedExpress ? [pmCommands.addAtRoot(quotedExpress)] : []),
        `${runNx} g @nx/${backend}:application ${apiDirectory} --frontendProject=${frontendProject}`,
      ],
      ...(packageManagerNote !== undefined ? { packageManagerNote } : {}),
      ...refusalShape,
    };
  }

  // --- pre-flight: parse every file this run will touch, BEFORE any write ---
  // package.json is the current shape; project.json covers libs created by older builds
  // toolkit.config.json may name the role tags (boundaries.tags) and where the shared-types
  // lib goes (sharedTypes: { path, importPath }) — or that there is none (sharedTypes: false).
  const recordedConfig = readToolkitConfigFile(tree).parsed;
  const boundaryTags = readBoundaryTags(recordedConfig);
  const sharedTypesConfig = readSharedTypesConfig(recordedConfig);
  const withSharedTypes = sharedTypesConfig !== false;
  const sharedTypesRoot = sharedTypesConfig === false ? '' : sharedTypesConfig.path;
  const sharedTypesExists =
    withSharedTypes && (tree.exists(`${sharedTypesRoot}/package.json`) || tree.exists(`${sharedTypesRoot}/project.json`));
  const rootPackageJson = tree.read('package.json', 'utf-8');
  const workspaceName = rootPackageJson
    ? ((JSON.parse(rootPackageJson) as { name?: string }).name ?? 'workspace')
    : 'workspace';
  // Where tsconfig paths link the lib (classic and integrated setups) its entry keeps the relative
  // re-export: the package's own subpaths aren't in that alias. An unreadable tsconfig.base.json
  // keeps it too. Everywhere else the workspace link is the wiring, and the entry re-exports through
  // the package's subpaths so Next.js (Turbopack) can import its values.
  const layout = sharedTypesLayout(tree.read('tsconfig.base.json', 'utf-8'));
  const workspaceLinkLayout = withSharedTypes && layout === 'workspace-link';
  const wiring = composeBackendWiring({
    workspaceName,
    tags: boundaryTags,
    entry: workspaceLinkLayout ? 'subpath' : 'relative',
    ...(sharedTypesConfig === false ? {} : { sharedTypes: sharedTypesConfig }),
  });
  const [apiProjectName, apiConfig] = apiEntry;
  // The apps this run wires: they get the role tags and, where the workspace link is the
  // wiring, the shared-types dependency.
  const wiredApps: { project: string; root: string }[] = [
    ...(frontendProject === undefined
      ? []
      : [{ project: frontendProject, root: projects.get(frontendProject)?.root ?? `apps/${frontendProject}` }]),
    { project: apiProjectName, root: apiConfig.root },
  ];
  const tagTargets = [...wiredApps];
  if (sharedTypesExists) tagTargets.push({ project: wiring.sharedTypesPackageName, root: sharedTypesRoot });

  const parsedTargets = new Map<string, ParsedTagFile>();
  const invalidProjects: string[] = [];
  for (const target of tagTargets) {
    const projectJsonPath = `${target.root}/project.json`;
    const packageJsonPath = `${target.root}/package.json`;
    const kind: ParsedTagFile['kind'] = tree.exists(projectJsonPath) ? 'project' : 'package';
    const path = kind === 'project' ? projectJsonPath : packageJsonPath;
    const raw = tree.read(path, 'utf-8');
    if (raw === null) {
      invalidProjects.push(path);
      continue;
    }
    try {
      parsedTargets.set(target.project, { path, raw, kind, parsed: JSON.parse(raw) as ParsedTagFile['parsed'] });
    } catch {
      invalidProjects.push(path);
    }
  }
  // A wired app's package.json, where its dependencies go: the tag file itself for a package.json
  // project (one raw, so the tag and the dependency edits land together), else read beside project.json.
  // An app at the workspace root is left out: its package.json is the root manifest, which the
  // workspace registration below rewrites.
  const dependencyApps = wiredApps.filter(({ root }) => root !== '' && root !== '.');
  const packageFiles = new Map<string, ParsedTagFile | null>();
  for (const app of dependencyApps) {
    const tagged = parsedTargets.get(app.project);
    if (tagged === undefined) continue;
    if (tagged.kind === 'package') {
      packageFiles.set(app.project, tagged);
      continue;
    }
    const path = `${app.root}/package.json`;
    const raw = tree.read(path, 'utf-8');
    if (raw === null) {
      packageFiles.set(app.project, null);
      continue;
    }
    try {
      packageFiles.set(app.project, { path, raw, kind: 'package', parsed: JSON.parse(raw) as ParsedTagFile['parsed'] });
    } catch {
      invalidProjects.push(path);
    }
  }
  if (invalidProjects.length > 0) {
    return { ...base, refused: 'invalid-project-json', frontendProject, invalidProjects, ...refusalShape };
  }

  // --- wiring (E2E-measured: package-link is the wiring) ---
  const sharedTypes: AddBackendReport['sharedTypes'] = !withSharedTypes ? 'disabled' : sharedTypesExists ? 'skipped' : 'created';
  if (sharedTypes === 'created' && write) {
    for (const file of wiring.sharedTypesFiles) tree.write(file.filePath, file.content);
  }

  // toolkit.config.json: persist the backend axis so doctor's backend checks
  // gate open, and the api's folder so later runs find it — merge-preserving, idempotent.
  let configOutcome: AddBackendReport['config'] = 'unchanged';
  let apiRecord: AddBackendReport['apiRecord'];
  {
    const { raw: configRaw, parsed: configParsed } = readToolkitConfigFile(tree);
    // an unreadable or non-object file is left alone and reported unchanged
    const parseOk = configRaw === null || configParsed !== null;
    const existing = configParsed ?? {};
    const edits: [string[], unknown][] = [];
    if (parseOk && existing['backend'] !== backend) {
      configOutcome = configRaw === null ? 'created' : 'updated';
      edits.push([['backend'], backend]);
    }
    if (parseOk) {
      const recorded = readApiRecord(configParsed);
      if (recorded.kind === 'root' && recorded.root === apiConfig.root) {
        apiRecord = { root: apiConfig.root, action: 'present' };
      } else {
        apiRecord = recorded.kind === 'root' ? { root: apiConfig.root, action: 'updated', previous: recorded.root } : { root: apiConfig.root, action: recorded.kind === 'none' ? 'added' : 'updated' };
        edits.push(apiRecordEdit(configParsed, apiConfig.root));
      }
    }
    if (edits.length > 0 && write) tree.write(TOOLKIT_CONFIG_PATH, applyJsonEdits(configRaw, edits));
  }

  // Workspace registration — the link that makes the import resolve. The
  // pnpm file wins when present (detection priority); an npm, yarn
  // or bun workspace registers in the root package.json's workspaces field instead
  // (all three read it; only a detected manager is written for).
  let workspaceGlob: AddBackendReport['workspaceGlob'] = withSharedTypes ? 'unrecognized' : undefined;
  const workspaceYaml = withSharedTypes ? tree.read('pnpm-workspace.yaml', 'utf-8') : null;
  if (!withSharedTypes) {
    // no shared-types lib, nothing to register
  } else if (workspaceYaml !== null) {
    const globResult = addSharedTypesWorkspaceGlob(workspaceYaml, sharedTypesRoot);
    workspaceGlob = globResult.status;
    if (globResult.status === 'added' && write) tree.write('pnpm-workspace.yaml', globResult.text);
  } else if ((detectedPm === 'npm' || detectedPm === 'yarn' || detectedPm === 'bun') && rootPackageJson !== null) {
    // yarn 1 refuses workspaces unless the root is "private": true — Nx roots set it;
    // a hand-made root without it is reported, not written.
    const yarnNeedsPrivate = detectedPm === 'yarn' && (JSON.parse(rootPackageJson) as { private?: unknown }).private !== true;
    const npmResult = yarnNeedsPrivate ? ({ status: 'unrecognized' } as const) : addSharedTypesNpmWorkspace(rootPackageJson, sharedTypesRoot);
    workspaceGlob = npmResult.status;
    if (npmResult.status === 'added' && write) tree.write('package.json', npmResult.text);
  }

  const mergeTag = (project: string, tag: string): TagResult => {
    const target = parsedTargets.get(project);
    if (!target) return { project, action: 'added' }; // shared-types freshly created — tag ships in the template
    const holder = target.kind === 'project' ? target.parsed : (target.parsed.nx ??= {});
    const tags = holder.tags ?? [];
    if (tags.includes(tag)) return { project, action: 'present' };
    holder.tags = [...tags, tag];
    target.raw = appendJsonArrayItem(target.raw, target.kind === 'project' ? ['tags'] : ['nx', 'tags'], tag);
    if (write) tree.write(target.path, target.raw);
    return { project, action: 'added' };
  };
  const tags: TagResult[] = [
    ...(frontendProject === undefined ? [] : [mergeTag(frontendProject, wiring.tagByRole.frontend)]),
    mergeTag(apiProjectName, wiring.tagByRole.backend),
    ...(withSharedTypes ? [mergeTag(wiring.sharedTypesPackageName, wiring.tagByRole.shared)] : []),
  ];

  // The shared-types entry. An existing one is rewritten only when it is the 0.7 template; an
  // edited one is never touched — the report gives the whole entry and the exports to add. Its
  // package.json is the tag file above, so the exports edit continues from that raw and both edits
  // land together. A project.json-only lib (an older shape) has no package exports to work with.
  const indexPath = `${sharedTypesRoot}/src/index.ts`;
  let sharedTypesEntry: AddBackendReport['sharedTypesEntry'];
  let sharedTypesEntryFix: AddBackendReport['sharedTypesEntryFix'];
  if (withSharedTypes) {
    const manifest = parsedTargets.get(wiring.sharedTypesPackageName);
    if (!workspaceLinkLayout) {
      sharedTypesEntry = 'relative';
    } else if (sharedTypes === 'created') {
      sharedTypesEntry = 'subpath';
    } else if (manifest?.kind !== 'package') {
      sharedTypesEntry = 'legacy';
    } else {
      const plan = planSharedTypesSubpathEntry(tree.read(indexPath, 'utf-8'), manifest.parsed['exports'], wiring.sharedTypesPackageName);
      if (plan.status === 'converted') {
        manifest.raw = setJsonValue(manifest.raw, ['exports'], plan.exports);
        if (write) {
          tree.write(manifest.path, manifest.raw);
          tree.write(indexPath, plan.index);
        }
        sharedTypesEntry = 'converted';
      } else if (plan.status === 'manual') {
        sharedTypesEntry = 'manual';
        sharedTypesEntryFix = { missing: plan.missing, index: plan.index, exportsToAdd: plan.exportsToAdd };
      } else {
        sharedTypesEntry = 'present';
      }
    }
  }
  // The subpath entry opens with an eslint-disable comment for @nx/enforce-module-boundaries;
  // where the root config doesn't load that plugin, ESLint reports the comment as unused. An entry
  // that doesn't import the package by its own name needs no comment.
  let eslintWithoutNxPlugin: true | undefined;
  const entryHasComment =
    sharedTypesEntry === 'subpath' ||
    sharedTypesEntry === 'converted' ||
    (sharedTypesEntry === 'present' && entryImportsItself(tree.read(indexPath, 'utf-8') ?? '', wiring.sharedTypesPackageName));
  if (entryHasComment) {
    const rootEslint = ESLINT_CONFIG_CANDIDATES.map((candidate) => tree.read(candidate, 'utf-8')).find((text) => text !== null);
    if (rootEslint !== undefined && rootEslint !== null && !loadsNxEslintPlugin(rootEslint)) eslintWithoutNxPlugin = true;
  }

  // tsconfig.base.json path alias — for classic setups that carry a baseUrl, and for
  // integrated ones that resolve libs through `paths` without one (Nx 23's nest preset:
  // `paths: {}`, no baseUrl, no workspace packages — measured 2026-10-16); there the
  // target is written relative ("./…"), which TS accepts without a baseUrl. The modern
  // TS setup has neither (a bare non-relative target there is TS5090, E2E-measured), and
  // the workspace link above IS the wiring.
  let tsconfigPaths: AddBackendReport['tsconfigPaths'] = withSharedTypes ? 'workspace-link' : 'none';
  const tsconfigRaw = withSharedTypes ? tree.read('tsconfig.base.json', 'utf-8') : null;
  if (tsconfigRaw !== null) {
    try {
      const tsconfig = JSON.parse(tsconfigRaw) as {
        compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
      };
      const baseUrl = tsconfig.compilerOptions?.baseUrl;
      if (tsconfig.compilerOptions && (baseUrl || tsconfig.compilerOptions.paths !== undefined)) {
        const paths = tsconfig.compilerOptions.paths ?? {};
        if (paths[wiring.sharedTypesPackageName]) {
          tsconfigPaths = 'present';
        } else {
          tsconfigPaths = 'added';
          const entry = [`${baseUrl ? '' : './'}${sharedTypesRoot}/src/index.ts`];
          if (write) tree.write('tsconfig.base.json', setJsonValue(tsconfigRaw, ['compilerOptions', 'paths', wiring.sharedTypesPackageName], entry));
        }
      }
    } catch {
      tsconfigPaths = 'unrecognized';
    }
  }

  // pnpm and bun link a workspace package only into the projects that declare it, so the wired
  // apps declare shared-types. Only where the workspace link is the wiring: an integrated layout
  // resolves it through tsconfig paths and lists no workspace packages to link from.
  let sharedTypesDependencies: AddBackendReport['sharedTypesDependencies'];
  const sharedTypesSpec = workspaceDependencySpec(packageManager, yarnFlavor);
  if (withSharedTypes && tsconfigPaths === 'workspace-link' && (workspaceGlob === 'added' || workspaceGlob === 'present')) {
    const pkg = wiring.sharedTypesPackageName;
    sharedTypesDependencies = dependencyApps.map(({ project, root }) => {
      const file = packageFiles.get(project) ?? null;
      if (file === null) return { project, file: `${root}/package.json`, action: 'no-package-json' as const };
      const { dependencies, devDependencies } = file.parsed as { dependencies?: Record<string, unknown>; devDependencies?: Record<string, unknown> };
      if (dependencies?.[pkg] !== undefined || devDependencies?.[pkg] !== undefined) {
        return { project, file: file.path, action: 'present' as const };
      }
      file.raw = setJsonValue(file.raw, ['dependencies', pkg], sharedTypesSpec);
      if (write) tree.write(file.path, file.raw);
      return { project, file: file.path, action: 'added' as const };
    });
  }
  // The registration and the new dependencies take effect only after an install.
  const needsInstall = workspaceGlob === 'added' || (sharedTypesDependencies ?? []).some((entry) => entry.action === 'added');

  // ESLint constraints — write only on explicit opt-in
  let eslint: AddBackendReport['eslint'];
  let snippet: string | undefined;
  if (!applyEslint) {
    eslint = 'snippet-only';
    snippet = buildBoundarySnippet(boundaryTags);
  } else {
    const configPath = ESLINT_CONFIG_CANDIDATES.find((candidate) => tree.exists(candidate));
    const configText = configPath ? tree.read(configPath, 'utf-8') : null;
    const result = configText !== null ? applyBoundaryConstraints(configText, boundaryTags) : ({ status: 'unrecognized' } as const);
    if (result.status === 'applied') {
      eslint = 'applied';
      if (write && configPath) tree.write(configPath, result.text);
    } else if (result.status === 'already-applied') {
      eslint = 'already-applied';
    } else {
      eslint = 'degraded-unrecognized';
      snippet = buildBoundarySnippet(boundaryTags);
    }
  }

  return {
    ...base,
    frontendProject,
    sharedTypes,
    tags,
    workspaceGlob,
    tsconfigPaths,
    eslint,
    snippet,
    sharedTypesPackage: withSharedTypes ? wiring.sharedTypesPackageName : undefined,
    sharedTypesRoot: withSharedTypes ? sharedTypesRoot : undefined,
    config: configOutcome,
    ...(apiRecord !== undefined ? { apiRecord } : {}),
    packageManager,
    ...(sharedTypesEntry !== undefined ? { sharedTypesEntry } : {}),
    ...(sharedTypesEntryFix !== undefined ? { sharedTypesEntryFix } : {}),
    ...(sharedTypesEntry === 'relative' && layout !== 'workspace-link' ? { sharedTypesLayout: layout } : {}),
    ...(eslintWithoutNxPlugin ? { eslintWithoutNxPlugin } : {}),
    ...(sharedTypesDependencies !== undefined ? { sharedTypesDependencies, sharedTypesDependencySpec: sharedTypesSpec } : {}),
    ...(needsInstall ? { installCommand: pmCommands.install } : {}),
    ...(packageManagerNote !== undefined ? { packageManagerNote } : {}),
  };
}

/** The express range the installed @nx/react declares as a peer, if any — read
 * from node_modules so a widened range needs no change here. No @nx/react (or no
 * express peer) means nothing for @nx/express's express@^5 to conflict with, so
 * no line is needed. */
function readExpressPeerRange(tree: Tree): string | undefined {
  const raw = tree.read('node_modules/@nx/react/package.json', 'utf-8');
  if (raw === null) return undefined;
  try {
    const range = (JSON.parse(raw) as { peerDependencies?: Record<string, unknown> }).peerDependencies?.['express'];
    return typeof range === 'string' && range.trim().length > 0 ? range.trim() : undefined;
  } catch {
    return undefined;
  }
}

export async function addBackendGenerator(tree: Tree, options: AddBackendGeneratorSchema): Promise<void> {
  const dryRun = resolveDryRun(options);
  const report = runAddBackend(tree, { ...options, dryRun });
  console.log(renderAddBackendReport(report, dryRun));
  const failure = refusalFailure('add-backend', report.refused !== undefined ? 'refused' : null);
  if (failure !== null) throw failure;
}

export default addBackendGenerator;
