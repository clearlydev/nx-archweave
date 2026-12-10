import { INSTALL_ASSUMES_PNPM, type FsdSeverityKeptReason } from '@nx-archweave/template-engine';
import type { FsdEnforcement, ToolkitFrontend } from '@nx-archweave/shared';

/** Why no frontend app could be picked — the rule and the layers live in its source root. */
export type FsdAppRefusal =
  | { reason: 'project-not-found'; project: string }
  | { reason: 'ambiguous-frontend'; candidates: string[] }
  | { reason: 'no-frontend-app'; otherProjects: string[] }
  | { reason: 'invalid-project-json'; detail: string };

/** Same vocabulary as add-backend's ESLint outcome, plus what happened to the severity of a rule
 * already there: changed (`--applyEslint`), different but left (no `--applyEslint`), or kept
 * because it is not a value a preset writes. */
export type FsdEslintAction =
  | 'applied'
  | 'already-applied'
  | 'severity-updated'
  | 'severity-mismatch'
  | 'severity-kept'
  | 'snippet-only'
  | 'degraded-unrecognized'
  | 'not-applied';

/** Why a rule's severity was kept: what the writer could not change (a value no preset writes, no
 * `severity` key, several entries), a preset value that differs from what toolkit.config.json
 * records (the user chose it), or nothing recorded to compare with. */
export type FsdSeverityKeptBecause = FsdSeverityKeptReason | 'differs-from-record' | 'nothing-recorded';

/** The severity of a rule already there (`from`: as written, null when none can be read) and this
 * run's setting (`to`); `reason` only when it was kept, `recorded` with 'differs-from-record'. */
export interface FsdSeverityOutcome {
  from: string | null;
  to: FsdEnforcement;
  reason?: FsdSeverityKeptBecause;
  recorded?: FsdEnforcement;
}

/** What `--steiger` did; null when the flag was not passed. */
export interface SteigerOutcome {
  configPath: string;
  config: 'created' | 'unchanged' | 'kept';
  targetPath: string | null;
  target: 'added' | 'present' | 'unrecognized';
  dependencies: 'added' | 'present' | 'unrecognized';
  installCommand: string;
  /** True when the package manager is unknown: installCommand is pnpm's, runCommand uses npx nx. */
  installAssumed?: true;
  runCommand: string;
  /** The report line for a steiger already there below the range add-fsd-lite sets up (left as it is). */
  outdated?: string;
}

export interface AddFsdLiteReport {
  dryRun: boolean;
  /** True when no frontend app could be picked — nothing was written. */
  aborted: boolean;
  appRefusal: FsdAppRefusal | null;
  /** The frontend app; null when none could be picked. */
  project: string | null;
  /** That app's source root (where the layers live); null when no app was picked. */
  sourceRoot: string | null;
  /** The severity the rule reports with — option, then toolkit.config.json, then warn. */
  enforcement: FsdEnforcement;
  /** The framework the layer names follow; `generic` when nx-archweave does not recognise it. */
  frontend: ToolkitFrontend;
  eslint: FsdEslintAction;
  /** Set for the severity-* outcomes. */
  severity?: FsdSeverityOutcome;
  /** The app's ESLint config the rule was (or would be) written to; null when none exists. */
  eslintPath: string | null;
  /** Paste-ready text for every outcome that did not write the rule. */
  snippet: string | null;
  /** Which directory is which layer and how slices are made; null when aborted. */
  layerGuide: string | null;
  steiger: SteigerOutcome | null;
}

export function renderAddFsdLiteReport(report: AddFsdLiteReport): string {
  const lines: string[] = [];

  if (report.aborted) {
    lines.push('add-fsd-lite aborted — nothing was written.');
    const refusal = report.appRefusal;
    if (refusal !== null) {
      lines.push('');
      lines.push("  FSD layers live inside the frontend app's source root (e.g. apps/web/src), and no app could be picked:");
      if (refusal.reason === 'project-not-found') {
        lines.push(`    --project=${refusal.project} names no project in this workspace.`);
      } else if (refusal.reason === 'ambiguous-frontend') {
        lines.push('    more than one frontend app was found — rerun with --project=<one of them>:');
        for (const name of refusal.candidates) lines.push(`      - ${name}`);
      } else if (refusal.reason === 'invalid-project-json') {
        lines.push(`    a project.json could not be parsed (${refusal.detail}) — fix it, then rerun.`);
      } else if (refusal.otherProjects.length > 0) {
        lines.push('    no project was recognised as a frontend app. If one of these is it, rerun with --project=<name>:');
        for (const name of refusal.otherProjects) lines.push(`      - ${name}`);
      } else {
        lines.push('    the workspace has no projects — create one (e.g. nx g @nx/react:app or nx g @nx/next:app), then rerun.');
      }
    }
    return lines.join('\n');
  }

  if (report.dryRun) {
    lines.push('add-fsd-lite dry-run — no files were written.');
    lines.push('');
  }

  lines.push(`FSD layers (in ${report.project}, ${report.sourceRoot}):`);
  if (report.layerGuide !== null && report.frontend === 'generic') {
    lines.push('Frontend: framework not recognised — the common FSD rules apply, with no framework-specific layer names.');
  }
  if (report.layerGuide !== null) lines.push(report.layerGuide);

  lines.push('');
  const where = report.eslintPath ?? `${report.project}'s eslint.config.mjs`;
  switch (report.eslint) {
    case 'applied':
      lines.push(`ESLint: archweave/fsd-boundaries (${report.enforcement}) written to ${where}`);
      break;
    case 'already-applied':
      lines.push(`ESLint: archweave/fsd-boundaries already wired in ${where} — no change`);
      break;
    case 'severity-updated':
      lines.push(`ESLint: archweave/fsd-boundaries severity ${report.severity?.from} → ${report.severity?.to} in ${where}`);
      break;
    case 'severity-mismatch':
      lines.push(
        `ESLint: archweave/fsd-boundaries in ${where} reports at ${report.severity?.from}; this run's setting is ${report.severity?.to} — left as it is (pass --applyEslint to change it, or change it yourself)`,
      );
      break;
    case 'severity-kept':
      lines.push(`ESLint: archweave/fsd-boundaries in ${where} ${keptSeverity(report.severity)} — left as it is ${keptSetting(report.severity)}`);
      break;
    case 'degraded-unrecognized':
      lines.push(`ESLint: ${report.eslintPath === null ? `no ESLint config found for ${report.project}` : `${where} was NOT recognized — left untouched`}.`);
      lines.push('  Add the rule yourself (then the layer rules are actually enforced):');
      break;
    case 'snippet-only':
      lines.push(`ESLint: report-only (pass --applyEslint to write the rule into ${where}).`);
      break;
    case 'not-applied':
      break;
  }
  if (report.snippet !== null) lines.push(report.snippet);

  if (report.steiger !== null) {
    const st = report.steiger;
    lines.push('');
    lines.push('steiger (official FSD linter, opt-in):');
    lines.push(
      `  ${st.configPath}: ${st.config === 'created' ? 'created' : st.config === 'unchanged' ? 'unchanged' : 'kept — an existing config with other content is never replaced'}`,
    );
    lines.push(
      st.target === 'added'
        ? `  target ${'fsd-check'}: added to ${st.targetPath}`
        : st.target === 'present'
          ? `  target ${'fsd-check'}: already present in ${st.targetPath}`
          : '  target fsd-check: NOT added — no parseable project.json / package.json for the app',
    );
    lines.push(
      st.dependencies === 'added'
        ? `  devDependencies: steiger + @feature-sliced/steiger-plugin added to package.json — run \`${st.installCommand}\`${st.installAssumed ? ` (${INSTALL_ASSUMES_PNPM})` : ''}`
        : st.dependencies === 'present'
          ? '  devDependencies: already present'
          : '  devDependencies: NOT added — the root package.json could not be parsed',
    );
    if (st.outdated !== undefined) lines.push(`  ${st.outdated}`);
    lines.push(`  run it with: ${st.runCommand}  (steiger needs Node >= 22.18)`);
  }

  return lines.join('\n');
}

/** This run's setting after a kept severity, and — for a preset value the user set or one nothing
 * recorded — how to use the preset's instead. */
export function keptSetting(severity: FsdSeverityOutcome | undefined): string {
  const byChoice = severity?.reason === 'differs-from-record' || severity?.reason === 'nothing-recorded';
  return `(this run's setting is ${severity?.to}${byChoice ? "; to use the preset's value, change it yourself" : ''})`;
}

/** Why a rule's severity was left as it is, as the report says it. */
export function keptSeverity(severity: FsdSeverityOutcome | undefined): string {
  switch (severity?.reason) {
    case 'no-severity':
      return "has no severity option, so the rule's default (error) applies";
    case 'several-entries':
      return 'has more than one fsdBoundaries entry';
    case 'differs-from-record':
      return `has severity ${severity.from}, not the ${severity.recorded} toolkit.config.json records`;
    case 'nothing-recorded':
      return `has severity ${severity.from} and toolkit.config.json records none`;
    default:
      return `has severity ${severity?.from}`;
  }
}
