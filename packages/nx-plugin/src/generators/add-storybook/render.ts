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
  | { reason: 'no-storybook-dependency'; project: string; command: string }
  /** A @storybook/nextjs library: `commands` are Nx's setup with react-vite and the rerun,
   * steps 3 and 6 of the switch the report lists. */
  | { reason: 'library-framework'; project: string; root: string; framework: string; commands: [string, string] };

/** One file add-storybook touches. `not-wired`: a shape it doesn't edit — `lines` are what the
 * user adds by hand, in `target` when that isn't `file`. */
export interface StorybookStep {
  file: string;
  outcome: 'created' | 'applied' | 'already-applied' | 'not-wired';
  /** The edit that loads Tailwind's Vite plugin in a library's Storybook: `tailwind-plugin` in
   * `.storybook/main`'s viteFinal (a second step on the same file as the stories one),
   * `tailwind-plugin-vite-config` in the Vite config main names as `viteConfigPath`,
   * `tailwind-plugin-default-vite-config` in the library's own vite.config, which its Storybook
   * loads when main names neither. */
  what?: 'tailwind-plugin' | 'tailwind-plugin-vite-config' | 'tailwind-plugin-default-vite-config';
  reason?: string;
  lines?: string[];
  target?: string;
  /** Shown after `lines`: why they are needed. */
  note?: string;
}

export type ExampleOutcome = { outcome: 'created'; files: string[] } | { outcome: 'skipped'; existing: string[] } | { outcome: 'not-for-libraries' };

export interface AddStorybookReport {
  dryRun: boolean;
  /** Set when nothing was written and nothing recorded. */
  refusal: ToolTargetRefusal | StorybookRefusal | null;
  project: string | null;
  projectType: 'application' | 'library' | null;
  framework: 'react-vite' | 'next' | null;
  steps: StorybookStep[];
  /** null when refused; `unrecognized`: the root package.json isn't a JSON object. */
  dependencies: 'added' | 'present' | 'unrecognized' | null;
  /** What was added — or, when `unrecognized`, what is missing. */
  added: string[];
  /** @vitejs/plugin-react is among `added`: the library's setup imports it without declaring it. */
  pluginReact?: boolean;
  /** null when --example wasn't passed. */
  example: ExampleOutcome | null;
  record: AiHostsRecordOutcome | null;
  /** `storybook.tailwind`: null unless a library's Storybook loads Tailwind. */
  tailwindRecord: AiHostsRecordOutcome | null;
  /** --tailwind was passed for an app, which follows `tailwind.projects` instead. */
  tailwindIgnored?: true;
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
  'without-apply-eslint': 'ESLint configs are written only with --applyEslint',
  'no-preview': 'no .storybook/preview file',
  'no-tailwind-stylesheet': "the app's Tailwind stylesheet doesn't exist — rerun add-tailwind, or see doctor's tailwind-setup",
  'no-plugins-array': 'no plugins array this generator recognises',
  'several-plugins-arrays': 'more than one plugins array',
  'no-react-plugin': 'no react() plugin to put it after',
  'tailwind-import-shape': '@tailwindcss/vite is loaded some other way than import tailwindcss from …',
  'tailwind-call-outside-plugins': 'tailwindcss() is called outside the plugins array',
  'no-vite-config': 'no such file (.storybook/main names it as viteConfigPath)',
  'no-vite-target': 'no viteFinal or viteConfigPath in .storybook/main, and no single vite.config in the library, to add the plugin to',
};

const APPLIED_WHAT: Record<NonNullable<StorybookStep['what']>, string> = {
  'tailwind-plugin': " (Tailwind's Vite plugin in viteFinal)",
  'tailwind-plugin-vite-config': " (Tailwind's Vite plugin — its Storybook loads this config through viteConfigPath)",
  'tailwind-plugin-default-vite-config': " (Tailwind's Vite plugin — .storybook/main names no viteConfigPath, so its Storybook loads this config)",
};

function renderStep(step: StorybookStep, lines: string[]): void {
  switch (step.outcome) {
    case 'created':
      lines.push(`  ${step.file}: created`);
      break;
    case 'applied':
      lines.push(`  ${step.file}: updated${step.what === undefined ? '' : APPLIED_WHAT[step.what]}`);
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
  } else if (refusal.reason === 'library-framework') {
    const { project, root, framework, commands } = refusal;
    lines.push(...toolTargetRefusalLines({ reason: 'unsupported-library', project, root, framework }, 'add-storybook'));
    lines.push("  To switch it to @storybook/react-vite (rerunning Nx's setup over an existing .storybook/ changes nothing):");
    [
      `Copy anything you changed in ${root}/.storybook/ somewhere safe.`,
      `Delete ${root}/.storybook/ and ${root}/tsconfig.storybook.json.`,
      commands[0],
      `Nx lists ./tsconfig.storybook.json twice in ${root}/tsconfig.json's references — remove one, or typecheck fails.`,
      `Type the stories from '@storybook/react-vite' instead of '${framework}'.`,
      commands[1],
    ].forEach((step, index) => lines.push(`    ${index + 1}. ${step}`));
  } else if (refusal.reason === 'no-storybook-dependency') {
    lines.push(`  ${refusal.project} has a .storybook/main, but no package.json in the workspace declares storybook. Rerun Nx's setup (${refusal.command}), then rerun add-storybook.`);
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
  lines.push(`Storybook for ${report.project} (${report.framework === 'next' ? 'Next.js' : 'React + Vite'}${report.projectType === 'library' ? ' library' : ''}):`);
  for (const step of report.steps) renderStep(step, lines);
  if (report.steps.some((step) => step.reason === 'without-apply-eslint')) {
    lines.push('  Rerun with --applyEslint to have add-storybook write these lines.');
  }
  if (report.tailwindIgnored) {
    lines.push('--tailwind: not used for an app — apps follow tailwind.projects (add-tailwind); --tailwind applies to libraries.');
  }

  if (report.dependencies === 'added') {
    lines.push(`Dependencies: added to package.json devDependencies: ${report.added.join(', ')}`);
    if (report.pluginReact) lines.push(`  @vitejs/plugin-react: Nx's library setup imports it but didn't add it; ^5.2.0 works with the Vite it installs.`);
    if (report.installCommand !== null) {
      lines.push(`  Install them: ${report.installCommand}${report.installAssumed ? ` (${INSTALL_ASSUMES_PNPM})` : ''}`);
    }
  } else if (report.dependencies === 'present') {
    lines.push('Dependencies: already in package.json — no change');
  } else if (report.dependencies === 'unrecognized') {
    lines.push(`Dependencies: NOT added — the root package.json is not a JSON object. Add ${report.added.join(', ')} yourself.`);
  }

  if (report.example?.outcome === 'created') {
    lines.push('Example (--example):');
    for (const file of report.example.files) lines.push(`  ${file}: created`);
  } else if (report.example?.outcome === 'not-for-libraries') {
    lines.push('Example (--example): NOT created — --example applies to apps (shared/ui)');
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
  if (report.tailwindRecord === 'created' || report.tailwindRecord === 'updated') {
    lines.push(`toolkit.config.json: recorded ${report.project} under storybook.tailwind — its Storybook loads Tailwind`);
  }
  if (report.replacedSection) {
    lines.push('  "storybook" was not an object in toolkit.config.json; it now holds { "projects": [...] }.');
  }
  return lines.join('\n');
}
