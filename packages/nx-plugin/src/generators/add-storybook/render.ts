import { INSTALL_ASSUMES_PNPM } from '@nx-archweave/template-engine';
import type { ToolTargetRefusal } from '../shared/tool-target.ts';
import { toolTargetRefusalLines } from '../shared/tool-target-report.ts';
import type { AiHostsRecordOutcome } from '../shared/toolkit-config-file.ts';

/** Why add-storybook left the app alone, on top of the app-picking refusals. */
export type StorybookRefusal =
  /** Nx's Storybook setup hasn't run for the app: the commands that run it, in order, and the
   * two that settle core-js-pure's skipped build when pnpm 11 stops the Next.js install. */
  | { reason: 'no-storybook-config'; project: string; commands: string[]; coreJsPure: string[] | null }
  /** `.storybook/main` exists but the workspace doesn't declare `storybook`. */
  | { reason: 'no-storybook-dependency'; project: string };

/** One file add-storybook touches. `not-wired`: a shape it doesn't edit — `lines` are what the
 * user adds by hand, in `target` when that isn't `file`. */
export interface StorybookStep {
  file: string;
  outcome: 'created' | 'applied' | 'already-applied' | 'not-wired';
  reason?: string;
  lines?: string[];
  target?: string;
  /** Shown after `lines`: why they are needed. */
  note?: string;
}

export type ExampleOutcome = { outcome: 'created'; files: string[] } | { outcome: 'skipped'; existing: string[] };

export interface AddStorybookReport {
  dryRun: boolean;
  /** Set when nothing was written and nothing recorded. */
  refusal: ToolTargetRefusal | StorybookRefusal | null;
  project: string | null;
  framework: 'react-vite' | 'next' | null;
  steps: StorybookStep[];
  /** null when refused; `unrecognized`: the root package.json isn't a JSON object. */
  dependencies: 'added' | 'present' | 'unrecognized' | null;
  added: string[];
  /** null when --example wasn't passed. */
  example: ExampleOutcome | null;
  record: AiHostsRecordOutcome | null;
  /** toolkit.config.json's `storybook` held something other than an object, now the project list. */
  replacedSection: boolean;
  installCommand: string | null;
  installAssumed?: true;
}

const NOT_WIRED_REASONS: Record<string, string> = {
  'no-stories-glob': 'no stories array this generator recognises',
  'narrow-stories-glob': "the stories don't reach the whole source root",
  'no-eslint-config': 'no ESLint flat config found',
  'unknown-eslint-config': 'an ESLint config shape this generator does not edit',
  'storybook-imported-under-another-name': 'eslint-plugin-storybook is imported under another name',
  'without-apply-eslint': 'ESLint configs are written only with --applyEslint',
  'no-preview': 'no .storybook/preview file',
  'preview-has-code': 'the preview has code besides imports',
  'no-tailwind-stylesheet': "the app's Tailwind stylesheet could not be found — see add-tailwind's report",
};

function renderStep(step: StorybookStep, lines: string[]): void {
  switch (step.outcome) {
    case 'created':
      lines.push(`  ${step.file}: created`);
      break;
    case 'applied':
      lines.push(`  ${step.file}: updated`);
      break;
    case 'already-applied':
      lines.push(`  ${step.file}: already set up — no change`);
      break;
    case 'not-wired': {
      const reason = NOT_WIRED_REASONS[step.reason ?? ''] ?? step.reason;
      const lead = (step.lines ?? []).length === 0 ? '' : step.target === undefined ? ' Add this yourself:' : ` Add these lines to ${step.target}:`;
      lines.push(`  ${step.file}: NOT changed — ${reason}.${lead}`);
      for (const line of step.lines ?? []) lines.push(`    ${line}`);
      if (step.note !== undefined) lines.push(`    Why the ignore line: ${step.note}.`);
      break;
    }
  }
}

function renderRefusal(refusal: ToolTargetRefusal | StorybookRefusal, lines: string[]): void {
  if (refusal.reason === 'no-storybook-config') {
    lines.push(`  ${refusal.project} has no Storybook configuration yet (.storybook/main). Set it up with Nx first, then rerun:`);
    refusal.commands.forEach((command, index) => {
      lines.push(`    ${index + 1}. ${command}`);
      if (index === 1 && refusal.coreJsPure !== null) {
        lines.push("       If this ends with ERR_PNPM_IGNORED_BUILDS: core-js-pure (its postinstall only prints a banner), record it as not allowed and install again:");
        for (const extra of refusal.coreJsPure) lines.push(`         ${extra}`);
      }
    });
  } else if (refusal.reason === 'no-storybook-dependency') {
    lines.push(`  ${refusal.project} has a .storybook/main, but no package.json in the workspace declares storybook. Rerun Nx's setup (nx add @nx/storybook), then rerun add-storybook.`);
  } else {
    lines.push(...toolTargetRefusalLines(refusal, 'add-storybook'));
  }
}

export function renderAddStorybookReport(report: AddStorybookReport): string {
  const lines: string[] = [];
  if (report.refusal !== null) {
    lines.push('add-storybook refused — nothing was written.');
    renderRefusal(report.refusal, lines);
    return lines.join('\n');
  }
  if (report.dryRun) lines.push('add-storybook dry-run — no files were written.');
  lines.push(`Storybook for ${report.project} (${report.framework === 'next' ? 'Next.js' : 'React + Vite'}):`);
  for (const step of report.steps) renderStep(step, lines);
  if (report.steps.some((step) => step.reason === 'without-apply-eslint')) {
    lines.push('  Rerun with --applyEslint to have add-storybook write these lines.');
  }

  if (report.dependencies === 'added') {
    lines.push(`Dependencies: added to package.json devDependencies: ${report.added.join(', ')}`);
    if (report.installCommand !== null) {
      lines.push(`  Install them: ${report.installCommand}${report.installAssumed ? ` (${INSTALL_ASSUMES_PNPM})` : ''}`);
    }
  } else if (report.dependencies === 'present') {
    lines.push('Dependencies: already in package.json — no change');
  } else if (report.dependencies === 'unrecognized') {
    lines.push('Dependencies: NOT added — the root package.json is not a JSON object. Add eslint-plugin-storybook yourself.');
  }

  if (report.example?.outcome === 'created') {
    lines.push('Example (--example):');
    for (const file of report.example.files) lines.push(`  ${file}: created`);
  } else if (report.example?.outcome === 'skipped') {
    lines.push('Example (--example): NOT created — these already exist, so none of the example was written:');
    for (const file of report.example.existing) lines.push(`  ${file}`);
  }

  switch (report.record) {
    case 'created':
    case 'updated':
      lines.push(`toolkit.config.json: recorded ${report.project} under storybook.projects`);
      break;
    case 'unchanged':
      lines.push(`toolkit.config.json: ${report.project} already recorded — no change`);
      break;
    case 'unrecognized':
      lines.push("toolkit.config.json: not recorded — the file is not a JSON object, so doctor can't check this app's Storybook setup. Fix the file and rerun add-storybook.");
      break;
    case null:
      break;
  }
  if (report.replacedSection) {
    lines.push('  "storybook" was not an object in toolkit.config.json; it now holds { "projects": [...] }.');
  }
  return lines.join('\n');
}
