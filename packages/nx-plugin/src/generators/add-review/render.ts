import { normalizeFileText } from '@nx-archweave/shared';

export type WorkflowAction =
  | 'created'
  | 'overwritten'
  | 'unchanged'
  | 'proposed'
  | 'skipped'
  | 'alternate'
  | 'aborted';
export type ConfigAction = 'created' | 'updated' | 'unchanged' | 'not-updated' | 'aborted';
/** `.github/dependabot.yml`: written only when absent and the workflow is written in the same run;
 * an existing file is the user's and is only shown what to add. */
export type DependabotAction = 'created' | 'present' | 'proposed' | 'withheld' | 'off' | 'not-applied';
export const DEPENDABOT_PATH = '.github/dependabot.yml';

const MOST_TESTED_PROVIDER = 'claude';
const PROVIDER_STATUS_URL = 'https://github.com/clearlydev/nx-archweave/blob/main/docs/pr-review.md#provider-status';

export interface AddReviewReport {
  dryRun: boolean;
  workflowPath: string;
  workflowAction: WorkflowAction;
  configAction: ConfigAction;
  requiredSecretName: string;
  diff: string | null;
  workflowYaml: string | null;
  configSnippetJson: string | null;
  configError: string | null;
  /** Present only when the package manager was a blind pnpm fallback. */
  packageManagerNote?: string;
  /** The chosen provider. */
  reviewProvider: string;
  dependabot: DependabotAction;
  /** The generated dependabot.yml, shown when the existing file lacks a github-actions entry or
   * when the file is missing and this run didn't write the workflow. */
  dependabotProposal: string | null;
  /** Why it is off (dependabot 'off'): the option this run, or toolkit.config.json's record. */
  dependabotOff?: 'option' | 'recorded';
  /** The --dependabot value this run was given but could not apply: the main workflow was left alone. */
  dependabotNotApplied?: boolean;
}

/** Line-level LCS diff — small generated files, no diff library. CRLF and a leading BOM are
 * not shown as changes: every line of a CRLF checkout would otherwise differ. */
export function renderLineDiff(existing: string, generated: string): string {
  const a = normalizeFileText(existing).split('\n');
  const b = normalizeFileText(generated).split('\n');
  const m = a.length;
  const n = b.length;
  const lcs: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out = ['--- existing', '+++ generated'];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push(`  ${a[i]}`);
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push(`- ${a[i]}`);
      i++;
    } else {
      out.push(`+ ${b[j]}`);
      j++;
    }
  }
  while (i < m) out.push(`- ${a[i++]}`);
  while (j < n) out.push(`+ ${b[j++]}`);
  return out.join('\n');
}

const WORKFLOW_ACTION_LINES: Record<WorkflowAction, string> = {
  created: 'created',
  overwritten: 'overwritten with the generated version (per --onConflict=overwrite)',
  unchanged: 'unchanged (already matches the generated version)',
  proposed: 'NOT written — differs from the generated version (merge proposal below)',
  skipped: 'left as-is (per --onConflict=skip)',
  alternate: 'generated alongside the existing file',
  aborted: 'NOT written',
};

const CONFIG_ACTION_LINES: Record<ConfigAction, string> = {
  created: 'created with the review field',
  updated: 'review field updated',
  unchanged: 'review field unchanged',
  'not-updated': 'NOT updated — kept consistent with the workflow file that is actually in effect',
  aborted: 'NOT updated',
};

export function renderAddReviewReport(report: AddReviewReport): string {
  const lines: string[] = [];
  if (report.packageManagerNote !== undefined) {
    lines.push(`Note: ${report.packageManagerNote}`);
  }

  if (report.workflowAction === 'aborted') {
    lines.push('add-review aborted — nothing was written.');
    lines.push(`  toolkit.config.json: ${report.configError ?? 'unusable'}`);
    lines.push('  Fix the config file manually, then rerun the generator.');
    return lines.join('\n');
  }

  if (report.dryRun) {
    lines.push('add-review dry-run — no files were written.');
    lines.push('');
    lines.push('Generated workflow YAML:');
    lines.push(report.workflowYaml ?? '');
    lines.push('');
    lines.push('toolkit.config.json review field:');
    lines.push(report.configSnippetJson ?? '');
    lines.push('');
    lines.push('Effective decision:');
  }

  lines.push(`  ${report.workflowPath}: ${WORKFLOW_ACTION_LINES[report.workflowAction]}`);
  lines.push(`  toolkit.config.json: ${CONFIG_ACTION_LINES[report.configAction]}`);

  if (report.workflowAction === 'proposed' && report.diff) {
    lines.push('');
    lines.push(report.diff);
    lines.push('');
    lines.push('To resolve, rerun with one of:');
    lines.push('  --onConflict=overwrite            replace the existing file with the generated version');
    lines.push('  --onConflict=skip                 keep the existing file');
    lines.push('  --onConflict=alternate-filename   write the generated version alongside it');
  }

  if (report.dependabot === 'created') {
    lines.push(`  ${DEPENDABOT_PATH}: created — Dependabot proposes newer pins for the workflow's actions`);
    lines.push("  Delete this file and pass --dependabot=false from then on if you don't want those pull requests.");
  } else if (report.dependabot === 'present') {
    lines.push(`  ${DEPENDABOT_PATH}: already updates github-actions`);
  } else if (report.dependabot === 'proposed') {
    lines.push(`  ${DEPENDABOT_PATH}: NOT changed — it has no github-actions entry. The workflow pins each action`);
    lines.push('  to a commit SHA; add this entry under `updates:` so those pins get update pull requests:');
    lines.push('');
    lines.push(report.dependabotProposal ?? '');
  } else if (report.dependabot === 'off') {
    lines.push(
      report.dependabotOff === 'recorded'
        ? `  ${DEPENDABOT_PATH}: not created — review.dependabot is false in toolkit.config.json (--dependabot=true turns it on)`
        : `  ${DEPENDABOT_PATH}: not created — Dependabot updates are off (--dependabot=false)`,
    );
  } else if (report.dependabot === 'withheld') {
    lines.push(`  ${DEPENDABOT_PATH}: not created — the workflow wasn't written this run. To get update pull requests`);
    lines.push('  for its pinned actions, add this file:');
    lines.push('');
    lines.push(report.dependabotProposal ?? '');
  }

  if (report.dependabotNotApplied !== undefined) {
    // Next to an alternate file the option still decides dependabot.yml; only the record waits.
    lines.push(
      report.workflowAction === 'alternate'
        ? `  --dependabot=${report.dependabotNotApplied} was not recorded because the workflow was written under another name; toolkit.config.json keeps its review settings.`
        : `  --dependabot=${report.dependabotNotApplied} was not applied because the workflow ${report.workflowAction === 'skipped' ? 'was skipped' : 'was only proposed'}; toolkit.config.json keeps its review settings.`,
    );
  }

  if (report.workflowAction === 'alternate') {
    lines.push('');
    lines.push('  Review the generated file, then replace the main workflow file with it yourself;');
    lines.push('  the config stays pointing at the workflow that is actually in effect until you do.');
  }

  lines.push('');
  lines.push(`Note: the review workflow stays green-skipped until you register the ${report.requiredSecretName} secret.`);
  // The whole feature is in beta; claude is the provider tested the furthest on GitHub Actions.
  lines.push(
    report.reviewProvider === MOST_TESTED_PROVIDER
      ? `Note: AI PR review is in beta — ${MOST_TESTED_PROVIDER} is its most tested provider.`
      : `Note: AI PR review is in beta, and the ${report.reviewProvider} provider hasn't been verified end to end yet.`,
  );
  lines.push(`Status, costs and known issues: ${PROVIDER_STATUS_URL}`);
  lines.push("Warning: the AI review doesn't replace a person's code review. Require a person's approval on every pull");
  lines.push('request.');
  lines.push('Note: this workflow runs with elevated permissions only after it is merged to the default branch —');
  lines.push('merging is the first real validation.');

  return lines.join('\n');
}
