import { posix } from 'node:path';
import type { Tree } from '@nx/devkit';
import { readFsdEnforcement, sameFileText, type FsdEnforcement } from '@nx-archweave/shared';
import {
  applyFsdEslintConfig,
  belowLowerBound,
  buildFsdCheckTarget,
  buildFsdEslintPasteSnippet,
  buildSteigerConfig,
  composeFsdLayerGuide,
  detectYarnFlavor,
  ESLINT_CONFIG_CANDIDATES,
  FSD_CHECK_TARGET,
  type FrameworkProfile,
  outdatedSteigerLine,
  packageManagerCommands,
  profileById,
  STEIGER_CONFIG_FILE,
  STEIGER_DEPENDENCIES,
  runNxCommand,
} from '@nx-archweave/template-engine';
import type { AddFsdLiteGeneratorSchema } from './schema.d.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { refusalFailure } from '../shared/refusal-exit.ts';
import { resolveFrontendApp } from '../shared/frontend-app.ts';
import { runNxFor } from '../shared/run-nx.ts';
import { readToolkitConfig, resolveFrontendOption, resolveLocaleOption, treePackageManager } from '../shared/toolkit-config-file.ts';
import { applyJsonEdits, setJsonValue } from '../shared/json-edit.ts';
import { renderAddFsdLiteReport, type AddFsdLiteReport, type FsdAppRefusal, type SteigerOutcome } from './render.ts';

/** Option > toolkit.config.json `fsd.enforcement` > 'warn'. An unrecognized value from either
 * source is ignored, never an abort (same best-effort shape as locale). `asked` is false for the
 * 'warn' fallback: nobody chose it, so it never touches a rule already there. `recorded` is what
 * toolkit.config.json records — init records it only after this generator ran. */
function resolveEnforcement(
  option: unknown,
  config: Record<string, unknown> | null,
): { enforcement: FsdEnforcement; asked: boolean; recorded: FsdEnforcement | undefined } {
  const recorded = readFsdEnforcement(config?.['fsd']);
  if (option === 'error' || option === 'warn') return { enforcement: option, asked: true, recorded };
  return recorded === undefined ? { enforcement: 'warn', asked: false, recorded } : { enforcement: recorded, asked: true, recorded };
}

/**
 * add-fsd-lite no longer creates folders (canonical FSD: a layer directory appears with its
 * first slice — the slice generators do that). It picks the frontend app, wires the
 * `archweave/fsd-boundaries` ESLint rule into that app's config (written only with
 * `--applyEslint`, the add-backend contract; otherwise a paste-ready snippet), and prints
 * the layer guide.
 */
export function runAddFsdLite(tree: Tree, options: AddFsdLiteGeneratorSchema): AddFsdLiteReport {
  // A broken toolkit.config.json never aborts add-fsd-lite (it is not this generator's
  // write target) — the defaults just fall through.
  const config = readToolkitConfig(tree);
  const locale = resolveLocaleOption(options.locale, config);
  const { enforcement, asked, recorded } = resolveEnforcement(options.enforcement, config);
  const frontend = resolveFrontendOption(options.frontend, config, 'add-fsd-lite');
  const dryRun = options.dryRun ?? false;
  const applyEslint = options.applyEslint ?? false;
  const app = resolveFrontendApp(tree, options.project);
  if (app.kind !== 'found') {
    const snippet = buildFsdEslintPasteSnippet(enforcement, locale);
    const appRefusal: FsdAppRefusal =
      app.kind === 'not-found'
        ? { reason: 'project-not-found', project: app.project }
        : app.kind === 'ambiguous'
          ? { reason: 'ambiguous-frontend', candidates: app.candidates }
          : app.kind === 'invalid-project-json'
            ? { reason: 'invalid-project-json', detail: app.detail }
            : { reason: 'no-frontend-app', otherProjects: app.otherProjects };
    return { dryRun, aborted: true, appRefusal, project: null, sourceRoot: null, enforcement, frontend, eslint: 'not-applied', eslintPath: null, snippet, layerGuide: null, steiger: null };
  }

  const appDir = app.root === '' || app.root === '.' ? '' : `${app.root}/`;
  // The source root as the app's eslint config (which lives in the app directory) sees it.
  const eslintRoot = posix.relative(app.root === '' ? '.' : app.root, app.sourceRoot) || '.';
  // The app's own profile when it is the framework asked for: only it knows whether a router
  // owns app/ (Expo with or without expo-router).
  const profile = app.framework === frontend ? app.profile : profileById(frontend);
  const { platformSuffixes, routerDirs } = profile;
  const framework = { platformSuffixes, routerDirs };
  const snippet = buildFsdEslintPasteSnippet(enforcement, locale, eslintRoot, framework);
  const eslintPath = ESLINT_CONFIG_CANDIDATES.map((name) => `${appDir}${name}`).find((path) => tree.exists(path)) ?? null;
  const configText = eslintPath === null ? null : tree.read(eslintPath, 'utf-8');

  let eslint: AddFsdLiteReport['eslint'];
  let severity: AddFsdLiteReport['severity'];
  const result = configText === null ? null : applyFsdEslintConfig(configText, enforcement, eslintRoot, framework);
  if (result?.status === 'severity-changed' && asked && result.from !== recorded) {
    // A preset value other than the one toolkit.config.json records was set by the user (or, with
    // nothing recorded, by a version that did not record it): reported, never overwritten.
    severity =
      recorded === undefined
        ? { from: result.from, to: result.to, reason: 'nothing-recorded' }
        : { from: result.from, to: result.to, reason: 'differs-from-record', recorded };
    eslint = 'severity-kept';
  } else if (result?.status === 'severity-changed' && asked) {
    // Still the value nx-archweave recorded: changed only with --applyEslint, like any write to
    // the app's ESLint config; otherwise the report says what differs.
    severity = { from: result.from, to: result.to };
    eslint = applyEslint ? 'severity-updated' : 'severity-mismatch';
    if (applyEslint && !dryRun && eslintPath !== null) tree.write(eslintPath, result.text);
  } else if (result?.status === 'severity-kept' && asked) {
    // A value no preset writes is the user's: never overwritten, only reported.
    severity = { from: result.found, to: enforcement, reason: result.reason };
    eslint = 'severity-kept';
  } else if (result !== null && (result.status === 'already-applied' || result.status === 'severity-changed' || result.status === 'severity-kept')) {
    eslint = 'already-applied';
  } else if (!applyEslint) {
    // report-only: the user pastes the snippet
    eslint = 'snippet-only';
  } else if (result === null || result.status !== 'applied') {
    eslint = 'degraded-unrecognized';
  } else {
    eslint = 'applied';
    if (!dryRun && eslintPath !== null) tree.write(eslintPath, result.text);
  }

  const steiger = options.steiger ? addSteiger(tree, { appDir, appRoot: app.root, sourceRoot: app.sourceRoot, profile, locale, write: !dryRun, config }) : null;

  return {
    dryRun,
    aborted: false,
    appRefusal: null,
    project: app.project,
    sourceRoot: app.sourceRoot,
    steiger,
    enforcement,
    frontend,
    eslint,
    eslintPath,
    ...(severity === undefined ? {} : { severity }),
    snippet: eslint === 'snippet-only' || eslint === 'degraded-unrecognized' ? snippet : null,
    layerGuide: composeFsdLayerGuide({ profile, sourceRoot: app.sourceRoot, locale, runNx: runNxFor((path) => tree.exists(path), (path) => tree.read(path, 'utf-8')) }),
  };
}

/** A JSON file read and parsed before any write — a broken one is reported, never rewritten. */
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

/**
 * `--steiger`: the official FSD linter as an opt-in `fsd-check`
 * target. Three writes, each idempotent and each reported on its own: the app's
 * steiger.config.mjs (an existing one with other content is kept, never replaced), the
 * target in the app's project.json / package.json `nx`, and the two devDependencies in the
 * root package.json. Nothing is installed — the report carries the install command. A steiger
 * already there below the range add-fsd-lite sets up is reported with the command that raises it,
 * never changed.
 */
function addSteiger(
  tree: Tree,
  input: { appDir: string; appRoot: string; sourceRoot: string; profile: FrameworkProfile; locale: 'ko' | 'en'; write: boolean; config: Record<string, unknown> | null },
): SteigerOutcome {
  const configPath = `${input.appDir}${STEIGER_CONFIG_FILE}`;
  const configText = buildSteigerConfig({ renamedLayerDirs: Object.values(input.profile.layerDirs), locale: input.locale });
  const existing = tree.read(configPath, 'utf-8');
  let configAction: SteigerOutcome['config'];
  if (existing === null) {
    configAction = 'created';
    if (input.write) tree.write(configPath, configText);
  } else {
    configAction = sameFileText(existing, configText) ? 'unchanged' : 'kept';
  }

  // the source root relative to the app root is what the target hands steiger
  const rootPrefix = input.appRoot === '' || input.appRoot === '.' ? '' : `${input.appRoot}/`;
  const sourceRootName = input.sourceRoot.startsWith(rootPrefix) ? input.sourceRoot.slice(rootPrefix.length) : 'src';
  const target = buildFsdCheckTarget(sourceRootName);
  let targetAction: SteigerOutcome['target'] = 'unrecognized';
  let targetPath: string | null = null;
  for (const candidate of [`${input.appDir}project.json`, `${input.appDir}package.json`]) {
    const file = readJsonObject(tree, candidate);
    if (file === null) continue;
    targetPath = candidate;
    const holder = candidate.endsWith('project.json') ? file.parsed : ((file.parsed['nx'] ??= {}) as Record<string, unknown>);
    if (typeof holder !== 'object' || holder === null) break;
    const targets = ((holder as Record<string, unknown>)['targets'] ??= {}) as Record<string, unknown>;
    if (typeof targets !== 'object' || targets === null) break;
    if (targets[FSD_CHECK_TARGET] !== undefined) {
      targetAction = 'present';
    } else {
      targets[FSD_CHECK_TARGET] = target;
      targetAction = 'added';
      const path = candidate.endsWith('project.json') ? ['targets', FSD_CHECK_TARGET] : ['nx', 'targets', FSD_CHECK_TARGET];
      if (input.write) tree.write(candidate, setJsonValue(file.raw, path, target));
    }
    break;
  }

  let dependenciesAction: SteigerOutcome['dependencies'] = 'unrecognized';
  let foundSteiger: string | undefined;
  const rootPackage = readJsonObject(tree, 'package.json');
  if (rootPackage !== null) {
    const devDependencies = ((rootPackage.parsed['devDependencies'] ??= {}) as Record<string, unknown>);
    const dependencies = (rootPackage.parsed['dependencies'] ?? {}) as Record<string, unknown>;
    const missing = Object.entries(STEIGER_DEPENDENCIES).filter(([name]) => devDependencies[name] === undefined && dependencies[name] === undefined);
    // the installed version counts first, else the declared range; one added just now is not compared
    if (!missing.some(([name]) => name === 'steiger')) {
      const installed = readJsonObject(tree, 'node_modules/steiger/package.json')?.parsed['version'];
      const declared = devDependencies['steiger'] ?? dependencies['steiger'];
      foundSteiger = typeof installed === 'string' ? installed : typeof declared === 'string' ? declared : undefined;
    }
    if (missing.length === 0) {
      dependenciesAction = 'present';
    } else {
      for (const [name, range] of missing) devDependencies[name] = range;
      dependenciesAction = 'added';
      const edited = applyJsonEdits(rootPackage.raw, missing.map(([name, range]) => [['devDependencies', name], range]));
      if (input.write) tree.write('package.json', edited);
    }
  }

  const known = treePackageManager(tree, input.config);
  const pm = known ?? 'pnpm';
  const commands = packageManagerCommands(pm, pm === 'yarn' ? detectYarnFlavor((p) => tree.exists(p), (p) => tree.read(p, 'utf-8')) : undefined);
  const steigerRange = STEIGER_DEPENDENCIES['steiger'];
  const outdated =
    foundSteiger !== undefined && belowLowerBound(foundSteiger, steigerRange) ? outdatedSteigerLine(foundSteiger, commands.addDevAtRoot(`steiger@${steigerRange}`)) : undefined;
  return {
    configPath,
    config: configAction,
    targetPath,
    target: targetAction,
    dependencies: dependenciesAction,
    installCommand: commands.install,
    // nx runs through npx nx when the manager is unknown; the install command keeps pnpm's form
    ...(known === null ? { installAssumed: true as const } : {}),
    runCommand: `${runNxCommand(known)} run <project>:${FSD_CHECK_TARGET}`,
    ...(outdated !== undefined ? { outdated } : {}),
  };
}

export async function addFsdLiteGenerator(tree: Tree, options: AddFsdLiteGeneratorSchema): Promise<void> {
  const report = runAddFsdLite(tree, { ...options, dryRun: resolveDryRun(options) });
  console.log(renderAddFsdLiteReport(report));
  const failure = refusalFailure('add-fsd-lite', report.aborted ? 'aborted' : null);
  if (failure !== null) throw failure;
}

export default addFsdLiteGenerator;
