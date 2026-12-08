import { INSTALL_ASSUMES_PNPM, type MissingDependency, type OpenApiDocumentRefusal } from '@nx-archweave/template-engine';
import type { ToolTargetRefusal } from '../shared/tool-target.ts';
import { toolTargetRefusalLines } from '../shared/tool-target-report.ts';
import type { AiHostsRecordOutcome } from '../shared/toolkit-config-file.ts';

export type OpenApiInputKind = 'nest' | 'url' | 'file';

/** Why add-openapi left the workspace alone, on top of the app-picking refusals. */
export type OpenApiRefusal =
  | { reason: 'shared-types-disabled' }
  | { reason: 'no-shared-types'; root: string }
  /** Its package.json isn't a JSON object with a name. */
  | { reason: 'unreadable-shared-types-package'; path: string }
  /** The app's shared/api/generated holds files add-openapi didn't record writing: orval's clean
   * would delete them. */
  | { reason: 'existing-generated-folder'; folder: string }
  | { reason: 'tsconfig-paths-layout' }
  | { reason: 'unreadable-tsconfig' }
  | { reason: 'no-nest-app' }
  /** toolkit.config.json's api isn't `{ "root": <a folder inside the workspace> }`. */
  | { reason: 'invalid-api-record' }
  /** No Nest app at the root toolkit.config.json records. */
  | { reason: 'recorded-api-not-nest'; root: string }
  | { reason: 'no-file' }
  | { reason: 'file-not-found' }
  | { reason: 'file-refused'; refusal: OpenApiDocumentRefusal }
  /** Next.js: routes that catch what app/api/[[...path]] would. */
  | { reason: 'existing-api-route'; routes: string[] }
  /** toolkit.config.json records another input for this workspace's one snapshot. */
  | { reason: 'input-mismatch'; recorded: string; input: OpenApiInputKind };

/** One file add-openapi writes or touches. `kept`: a file that was already there, left as it is;
 * `not-wired`: a shape it doesn't edit — `lines` are what the user adds by hand. */
export interface OpenApiStep {
  file: string;
  outcome: 'created' | 'applied' | 'already-applied' | 'kept' | 'not-wired';
  reason?: string;
  lines?: string[];
}

/** One Nx target. `not-written`: the target is only reported (`lines`). */
export interface OpenApiTargetStep {
  project: string;
  target: string;
  outcome: 'added' | 'extended' | 'present' | 'conflict' | 'not-written';
  reason?: string;
  lines?: string[];
}

export interface AddOpenApiReport {
  dryRun: boolean;
  /** Set when nothing was written. */
  refusal: ToolTargetRefusal | OpenApiRefusal | null;
  project: string | null;
  framework: 'react-vite' | 'next' | null;
  input: OpenApiInputKind;
  sharedTypesProject: string | null;
  steps: OpenApiStep[];
  targets: OpenApiTargetStep[];
  dependencies: { added: MissingDependency[]; outdated: string[]; unrecognized: boolean } | null;
  /** pnpm: the build scripts recorded as not allowed in pnpm-workspace.yaml. */
  buildScripts: { recorded: string[]; unrecognized?: string } | null;
  installCommand: string | null;
  installAssumed?: true;
  record: AiHostsRecordOutcome | null;
  /** Problems the user has to see first (an unread global prefix). */
  warnings: string[];
  nextSteps: string[];
}

const FILE_REFUSALS: Record<OpenApiDocumentRefusal, string> = {
  yaml: 'it is YAML; add-openapi reads JSON only — convert it to JSON first',
  'swagger-2': 'it is a Swagger 2.0 document; add-openapi reads OpenAPI 3.0 and 3.1',
  'not-openapi-3': 'it is not an OpenAPI 3.0 or 3.1 document',
  'not-json': 'it is not JSON',
};

function refusalLines(refusal: ToolTargetRefusal | OpenApiRefusal): string[] {
  switch (refusal.reason) {
    case 'shared-types-disabled':
      return ['  sharedTypes is false in toolkit.config.json, so there is no shared-types lib for the generated types.', '  Remove that setting and run add-backend, then rerun add-openapi.'];
    case 'no-shared-types':
      return [`  No shared-types lib at ${refusal.root}. Run add-backend first: it creates the lib the generated types go into.`];
    case 'unreadable-shared-types-package':
      return [`  ${refusal.path} is not a JSON object with a "name", so the package the generated types are imported from is unknown. Fix it, then rerun.`];
    case 'existing-generated-folder':
      return [
        `  ${refusal.folder} already holds files. orval empties that folder every time it generates the client, so they would be lost.`,
        '  Move them out (or remove the folder), then rerun.',
      ];
    case 'tsconfig-paths-layout':
      return ['  This workspace links shared-types through tsconfig paths; add-openapi needs the workspace package layout (the generated types are imported as <pkg>/generated).'];
    case 'unreadable-tsconfig':
      return ['  tsconfig.base.json is not plain JSON, so the shared-types layout could not be read. Fix it, then rerun.'];
    case 'no-nest-app':
      return [
        '  --input=nest needs the Nest app add-backend wires (a src/main.ts using @nestjs/core, in a folder named api or the one add-backend --apiName recorded), and there is none.',
        '  For another backend, rerun with --input=url (fetched by the fetch-openapi target) or --input=file --file=<path>.',
      ];
    case 'invalid-api-record':
      return [
        "  toolkit.config.json's api.root isn't a folder inside this workspace (a relative path like apps/api, without . or .. segments).",
        "  Fix it, or rerun add-backend with --apiName=<the api's folder name> to record the api again.",
      ];
    case 'recorded-api-not-nest':
      return [
        `  toolkit.config.json records the api at ${refusal.root}, and there is no Nest app there (an application whose src/main.ts imports @nestjs/core).`,
        '  If the api moved, rerun add-backend with --apiName=<its folder name> to record it;',
        '  for another backend, rerun with --input=url (fetched by the fetch-openapi target) or --input=file --file=<path>.',
      ];
    case 'no-file':
      return ['  --input=file needs --file=<path to the OpenAPI JSON document>.'];
    case 'file-not-found':
      return ['  The --file path could not be read.'];
    case 'file-refused':
      return [`  The --file document was not copied: ${FILE_REFUSALS[refusal.refusal]}.`];
    case 'existing-api-route':
      return [
        '  These routes already answer what app/api/[[...path]] would; add-openapi doesn\'t overwrite them:',
        ...refusal.routes.map((route) => `    - ${route}`),
        '  Move or remove them, then rerun.',
      ];
    case 'input-mismatch':
      return [
        `  toolkit.config.json records --input=${refusal.recorded} for this workspace's OpenAPI document, and every app shares that one document.`,
        `  Rerun with --input=${refusal.recorded}, or change "openapi.input" in toolkit.config.json first.`,
      ];
    default:
      return toolTargetRefusalLines(refusal, 'add-openapi');
  }
}

function stepLines(step: OpenApiStep): string[] {
  switch (step.outcome) {
    case 'created':
      return [`  ${step.file}: created`];
    case 'applied':
      return [`  ${step.file}: updated${step.reason ? ` (${step.reason})` : ''}`];
    case 'already-applied':
      return [`  ${step.file}: already set up — no change`];
    case 'kept':
      return [`  ${step.file}: already there — kept as it is${step.reason ? `; ${step.reason}` : ''}`];
    case 'not-wired':
      return [`  ${step.file}: NOT changed — ${step.reason ?? 'a shape add-openapi does not edit'}.${(step.lines ?? []).length > 0 ? ' Add this yourself:' : ''}`, ...(step.lines ?? []).map((line) => `    ${line}`)];
  }
}

function targetLines(step: OpenApiTargetStep): string[] {
  const name = `${step.project}:${step.target}`;
  switch (step.outcome) {
    case 'added':
      return [`  ${name}: added`];
    case 'extended':
      return [`  ${name}: updated`];
    case 'present':
      return [`  ${name}: already set up — no change`];
    case 'conflict':
      return [`  ${name}: NOT changed — a target with that name is already there and isn't add-openapi's. Compare it with:`, ...(step.lines ?? []).map((line) => `    ${line}`)];
    case 'not-written':
      return [`  ${name}: NOT added — ${step.reason ?? ''}. Add it yourself:`, ...(step.lines ?? []).map((line) => `    ${line}`)];
  }
}

export function renderAddOpenApiReport(report: AddOpenApiReport): string {
  const lines: string[] = [];
  if (report.refusal !== null) {
    lines.push('add-openapi refused — nothing was written.');
    lines.push(...refusalLines(report.refusal));
    return lines.join('\n');
  }
  if (report.dryRun) lines.push('add-openapi dry-run — no files were written.');
  for (const warning of report.warnings) lines.push(`WARNING: ${warning}`);
  lines.push(`OpenAPI client for ${report.project} (${report.framework === 'next' ? 'Next.js' : 'React + Vite'}), --input=${report.input}:`);
  for (const step of report.steps) lines.push(...stepLines(step));
  if (report.targets.length > 0) {
    lines.push('Nx targets:');
    for (const step of report.targets) lines.push(...targetLines(step));
  }
  if (report.dependencies !== null) {
    if (report.dependencies.unrecognized) {
      lines.push('Dependencies: NOT added — the root package.json is not a JSON object.');
    } else if (report.dependencies.added.length > 0) {
      for (const field of ['dependencies', 'devDependencies'] as const) {
        const names = report.dependencies.added.filter((dependency) => dependency.field === field).map((dependency) => `${dependency.name}@${dependency.range}`);
        if (names.length > 0) lines.push(`Dependencies: added to package.json ${field}: ${names.join(', ')}`);
      }
      if (report.installCommand !== null) lines.push(`  Install them: ${report.installCommand}${report.installAssumed ? ` (${INSTALL_ASSUMES_PNPM})` : ''}`);
    } else {
      lines.push('Dependencies: already in package.json — no change');
    }
    for (const line of report.dependencies.outdated) lines.push(`  ${line}`);
  }
  if (report.buildScripts !== null) {
    if (report.buildScripts.unrecognized !== undefined) {
      lines.push(`pnpm-workspace.yaml: NOT changed — ${report.buildScripts.unrecognized}. Record these build scripts as not allowed yourself (allowBuilds): esbuild${report.input === 'nest' ? ', @scarf/scarf' : ''}`);
    } else if (report.buildScripts.recorded.length > 0) {
      lines.push(`pnpm-workspace.yaml: build scripts recorded as not allowed: ${report.buildScripts.recorded.join(', ')}`);
    }
  }
  switch (report.record) {
    case 'created':
    case 'updated':
      lines.push(`toolkit.config.json: recorded ${report.project} under openapi.projects (input ${report.input})`);
      break;
    case 'unchanged':
      lines.push(`toolkit.config.json: ${report.project} already recorded — no change`);
      break;
    case 'unrecognized':
      lines.push('toolkit.config.json: not recorded — the file is not a JSON object.');
      break;
    case null:
      break;
  }
  if (report.nextSteps.length > 0) {
    lines.push('Next:');
    for (const step of report.nextSteps) lines.push(`  ${step}`);
  }
  return lines.join('\n');
}
