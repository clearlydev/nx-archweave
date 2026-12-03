import { INSTALL_ASSUMES_PNPM } from '@nx-archweave/template-engine';
import type { ToolTargetRefusal } from '../shared/tool-target.ts';
import { toolTargetRefusalLines } from '../shared/tool-target-report.ts';
import type { AiHostsRecordOutcome } from '../shared/toolkit-config-file.ts';

/** Why add-tailwind left the app alone, on top of the app-picking refusals. */
export type TailwindRefusal =
  /** Tailwind v3 is set up here (a v3 range or a tailwind.config file). */
  | { reason: 'tailwind-v3'; evidence: string[] }
  /** The app's global styles are Sass, which Tailwind v4 is not designed to work with. */
  | { reason: 'sass'; evidence: string[] };

/** One file add-tailwind touches. `not-wired`: a shape it doesn't edit — `lines` are what the
 * user adds by hand. */
export interface TailwindStep {
  file: string;
  outcome: 'created' | 'applied' | 'already-applied' | 'not-wired';
  reason?: string;
  lines?: string[];
  /** Where `lines` go, when that isn't `file`. */
  target?: string;
}

export interface AddTailwindReport {
  dryRun: boolean;
  /** Set when nothing was written and nothing recorded. */
  refusal: ToolTargetRefusal | TailwindRefusal | null;
  project: string | null;
  framework: 'react-vite' | 'next' | null;
  steps: TailwindStep[];
  /** null when refused; `unrecognized`: the root package.json isn't a JSON object. */
  dependencies: 'added' | 'present' | 'unrecognized' | null;
  /** The devDependencies added, in the order written. */
  added: string[];
  record: AiHostsRecordOutcome | null;
  /** toolkit.config.json's `tailwind` held something other than an object, now the project list. */
  replacedSection: boolean;
  /** Set when dependencies were added. */
  installCommand: string | null;
  /** The package manager is unknown: installCommand is pnpm's. */
  installAssumed?: true;
  /** React + Vite: the stylesheet the app already loaded Tailwind from, used instead of the app layer's. */
  handWiredStylesheet?: string;
}

const SASS_DOCS = 'https://tailwindcss.com/docs/compatibility#sass-less-and-stylus';

const NOT_WIRED_REASONS: Record<string, string> = {
  'no-vite-config': 'no Vite config found',
  'several-vite-configs': 'more than one Vite config',
  'no-plugins-array': 'no plugins array this generator recognises',
  'several-plugins-arrays': 'more than one plugins array',
  'no-react-plugin': 'no @vitejs/plugin-react call in the plugins array',
  'tailwind-import-shape': '@tailwindcss/vite is loaded some other way than import tailwindcss from …',
  'tailwind-call-outside-plugins': 'tailwindcss() is called outside the plugins array',
  'no-app-module': 'no such file',
  'no-imports': 'a module without import statements',
  'postcss-config-without-tailwind': 'an existing PostCSS config — add the plugin to it yourself',
  'no-root-layout': 'no root layout found',
  'no-css-import': 'the root layout imports no local stylesheet',
  'several-css-imports': 'the root layout imports more than one local stylesheet',
  'stylesheet-missing': 'the stylesheet the root layout imports does not exist',
  'no-preview': 'no .storybook/preview file',
  'no-tailwind-stylesheet': "the app's Tailwind stylesheet could not be found (see the lines above)",
};

function renderRefusal(refusal: ToolTargetRefusal | TailwindRefusal, lines: string[]): void {
  if (refusal.reason === 'tailwind-v3') {
    lines.push(`  Tailwind CSS v3 is set up here (${refusal.evidence.join(', ')}).`);
    lines.push('  Upgrade it to v4 first (npx @tailwindcss/upgrade), then rerun add-tailwind.');
  } else if (refusal.reason === 'sass') {
    lines.push(`  The app's global styles are Sass (${refusal.evidence.join(', ')}), and Tailwind CSS v4 is not designed to be used with Sass, Less or Stylus:`);
    lines.push(`  ${SASS_DOCS}`);
  } else {
    lines.push(...toolTargetRefusalLines(refusal, 'add-tailwind'));
  }
}

function renderStep(step: TailwindStep, lines: string[]): void {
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
    case 'not-wired':
      lines.push(
        `  ${step.file}: NOT changed — ${NOT_WIRED_REASONS[step.reason ?? ''] ?? step.reason}.${(step.lines ?? []).length === 0 ? '' : step.target === undefined ? ' Add this yourself:' : ` Add these lines to ${step.target}:`}`,
      );
      for (const line of step.lines ?? []) lines.push(`    ${line}`);
      break;
  }
}

export function renderAddTailwindReport(report: AddTailwindReport): string {
  const lines: string[] = [];
  if (report.refusal !== null) {
    lines.push('add-tailwind refused — nothing was written.');
    renderRefusal(report.refusal, lines);
    return lines.join('\n');
  }
  if (report.dryRun) lines.push('add-tailwind dry-run — no files were written.');
  lines.push(`Tailwind CSS v4 for ${report.project} (${report.framework === 'next' ? 'Next.js' : 'React + Vite'}):`);
  if (report.handWiredStylesheet !== undefined) {
    lines.push(`  The app already imports Tailwind from ${report.handWiredStylesheet}, so that file was used — no app-layer stylesheet was created and the app module was left alone.`);
  }
  for (const step of report.steps) renderStep(step, lines);

  if (report.dependencies === 'added') {
    lines.push(`Dependencies: added to package.json devDependencies: ${report.added.join(', ')}`);
    if (report.installCommand !== null) {
      lines.push(`  Install them: ${report.installCommand}${report.installAssumed ? ` (${INSTALL_ASSUMES_PNPM})` : ''}`);
    }
  } else if (report.dependencies === 'present') {
    lines.push('Dependencies: already in package.json — no change');
  } else if (report.dependencies === 'unrecognized') {
    lines.push('Dependencies: NOT added — the root package.json is not a JSON object. Add tailwindcss and its build plugin yourself.');
  }

  switch (report.record) {
    case 'created':
    case 'updated':
      lines.push(`toolkit.config.json: recorded ${report.project} under tailwind.projects`);
      break;
    case 'unchanged':
      lines.push(`toolkit.config.json: ${report.project} already recorded — no change`);
      break;
    case 'unrecognized':
      lines.push("toolkit.config.json: not recorded — the file is not a JSON object, so doctor can't check this app's Tailwind setup. Fix the file and rerun add-tailwind.");
      break;
    case null:
      break;
  }
  if (report.replacedSection) {
    lines.push('  "tailwind" was not an object in toolkit.config.json; it now holds { "projects": [...] }.');
  }
  if (report.steps.some((step) => step.outcome === 'not-wired')) {
    lines.push(report.record === 'unrecognized' ? 'Some files were left for you (above).' : 'Some files were left for you (above). The app is recorded, so doctor reports what is still missing.');
  }
  return lines.join('\n');
}
