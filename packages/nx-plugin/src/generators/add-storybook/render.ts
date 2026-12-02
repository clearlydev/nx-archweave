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
  installCommand: string | null;
  installAssumed?: true;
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
  return lines.join('\n');
}
