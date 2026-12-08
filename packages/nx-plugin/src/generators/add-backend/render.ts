import { packageManagerCommands, type SupportedPackageManager } from '@nx-archweave/template-engine';
export interface TagResult {
  project: string;
  action: 'added' | 'present';
}

export interface AddBackendReport {
  backend: 'express' | 'nest';
  apiName: string;
  refused?:
    | 'missing-api-project'
    | 'api-elsewhere'
    | 'ambiguous-frontend'
    | 'no-frontend'
    | 'frontend-not-found'
    | 'invalid-project-json'
    /** toolkit.config.json's api isn't `{ "root": <a folder inside the workspace> }`. */
    | 'invalid-api-record'
    /** No application at the root toolkit.config.json records (`apiRoot`). */
    | 'recorded-api-missing';
  apiRoot?: string;
  /** Copy-paste official commands (only on the missing-api-project refusal). */
  commands?: string[];
  /** The express range the refusal's commands declare first (express backend, express
   * not yet declared, the installed @nx/react peers on express). */
  expressRange?: string;
  frontendCandidates?: string[];
  /** Backend apps outside the api folder (only on the api-elsewhere refusal). */
  backendApps?: { project: string; root: string }[];
  frontendProject?: string;
  /** project.json paths that failed to read/parse (invalid-project-json refusal). */
  invalidProjects?: string[];
  /** `disabled`: toolkit.config.json says `sharedTypes: false`. */
  sharedTypes: 'created' | 'skipped' | 'disabled';
  tags: TagResult[];
  /** Workspace registration of libs/shared-types (pnpm-workspace.yaml or
   * package.json workspaces, per the detected package manager). */
  workspaceGlob?: 'added' | 'present' | 'unrecognized';
  /** Detected package manager — drives command rendering only. */
  packageManager?: SupportedPackageManager;
  /** Present only when the package manager was a blind pnpm fallback. */
  packageManagerNote?: string;
  /** toolkit.config.json backend persistence (doctor's gate). */
  config?: 'created' | 'updated' | 'unchanged';
  /** toolkit.config.json's api.root: the folder of the api this run wired (`previous`: the root it
   * replaced). Absent when the file can't be read as an object. */
  apiRecord?: { root: string; action: 'added' | 'updated' | 'present'; previous?: string };
  tsconfigPaths: 'added' | 'present' | 'workspace-link' | 'unrecognized' | 'none';
  eslint: 'applied' | 'already-applied' | 'snippet-only' | 'degraded-unrecognized';
  snippet?: string;
  sharedTypesPackage?: string;
  /** Where the shared-types lib lives (`libs/shared-types` unless configured). */
  sharedTypesRoot?: string;
  /** The shared-types dependency in each wired app's package.json — only where the workspace
   * link is the wiring. */
  sharedTypesDependencies?: { project: string; file: string; action: 'added' | 'present' | 'no-package-json' }[];
  /** The version spec those dependencies take (`workspace:*`, or `*` with npm and yarn 1). */
  sharedTypesDependencySpec?: string;
  /** The install to run, when the registration or a dependency changed. */
  installCommand?: string;
  /** The shared-types entry: `subpath` (written so), `relative` (tsconfig paths link the lib, or
   * tsconfig.base.json is unreadable — `sharedTypesLayout` says which), `converted` (a 0.7 entry
   * rewritten), `present` (already without relative imports), `manual` (edited or missing — never
   * written; `sharedTypesEntryFix` is the entry as it should read and the exports to add),
   * `legacy` (a project.json-only lib, left alone). */
  sharedTypesEntry?: 'subpath' | 'relative' | 'converted' | 'present' | 'manual' | 'legacy';
  sharedTypesLayout?: 'tsconfig-paths' | 'unreadable';
  sharedTypesEntryFix?: { missing: boolean; index: string; exportsToAdd: Record<string, unknown> };
  /** The root ESLint config doesn't load @nx/eslint-plugin, so the entry's disable comment is unused. */
  eslintWithoutNxPlugin?: true;
}

/** Section body, no header — init prints its own `## add-backend` title and
 * dry-run marker, so the body must not repeat them. */
export function renderAddBackendBody(report: AddBackendReport): string {
  const lines: string[] = [];

  if (report.refused === 'no-frontend') {
    lines.push(`Refused: no frontend application and no "${report.apiName}" app found in this workspace.`);
    lines.push('  add-backend wires a backend app — beside a frontend, or on its own in a backend-only');
    lines.push(`  workspace (create one with: npx create-nx-workspace --preset=${report.backend} --appName=${report.apiName}).`);
    lines.push('  If the backend app has another name, pass --apiName=<its directory name>.');
    return lines.join('\n');
  }

  if (report.refused === 'invalid-api-record') {
    lines.push("Refused: toolkit.config.json's api.root isn't a folder inside this workspace (a relative path like apps/api, without . or .. segments).");
    lines.push("  Nothing was written. Fix it, or pass --apiName=<the api's folder name> to record the api again.");
    return lines.join('\n');
  }

  if (report.refused === 'recorded-api-missing') {
    lines.push(`Refused: toolkit.config.json records the api at ${report.apiRoot}, and there is no application there.`);
    lines.push('  Nothing was written. If the api moved, pass --apiName=<its folder name> to record it again.');
    return lines.join('\n');
  }

  if (report.refused === 'frontend-not-found') {
    lines.push(`Refused: --frontendProject "${report.frontendProject}" does not match any project.`);
    lines.push('  Nothing was written. Check the name with `nx show projects`.');
    return lines.join('\n');
  }

  if (report.refused === 'api-elsewhere') {
    const apps = report.backendApps ?? [];
    lines.push(`Refused: no "${report.apiName}" app found, but ${apps.length === 1 ? 'a backend app is' : 'backend apps are'} in another folder:`);
    for (const app of apps) lines.push(`  - ${app.project} (${app.root})`);
    const folder = (apps[0]?.root ?? '').split('/').pop();
    lines.push(`  Nothing was written. To wire ${apps.length === 1 ? 'it' : 'one'}, run add-backend with --apiName=<its folder name>${apps.length === 1 ? ` (--apiName=${folder})` : ''}.`);
    return lines.join('\n');
  }

  if (report.refused === 'ambiguous-frontend') {
    lines.push('Refused: multiple frontend applications found — add-backend will not guess:');
    for (const name of report.frontendCandidates ?? []) lines.push(`  - ${name}`);
    lines.push('  Nothing was written. Re-run with --frontendProject=<name> to pick one.');
    return lines.join('\n');
  }

  if (report.refused === 'invalid-project-json') {
    lines.push('Refused: a project.json this run must update could not be parsed:');
    for (const path of report.invalidProjects ?? []) lines.push(`  - ${path}`);
    lines.push('  Nothing was written — fix the JSON, then re-run add-backend.');
    return lines.join('\n');
  }

  if (report.refused === 'missing-api-project') {
    lines.push(`Refused: no "${report.apiName}" application project found.`);
    lines.push('  Create it with the official commands first (copy-paste, names already filled in),');
    lines.push('  then re-run add-backend to wire it up:');
    lines.push('');
    for (const command of report.commands ?? []) lines.push(`    ${command}`);
    if (report.packageManagerNote !== undefined) lines.push(`  note: ${report.packageManagerNote}`);
    if (report.expressRange !== undefined) {
      lines.push('');
      lines.push(`  The express line declares express@${report.expressRange}, the range this workspace's @nx/react supports —`);
      lines.push('  the official generator then keeps it instead of adding express 5, which npm rejects as a peer conflict.');
    }
    return lines.join('\n');
  }

  if (report.packageManagerNote !== undefined) lines.push(`  note: ${report.packageManagerNote}`);
  lines.push(`  frontend project: ${report.frontendProject ?? 'none (backend-only workspace)'}`);
  const libPath = report.sharedTypesRoot ?? 'libs/shared-types';
  lines.push(
    report.sharedTypes === 'created'
      ? `  ${libPath}: created (import it as ${report.sharedTypesPackage})`
      : report.sharedTypes === 'disabled'
        ? '  shared-types lib: none (sharedTypes: false in toolkit.config.json)'
        : `  ${libPath}: already exists — skipped`,
  );
  if (report.sharedTypesEntry !== undefined) {
    const entry = `${libPath}/src/index.ts`;
    lines.push(
      {
        subpath: `  ${entry}: re-exports through package subpaths, so Next.js apps can import its values — give each new lib file a line: export * from '${report.sharedTypesPackage}/lib/<file>'`,
        relative:
          report.sharedTypesLayout === 'unreadable'
            ? `  ${entry}: relative re-export kept — tsconfig.base.json isn't plain JSON (comments or trailing commas?), so add-backend can't tell how the lib is linked`
            : `  ${entry}: relative re-export — tsconfig paths link the lib, and the package's own subpaths aren't in that alias, so importing a value into a Next.js app isn't supported here`,
        converted: `  ${entry}: rewritten to re-export through package subpaths (it was the 0.7 template) — package.json exports gained ./lib/*`,
        present: `  ${entry}: re-exports without relative imports — left as is`,
        manual: report.sharedTypesEntryFix?.missing
          ? `  ${entry}: not found — create it with:`
          : `  ${entry}: not the 0.7 template — left as is. To let Next.js apps import its values, make it read:`,
        legacy: `  ${libPath}: a project.json library with no package.json (an older shape) — its entry is left as is`,
      }[report.sharedTypesEntry],
    );
    const fix = report.sharedTypesEntryFix;
    if (report.sharedTypesEntry === 'manual' && fix !== undefined) {
      for (const line of fix.index.replace(/\n$/, '').split('\n')) lines.push(`      ${line}`);
      const added = Object.entries(fix.exportsToAdd);
      if (added.length > 0) {
        lines.push(`    and add to ${libPath}/package.json "exports":`);
        for (const [key, value] of added) lines.push(`      "${key}": ${JSON.stringify(value)}`);
      }
    }
    if (report.eslintWithoutNxPlugin) {
      lines.push(
        "  note: the root ESLint config doesn't load @nx/eslint-plugin, so ESLint reports the entry's eslint-disable comment as unused — a warning, which fails a lint run with --max-warnings=0",
      );
    }
  }
  if (report.config !== undefined && report.config !== 'unchanged') {
    lines.push(`  toolkit.config.json: backend "${report.backend}" recorded (${report.config}) — doctor's backend checks now run`);
  }
  if (report.apiRecord?.action === 'added') {
    lines.push(`  toolkit.config.json: api "${report.apiRecord.root}" recorded — add-backend and add-openapi use this app from now on`);
  } else if (report.apiRecord?.action === 'updated') {
    lines.push(
      report.apiRecord.previous === undefined
        ? `  toolkit.config.json: api recorded as "${report.apiRecord.root}" (the value there wasn't a folder inside the workspace)`
        : `  toolkit.config.json: api changed from "${report.apiRecord.previous}" to "${report.apiRecord.root}"`,
    );
  }
  if (report.workspaceGlob !== undefined) {
    const pmName = report.packageManager ?? 'pnpm';
    const registry = packageManagerCommands(pmName).workspaceRegistration;
    lines.push(
      {
        added: `  ${registry}: '${libPath}' registered`,
        present: `  ${registry}: already covers ${libPath}`,
        unrecognized:
          // an integrated layout lists no workspace packages: the paths alias below links it
          report.tsconfigPaths === 'added' || report.tsconfigPaths === 'present'
            ? `  ${registry}: no workspace package list (integrated layout) — the tsconfig paths alias links ${libPath}`
            : `  ${registry}: shape not recognized — add '${libPath}' to its workspace list yourself`,
      }[report.workspaceGlob],
    );
  }
  if (report.sharedTypesDependencies !== undefined) {
    const dependency = `dependency ${report.sharedTypesPackage} ("${report.sharedTypesDependencySpec}")`;
    const filesWith = (action: 'added' | 'present'): string =>
      (report.sharedTypesDependencies ?? []).filter((entry) => entry.action === action).map((entry) => entry.file).join(', ');
    if (filesWith('added') !== '') lines.push(`  ${dependency}: added to ${filesWith('added')}`);
    if (filesWith('present') !== '') lines.push(`  ${dependency}: already declared in ${filesWith('present')}`);
    for (const entry of report.sharedTypesDependencies.filter(({ action }) => action === 'no-package-json')) {
      lines.push(
        `  dependency ${report.sharedTypesPackage}: ${entry.project} has no package.json — add "${report.sharedTypesPackage}": "${report.sharedTypesDependencySpec}" to its dependencies yourself`,
      );
    }
  }
  if (report.installCommand !== undefined) lines.push(`  link it: run \`${report.installCommand}\``);
  for (const tag of report.tags) {
    lines.push(`  tag ${tag.project}: ${tag.action === 'added' ? 'added' : 'already present'}`);
  }
  lines.push(
    {
      added: `  tsconfig.base.json paths: ${report.sharedTypesPackage} added (a classic or integrated setup — libs resolve through paths)`,
      present: '  tsconfig.base.json paths: already wired',
      'workspace-link': '  tsconfig paths: not needed — the workspace package link is the wiring',
      unrecognized: '  tsconfig.base.json: could not be parsed — left untouched',
      none: '  tsconfig paths: nothing to wire (no shared-types lib)',
    }[report.tsconfigPaths],
  );

  switch (report.eslint) {
    case 'applied':
      lines.push('  ESLint boundaries: cross-side deny rules written (existing imports stay allowed)');
      break;
    case 'already-applied':
      lines.push('  ESLint boundaries: already enforced — no change');
      break;
    case 'degraded-unrecognized':
      lines.push('  ESLint boundaries: your config was NOT recognized — left untouched.');
      lines.push('  Merge this yourself (then boundaries are actually enforced):');
      break;
    case 'snippet-only':
      lines.push('  ESLint boundaries: report-only (pass --applyEslint to write them).');
      lines.push('  Paste-ready snippet:');
      break;
  }
  if (report.snippet) {
    lines.push('');
    lines.push(report.snippet);
  }

  return lines.join('\n');
}

/** Standalone rendering (the add-backend generator's own console output). */
export function renderAddBackendReport(report: AddBackendReport, dryRun: boolean): string {
  return [`add-backend (${report.backend})${dryRun ? ' — dry run' : ''}`, '', renderAddBackendBody(report)].join('\n');
}
