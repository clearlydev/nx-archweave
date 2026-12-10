import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GeneratorCallback, Tree } from '@nx/devkit';
import { buildPresetConfig, readBoundaryTags, REVIEW_PROVIDERS, runNxCommand } from '@nx-archweave/template-engine';
import { runAddFsdLite } from '../add-fsd-lite/generator.ts';
import { runAddAgentRules } from '../add-agent-rules/generator.ts';
import { runAddGithubTemplates } from '../add-github-templates/generator.ts';
import { recordedReview, runAddReview } from '../add-review/generator.ts';
import { runAddBackend } from '../add-backend/generator.ts';
import { runAddTailwind } from '../add-tailwind/generator.ts';
import { runAddStorybook } from '../add-storybook/generator.ts';
import type { InitGeneratorSchema } from './schema.d.ts';
import { leftForYou } from './left-for-you.ts';
import { applyLintInputs } from './lint-inputs.ts';
import { failedSections, renderInitReport, type InitConfigOutcome, type InitReport, type InitSection } from './render.ts';
import { createProcessExec, runPostInitValidation } from './validation.ts';
import { resolveDryRun } from '../shared/dry-run.ts';
import { resolveFrontendApp } from '../shared/frontend-app.ts';
import { applyJsonEdits } from '../shared/json-edit.ts';
import { messageOnlyError } from '../shared/message-only-error.ts';
import {
  readToolkitConfigFile,
  recordedFrontends,
  recordedToolProjects,
  recordedChoice,
  RECORDED_BACKENDS,
  RECORDED_FRONTENDS,
  RECORDED_PACKAGE_MANAGERS,
  RECORDED_PRESETS,
  resolveAiHostsOption,
  resolveInitFrontend,
  resolveLocaleOption,
  TOOLKIT_CONFIG_PATH,
  treePackageManager,
} from '../shared/toolkit-config-file.ts';

export interface InitDeps {
  /** The paths `git status` lists as changed or untracked (empty on a clean tree); null when
   * git could not be run, which init treats as dirty. */
  workingTreeChanges(root: string): string[] | null;
}

/**
 * Record the preset choices whose sub-generators do not
 * persist them (`fsd.enforcement`, `agentRules.teamRules`) so a bare standalone rerun on
 * this workspace resolves the same values instead of silently degrading to the defaults.
 * Same contract as add-review's / add-backend's config writes: merge-preserving (unrelated
 * keys and sibling keys under `fsd` / `agentRules` survive), indent-preserving, idempotent,
 * and a file that is not a JSON object is never rewritten — reported as 'unrecognized'.
 */
function recordPresetChoices(
  tree: Tree,
  choices: {
    locale?: 'ko' | 'en';
    preset?: (typeof RECORDED_PRESETS)[number];
    frontend?: (typeof RECORDED_FRONTENDS)[number];
    packageManager?: (typeof RECORDED_PACKAGE_MANAGERS)[number];
    enforcement?: string;
    teamRules?: boolean;
    aiHosts?: string[];
    frontends?: { project: string; framework: string; sourceRoot: string }[];
  },
  notRecorded: InitConfigOutcome['notRecorded'],
  write: boolean,
): InitConfigOutcome {
  const fields: string[] = [];
  const topLevel = (['locale', 'preset', 'frontend', 'packageManager'] as const).filter((key) => choices[key] !== undefined);
  fields.push(...topLevel);
  if (choices.enforcement !== undefined) fields.push('fsd.enforcement');
  if (choices.teamRules !== undefined) fields.push('agentRules.teamRules');
  if (choices.aiHosts !== undefined) fields.push('aiHosts');
  if (choices.frontends !== undefined) fields.push('frontends');
  if (fields.length === 0) return { action: 'skipped', fields, notRecorded };

  const { raw, parsed } = readToolkitConfigFile(tree);
  if (raw !== null && parsed === null) return { action: 'unrecognized', fields, notRecorded };
  const existing: Record<string, unknown> = parsed ?? {};

  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const edits: [string[], unknown][] = [];
  for (const key of topLevel) {
    if (existing[key] !== choices[key]) edits.push([[key], choices[key]]);
  }
  // A nested choice goes into the existing object (its sibling keys survive); a value that is
  // not an object there is replaced by one holding just the choice.
  const nested = (parent: 'fsd' | 'agentRules', key: string, value: unknown): void => {
    const holder = existing[parent];
    if (isObject(holder) && holder[key] === value) return;
    edits.push(isObject(holder) ? [[parent, key], value] : [[parent], { [key]: value }]);
  };
  if (choices.enforcement !== undefined) nested('fsd', 'enforcement', choices.enforcement);
  if (choices.teamRules !== undefined) nested('agentRules', 'teamRules', choices.teamRules);
  if (choices.aiHosts !== undefined) {
    const recorded = existing['aiHosts'];
    if (!Array.isArray(recorded) || recorded.join('\u0000') !== choices.aiHosts.join('\u0000')) {
      edits.push([['aiHosts'], [...choices.aiHosts]]);
    }
  }
  if (choices.frontends !== undefined && JSON.stringify(existing['frontends']) !== JSON.stringify(choices.frontends)) {
    edits.push([['frontends'], choices.frontends]);
  }
  if (edits.length === 0) return { action: 'unchanged', fields, notRecorded };

  if (write) tree.write(TOOLKIT_CONFIG_PATH, applyJsonEdits(raw, edits));
  return { action: raw === null ? 'created' : 'updated', fields, notRecorded };
}

/** The recorded review provider, kept unless this run's --aiHosts changes the first AI host
 * (the provider's default follows that host — a new first host re-derives it). */
/** The review files a workspace already has: any provider's workflow, and the review field of
 * toolkit.config.json. A run with review off leaves them alone and names them in the report. */
function existingReviewFiles(tree: Tree, config: Record<string, unknown> | null): string[] {
  const workflows = Object.values(REVIEW_PROVIDERS)
    .map((provider) => provider.workflowFileName)
    .filter((path) => tree.exists(path));
  return config?.['review'] === undefined ? workflows : [...workflows, 'toolkit.config.json (review field)'];
}

function keptReviewProvider(option: InitGeneratorSchema['aiHosts'], config: Record<string, unknown> | null) {
  const recordedHosts = resolveAiHostsOption(undefined, config);
  const hosts = resolveAiHostsOption(option, config);
  return hosts[0] === recordedHosts[0] ? recordedReview(config).provider : undefined;
}

/**
 * Orchestration core: dependency-injected so tests never shell out to
 * git. Always returns successfully — mirroring the other four `run*` cores, a dirty tree
 * or an aborted sub-section is reported, never thrown.
 */
/** Content of every file pending in the tree, so the end of the run can tell what it wrote. */
function pendingContents(tree: Tree): Map<string, string | null> {
  return new Map(tree.listChanges().map((change) => [change.path, change.content?.toString('utf-8') ?? null]));
}

/** Files this run created and files it changed that existed before it started. In a real
 * workspace the latter are UPDATEs of files on disk; a file already pending when init started
 * (in-memory trees) counts as existing, and only as modified when its content changed. */
function writtenSince(before: Map<string, string | null>, tree: Tree): { created: string[]; modified: string[] } {
  const created: string[] = [];
  const modified: string[] = [];
  for (const change of tree.listChanges()) {
    if (change.type === 'DELETE') continue;
    if (!before.has(change.path)) {
      (change.type === 'CREATE' ? created : modified).push(change.path);
    } else if (before.get(change.path) !== (change.content?.toString('utf-8') ?? null)) {
      modified.push(change.path);
    }
  }
  return { created: created.sort(), modified: modified.sort() };
}

export function runInit(tree: Tree, options: InitGeneratorSchema, deps: InitDeps): InitReport {
  const before = pendingContents(tree);
  // nx.json's lint inputs are written only on the run that sets the workspace up.
  const firstRun = !tree.exists('toolkit.config.json');
  // What init recorded last time fills in what this run does not pass, so a standalone rerun
  // keeps the workspace's choices; everything resolved here is recorded again below.
  const recorded = readToolkitConfigFile(tree).parsed;
  const preset = options.preset ?? recordedChoice(recorded, 'preset', RECORDED_PRESETS);
  if (preset === undefined) {
    // Missing input, like a missing required flag — not a precondition this run reports.
    throw messageOnlyError('init: pass --preset=quick-start|solo|team (toolkit.config.json records none).');
  }
  // option > recorded > the framework found in the workspace's one frontend app (only a
  // recognised one — an unknown framework is the user's call: generic or none).
  const app = options.frontend === undefined && recordedChoice(recorded, 'frontend', RECORDED_FRONTENDS) === undefined ? resolveFrontendApp(tree, undefined) : null;
  const detected = app?.kind === 'found' && app.framework !== 'generic' ? app.framework : undefined;
  const frontend = resolveInitFrontend(options.frontend ?? detected, recorded);
  // option > the recorded backend (add-backend records it) > none: a bare rerun keeps it.
  const backend = options.backend ?? recordedChoice(recorded, 'backend', RECORDED_BACKENDS) ?? 'none';
  if (frontend === 'none' && backend === 'none') {
    throw messageOnlyError('init: --frontend=none is a backend-only workspace — pass --backend=express|nest.');
  }
  const dryRun = options.dryRun ?? false;
  // option > toolkit.config.json's locale > en: every later generator (slices, templates,
  // agent rules) resolves the recorded one.
  const locale = resolveLocaleOption(options.locale, recorded);

  // dryRun never writes anything either way, so the clean-tree precondition
  // (which exists to keep a partial run's rollback exact) doesn't apply to it.
  // allowDirty is the explicit opt-out for orchestrators whose own preceding step
  // dirties the tree (create-nx-archweave installs this plugin right before init);
  // the report then warns that the rollback command covers more than this run.
  const allowDirty = options.allowDirty ?? false;
  const changes = dryRun ? [] : deps.workingTreeChanges(tree.root);
  const cleanTree = changes !== null && changes.length === 0;
  if (!cleanTree && !allowDirty) {
    return { preset, frontend, backend, dryRun, cleanTree: false, allowDirty, refused: true, ...(changes === null ? {} : { dirtyFiles: changes }), sections: [] };
  }

  // Explicit option > detection > recorded > pnpm. The CLI always passes
  // the flag; a standalone `nx g init` reads the workspace's own files.
  const knownPackageManager = options.packageManager ?? treePackageManager(tree, recorded);
  const packageManager = knownPackageManager ?? 'pnpm';
  const config = buildPresetConfig({
    preset,
    frontend,
    backend,
    locale,
    packageManager,
    reviewEnabled: options.review,
    // option > toolkit.config.json's aiHosts > Claude Code: a standalone `nx g init` on a
    // workspace set up for other hosts keeps them (and their review provider).
    aiHosts: resolveAiHostsOption(options.aiHosts, recorded),
    // option > the recorded review.provider (unless --aiHosts changes the first host) > the
    // first AI host's: a bare rerun keeps it.
    reviewProvider: options.reviewProvider ?? keptReviewProvider(options.aiHosts, recorded),
  });

  const sections: InitSection[] = [];

  // A backend-only workspace has no frontend for FSD to structure, whatever --fsd says.
  const fsdEnabled = frontend !== 'none' && (options.fsd ?? config.fsd.enabled);
  // --project=web,admin: one FSD section per app, each with the framework found in it (the
  // workspace --frontend only for an app nx-archweave does not recognise).
  const passedProjects = (Array.isArray(options.project) ? options.project : (options.project ?? '').split(','))
    .map((name) => name.trim())
    .filter((name) => name !== '');
  // A bare rerun keeps the apps an earlier --project run recorded.
  const projects = passedProjects.length > 0 ? passedProjects : recordedFrontends(recorded);
  if (fsdEnabled) {
    for (const project of projects.length === 0 ? [undefined] : projects) {
      const found = project === undefined ? null : resolveFrontendApp(tree, project);
      const appFrontend = found?.kind === 'found' && found.framework !== 'generic' ? found.framework : frontend;
      // Fold any raw throw into an aborted-style
      // section instead of letting it kill the rest of the pipeline.
      try {
        // The preset's enforcement rides through as the option;
        // applyEslint as for add-backend: the create CLI passes true on a workspace it just made.
        const report = runAddFsdLite(tree, {
          frontend: appFrontend,
          locale,
          dryRun,
          enforcement: config.fsd.enforcement,
          applyEslint: options.applyEslint ?? false,
          ...(options.steiger === true ? { steiger: true } : {}),
          ...(project === undefined ? {} : { project }),
        });
        sections.push({ id: 'fsd', enabled: true, report: { kind: 'fsd', report } });
      } catch (error) {
        sections.push({
          id: 'fsd',
          enabled: true,
          report: null,
          thrownError: error instanceof Error ? error.message : String(error),
        });
      }
    }
  } else if (options.steiger === true && frontend === 'none') {
    sections.push({ id: 'fsd', enabled: false, report: null, skippedBecause: 'backend-only workspace — no app for steiger' });
  } else {
    sections.push({ id: 'fsd', enabled: false, report: null });
  }

  const agentRulesEnabled = options.agentRules ?? true;
  if (agentRulesEnabled) {
    const report = runAddAgentRules(
      tree,
      {
        hosts: config.aiHosts,
        teamRules: config.agentRules.teamRules,
        locale,
        dryRun,
      },
      // init records aiHosts below, with its other choices; the FSD section follows this run's
      // frontend axis, the Module Boundaries section its backend axis
      { recordChoices: false, fsdStructure: fsdEnabled, moduleBoundaries: backend === 'none' ? null : readBoundaryTags(recorded) },
    );
    sections.push({ id: 'agentRules', enabled: true, report: { kind: 'agentRules', report } });
  } else {
    sections.push({ id: 'agentRules', enabled: false, report: null });
  }

  const githubTemplatesEnabled = options.githubTemplates ?? true;
  if (githubTemplatesEnabled) {
    const report = runAddGithubTemplates(tree, {
      issue: config.githubTemplates.issue,
      pr: config.githubTemplates.pr,
      codeowners: config.githubTemplates.codeowners,
      locale,
      dryRun,
    });
    sections.push({ id: 'githubTemplates', enabled: true, report: { kind: 'githubTemplates', report } });
  } else {
    sections.push({ id: 'githubTemplates', enabled: false, report: null });
  }

  // Backend section: enabled purely by the axis value;
  // applyEslint is forwarded from the caller (the create CLI passes true on
  // workspaces it just created).
  if (config.backend !== 'none') {
    const report = runAddBackend(tree, {
      backend: config.backend,
      applyEslint: options.applyEslint ?? false,
      dryRun,
      // add-backend wires one frontend: the one --project names, when it names one
      ...(projects.length === 1 ? { frontendProject: projects[0] } : {}),
    });
    sections.push({ id: 'backend', enabled: true, report: { kind: 'backend', report } });
  } else {
    sections.push({ id: 'backend', enabled: false, report: null });
  }

  // Tailwind, then Storybook (so add-storybook finds the app's Tailwind record and puts its
  // stylesheet into the preview). Each runs, when asked, for every app this run sets up (the one
  // it finds when no --project names any); without the flag, for the projects the generator
  // recorded, so a bare rerun keeps them set up; false skips it and removes nothing. Not asked
  // for: no section, so the report reads as before. The generators record each project.
  const toolTargets = (option: boolean | undefined, key: 'tailwind' | 'storybook'): (string | undefined)[] | null => {
    if (option === false) return null;
    if (option === true) return projects.length > 0 ? projects : [undefined];
    const recordedProjects = recordedToolProjects(recorded, key);
    return recordedProjects.length > 0 ? recordedProjects : null;
  };
  const tailwindTargets = toolTargets(options.tailwind, 'tailwind');
  if (tailwindTargets !== null && frontend === 'none') {
    sections.push({ id: 'tailwind', enabled: false, report: null, skippedBecause: 'backend-only workspace — no app for Tailwind' });
  } else if (tailwindTargets !== null) {
    for (const project of tailwindTargets) {
      const report = runAddTailwind(tree, { dryRun, ...(project === undefined ? {} : { project }) });
      sections.push({ id: 'tailwind', enabled: true, report: { kind: 'tailwind', report } });
    }
  }
  // add-storybook never gets --tailwind (Tailwind in a library's Storybook) or --example: the
  // app's Storybook loads the app's Tailwind through tailwind.projects. Without Nx's Storybook
  // setup, add-storybook writes nothing and its report lists the setup steps.
  const storybookTargets = toolTargets(options.storybook, 'storybook');
  if (storybookTargets !== null && frontend === 'none') {
    sections.push({ id: 'storybook', enabled: false, report: null, skippedBecause: 'backend-only workspace — no app for Storybook' });
  } else if (storybookTargets !== null) {
    for (const project of storybookTargets) {
      const report = runAddStorybook(tree, { dryRun, applyEslint: options.applyEslint ?? false, ...(project === undefined ? {} : { project }) });
      sections.push({ id: 'storybook', enabled: true, report: { kind: 'storybook', report } });
    }
  }

  if (config.review.enabled) {
    const report = runAddReview(tree, {
      mode: config.review.mode,
      locale,
      maxRounds: config.review.maxRounds,
      packageManager, // the resolved value reaches the workflow
      dryRun,
      // The first AI host's provider — buildPresetConfig
      // resolved it; claude when no host was picked.
      provider: config.review.provider,
      ...(options.dependabot !== undefined ? { dependabot: options.dependabot } : {}),
    });
    sections.push({ id: 'review', enabled: true, report: { kind: 'review', report } });
  } else {
    sections.push({ id: 'review', enabled: false, report: null, keptFiles: existingReviewFiles(tree, recorded) });
  }

  // Record only what was actually applied: an aborted fsd section or an agent-rules file
  // whose markers could not be placed means the workspace does not carry that choice yet,
  // so the config must not claim it does (same atomicity reading as add-review's config rule).
  const fsdSections = sections.filter((s) => s.id === 'fsd');
  const fsdRan = fsdSections.some((s) => s.enabled);
  const fsdApplied = fsdRan && fsdSections.every((s) => s.report?.kind === 'fsd' && !s.report.report.aborted);
  const agentRulesSection = sections.find((s) => s.id === 'agentRules');
  const agentRulesRan = agentRulesSection?.enabled === true;
  const agentRulesApplied =
    agentRulesSection?.report?.kind === 'agentRules' &&
    // a block kept because the user edited it does not carry this run's choices either
    agentRulesSection.report.report.files.every((f) => f.action !== 'unrecognized' && f.action !== 'user-modified');
  const reviewSection = sections.find((s) => s.id === 'review');
  const reviewApplied =
    reviewSection?.report?.kind === 'review' && ['created', 'updated', 'unchanged'].includes(reviewSection.report.report.configAction);
  // The workspace's language is recorded with the other choices — once a section that
  // carries one applied (fsd, agent rules, or review, whose field is already in the file).
  // GitHub templates alone record nothing: init then has no other choice to record, and a
  // templates-only run (every other section turned off) keeps writing just the templates.
  const anyChoiceApplied = fsdApplied || agentRulesApplied || reviewApplied;
  const notRecorded: InitConfigOutcome['notRecorded'] = [];
  if (fsdRan && !fsdApplied) {
    notRecorded.push({
      fields: ['fsd.enforcement'],
      reason: 'the FSD section aborted',
      reruns: [{ note: null, rerun: `add-fsd-lite --enforcement=${config.fsd.enforcement}` }],
    });
  }
  // The severity is recorded only when every app's rule now reports at it: one left at another
  // value (no --applyEslint, or a value the user chose) keeps the old record, so the next run
  // still tells nx-archweave's own value from the user's.
  const fsdLeftBehind = fsdSections.flatMap((s) =>
    s.report?.kind === 'fsd' && (s.report.report.eslint === 'severity-mismatch' || s.report.report.eslint === 'severity-kept') ? [s.report.report] : [],
  );
  for (const fsd of fsdLeftBehind) {
    const file = fsd.eslintPath ?? `${fsd.project ?? 'the app'}'s ESLint config`;
    notRecorded.push(
      fsd.eslint === 'severity-mismatch'
        ? {
            fields: ['fsd.enforcement'],
            reason: `${file} still reports at ${fsd.severity?.from} (this run had no --applyEslint)`,
            reruns: [{ note: 'to change the rule and record it', rerun: `init --preset=${preset} --applyEslint` }],
          }
        : {
            fields: ['fsd.enforcement'],
            reason: `${file} keeps the severity it has (${fsd.severity?.from ?? 'none readable'})`,
            reruns: [{ note: "to use the preset's value, set it in the file, then", rerun: `init --preset=${preset}` }],
          },
    );
  }
  if (agentRulesRan && !agentRulesApplied) {
    // One add-agent-rules run records both choices, and only once every block carries them.
    const rerun = `add-agent-rules ${config.agentRules.teamRules ? '--teamRules' : '--teamRules=false'} --hosts=${config.aiHosts.join(',')}`;
    const files = agentRulesSection?.report?.kind === 'agentRules' ? agentRulesSection.report.report.files : [];
    const named = (action: string) => files.filter((file) => file.action === action).map((file) => file.filePath).join(', ');
    const unplaced = named('unrecognized');
    notRecorded.push(
      unplaced !== ''
        ? {
            fields: ['agentRules.teamRules', 'aiHosts'],
            reason: `the agent rules markers in ${unplaced} could not be placed`,
            reruns: [{ note: 'fix the markers, then', rerun }],
          }
        : // A kept edit: matching the block first keeps the user's work, so it comes first.
          {
            fields: ['agentRules.teamRules', 'aiHosts'],
            reason: `the agent rules block in ${named('user-modified')} was edited by hand and kept`,
            reruns: [
              { note: 'make the block match the generated one, then', rerun },
              { note: 'or replace the block (your edits to it are lost)', rerun: `${rerun} --overwriteBlock` },
            ],
          },
    );
  }
  // The FSD rule reads toolkit.config.json: lint's cache has to see it.
  const lintInputs = fsdApplied
    ? applyLintInputs(tree, {
        firstRun,
        fsdProjects: fsdSections.flatMap((s) => (s.report?.kind === 'fsd' && s.report.report.project !== null ? [s.report.report.project] : [])),
        dryRun,
        runNx: runNxCommand(knownPackageManager),
      })
    : undefined;
  const configOutcome = recordPresetChoices(
    tree,
    {
      // Every later generator (slices, templates, agent rules, review) reads locale; a bare
      // rerun of init or add-fsd-lite reads preset / frontend; packageManager backs up
      // lockfile detection.
      locale: anyChoiceApplied ? locale : undefined,
      preset: anyChoiceApplied ? preset : undefined,
      frontend: anyChoiceApplied ? frontend : undefined,
      // Never the blind pnpm guess: recording it would silence add-review's "could not be
      // detected" note later. Only a flag, a lockfile or an earlier record is recorded.
      packageManager: anyChoiceApplied && knownPackageManager !== null ? knownPackageManager : undefined,
      enforcement: fsdApplied && fsdLeftBehind.length === 0 ? config.fsd.enforcement : undefined,
      teamRules: agentRulesApplied ? config.agentRules.teamRules : undefined,
      aiHosts: agentRulesApplied ? config.aiHosts : undefined,
      // with --project, the apps each FSD section set up
      frontends:
        fsdApplied && projects.length > 0
          ? fsdSections.flatMap((s) =>
              s.report?.kind === 'fsd' && s.report.report.project !== null && s.report.report.sourceRoot !== null
                ? [{ project: s.report.report.project, framework: s.report.report.frontend, sourceRoot: s.report.report.sourceRoot }]
                : [],
            )
          : undefined,
    },
    notRecorded,
    !dryRun,
  );

  return {
    preset,
    frontend,
    backend,
    packageManager,
    runNx: runNxCommand(knownPackageManager),
    dryRun,
    cleanTree,
    allowDirty,
    dirtyFromCaller: options.dirtyFromCaller ?? false,
    refused: false,
    sections,
    config: configOutcome,
    ...(lintInputs === undefined ? {} : { lintInputs }),
    written: dryRun ? undefined : writtenSince(before, tree),
  };
}

/** Real `workingTreeChanges`: a failed git invocation (not a repo, git missing, ...) returns
 * null, which init treats as NOT clean — the safer default — with a distinct console note
 * explaining why, separate from `runInit`'s own dirty-tree refusal report. */
function gitWorkingTreeChanges(root: string): string[] | null {
  try {
    // -z: paths come unquoted, each entry ends in NUL, and a rename's old path follows its new one.
    const output = execFileSync('git', ['status', '--porcelain', '-z'], { cwd: root, encoding: 'utf-8' });
    const entries = output.split('\0');
    const paths: string[] = [];
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (entry.length < 4) continue;
      paths.push(entry.slice(3));
      if (/[RC]/.test(entry.slice(0, 2))) index += 1;
    }
    return paths;
  } catch (error) {
    console.warn(
      'init: could not determine the working tree status (the git command failed) — treating it as dirty for safety.',
    );
    if (error instanceof Error) console.warn(`  ${error.message}`);
    return null;
  }
}

/** Why init exits non-zero, or null when it succeeds. The report has already said all of it, so
 * the message only points back there. A refusal or an aborted section always fails; with
 * --strict, so does anything init was asked for but did not do. */
function initFailure(report: InitReport, strict: boolean): string | null {
  if (report.refused) return 'init refused: the working tree has uncommitted changes — see the report above.';
  const aborted = failedSections(report);
  if (aborted.length > 0) return `init: a section aborted (${aborted.join(', ')}) — see the report above.`;
  if (!strict) return null;
  const left = leftForYou(report);
  const count = left.kept.length + left.manual.length;
  return count === 0 ? null : `init --strict: init couldn't do everything you asked for (${count} ${count === 1 ? 'item' : 'items'}) — see the report above.`;
}

/** Workflow files (relative to `tree.root`) this run actually wrote — the only sub-call
 * that ever touches `.github/workflows/*.yml` is add-review's. Used to scope the
 * post-flush actionlint validation to files this run is responsible for, not every
 * workflow file that happens to already exist. */
function collectWrittenWorkflowPaths(report: InitReport): string[] {
  const paths: string[] = [];
  for (const section of report.sections) {
    if (section.report?.kind !== 'review') continue;
    const { workflowAction, workflowPath } = section.report.report;
    if (workflowAction === 'created' || workflowAction === 'overwritten' || workflowAction === 'alternate') {
      paths.push(workflowPath);
    }
  }
  return paths;
}

/** Nx calls this with `(tree, options)` only; `deps` exists so a test can prove what the
 * entry point does with the git check (e.g. that a dry run never invokes it). */
export async function initGenerator(
  tree: Tree,
  options: InitGeneratorSchema,
  deps: InitDeps = { workingTreeChanges: gitWorkingTreeChanges },
): Promise<GeneratorCallback | void> {
  // A delta, not an absolute count: a real `Tree` normally starts a generator run with
  // zero pending changes, but nothing here assumes that — comparing against the count
  // measured just before `runInit` is what actually answers "did THIS run write
  // anything".
  const changesBefore = tree.listChanges().length;
  const report = runInit(tree, { ...options, dryRun: resolveDryRun(options) }, deps);
  console.log(renderInitReport(report));

  // `nx g` exits non-zero only when the generator (or its callback) throws. Throwing here
  // would discard what the other sections wrote, so a real run fails from the callback, which
  // Nx runs after writing the files; a dry or refused run has nothing to keep.
  const message = initFailure(report, options.strict === true);
  const failure = message === null ? null : messageOnlyError(message);
  if (failure !== null && (report.dryRun || report.refused)) throw failure;

  if (report.dryRun || report.refused) return;
  const wrote = tree.listChanges().length !== changesBefore;
  if (!wrote) {
    if (failure !== null) throw failure;
    return;
  }

  const workflowPaths = collectWrittenWorkflowPaths(report);
  const root = tree.root;
  const graphOutputFile = join(tmpdir(), `nx-archweave-init-graph-${Date.now()}.json`);

  return () => {
    runPostInitValidation({ root, workflowPaths, graphOutputFile }, createProcessExec());
    if (failure !== null) throw failure;
  };
}

export default initGenerator;
