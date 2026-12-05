// The shared-types probes of e2e-create.mjs, as functions so they can run against any workspace
// add-backend wired: the e2e calls them on the workspace it creates. Each check returns null when
// it holds, or { error, output } saying what went wrong.
//
// pnpm and bun link a workspace package only into the projects that declare it, so the frontend
// app and the api must declare shared-types; its entry must re-export without relative paths
// (Turbopack can't resolve a relative `.js` re-export); then a value and a type imported from it
// must build, typecheck and test — in a Next.js app too. A library tagged scope:backend that the
// frontend app declares must fail the app's lint when the app imports it.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf-8'));
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** npm and yarn 1 have no workspace: protocol; "*" resolves to the workspace package there. */
export function workspaceDependencySpec(pm, yarnClassic) {
  return pm === 'npm' || yarnClassic ? '*' : 'workspace:*';
}

/** Each app's package.json declares `packageName` as `spec` in its dependencies. */
export function checkSharedTypesDependency({ workspaceDir, appDirs, packageName, spec }) {
  for (const dir of appDirs) {
    const manifest = join(dir, 'package.json');
    const where = relative(workspaceDir, dir);
    if (!existsSync(manifest)) return { error: `${where} has no package.json to declare ${packageName} in` };
    const declared = readJson(manifest).dependencies?.[packageName];
    if (declared !== spec) return { error: `${where}/package.json declares ${packageName} as ${JSON.stringify(declared)}, expected "${spec}"` };
  }
  return null;
}

/** The shared-types entry re-exports through the package's own subpaths: no relative import in
 * src/index.ts, its eslint-disable comment first (Nx's module-boundaries rule reports a package
 * importing itself by name), and package.json exports list "./lib/*" for the lib files. */
export function checkSharedTypesEntry({ sharedTypesDir }) {
  const entry = readFileSync(join(sharedTypesDir, 'src', 'index.ts'), 'utf-8');
  if (/\b(?:from|import)\s*\(?\s*['"]\.{1,2}\//.test(entry)) return { error: 'src/index.ts re-exports by relative path', output: entry };
  if (!/^\/\*\s*eslint-disable\s+--/.test(entry)) return { error: 'src/index.ts does not open with its eslint-disable comment', output: entry };
  const exports = readJson(join(sharedTypesDir, 'package.json')).exports ?? {};
  if (!('./lib/*' in exports)) return { error: `package.json exports lack "./lib/*": ${JSON.stringify(Object.keys(exports))}` };
  return null;
}

/** Puts `line` first in a source file: Nx's React lint config makes import/first an error. */
function prependImport(file, line) {
  writeFileSync(file, `${line}\n${readFileSync(file, 'utf-8')}`);
}

function appendLine(file, line) {
  writeFileSync(file, `${readFileSync(file, 'utf-8')}\n${line}\n`);
}

/** A value export in shared-types, imported with a type into the api and the web app. Next.js gets
 * a route of its own (a page file may only export what Next.js reads), so next build compiles it. */
export function plantSharedTypesImports({ sharedTypesDir, packageName, apiDir, frontend, webDir }) {
  const apiTypes = join(sharedTypesDir, 'src', 'lib', 'api-types.ts');
  writeFileSync(apiTypes, `${readFileSync(apiTypes, 'utf-8')}export const SHARED_TYPES_PROBE = 'ok' as const;\n`);
  const valueAndType = `import { SHARED_TYPES_PROBE, type ApiHealthResponse } from '${packageName}';`;
  const usage = 'export const sharedTypesProbe: ApiHealthResponse = { status: SHARED_TYPES_PROBE };';
  for (const main of [join(apiDir, 'src', 'main.ts'), ...(frontend === 'react-vite' ? [join(webDir, 'src', 'main.tsx')] : [])]) {
    prependImport(main, valueAndType);
    appendLine(main, usage);
  }
  if (frontend === 'next') {
    const route = join(webDir, 'src', 'app', 'shared-types-probe');
    mkdirSync(route, { recursive: true });
    writeFileSync(
      join(route, 'page.tsx'),
      `${valueAndType}\n\nconst sharedTypesProbe: ApiHealthResponse = { status: SHARED_TYPES_PROBE };\n\nexport default function SharedTypesProbe() {\n  return <p>{sharedTypesProbe.status}</p>;\n}\n`,
    );
  }
}

/** A library tagged scope:backend, registered next to shared-types and declared by the frontend
 * app. A library, not the api app: Nx's boundary rule finds the project an import names through
 * the package's exports, and the api app has none, so the rule would not see an import of it. */
export function setUpBoundaryProbe({ workspaceDir, pm, webDir, packageName, spec }) {
  const probeDir = join(workspaceDir, 'libs', 'backend-probe');
  mkdirSync(join(probeDir, 'src'), { recursive: true });
  writeJson(join(probeDir, 'package.json'), {
    name: packageName,
    version: '0.0.1',
    private: true,
    type: 'module',
    exports: { '.': { types: './src/index.ts', import: './src/index.ts', default: './src/index.ts' } },
    nx: { projectType: 'library', tags: ['scope:backend'], targets: {} },
  });
  writeFileSync(join(probeDir, 'src', 'index.ts'), 'export const BACKEND_PROBE = 1;\n');
  if (pm === 'pnpm') {
    const yamlPath = join(workspaceDir, 'pnpm-workspace.yaml');
    const yaml = readFileSync(yamlPath, 'utf-8');
    const updated = yaml.replace(/^(\s*-\s*)(['"]?)libs\/shared-types\2\s*$/m, (line, dash, quote) => `${line}\n${dash}${quote}libs/backend-probe${quote}`);
    if (!updated.includes('libs/backend-probe')) return { error: 'could not register libs/backend-probe next to libs/shared-types', output: yaml };
    writeFileSync(yamlPath, updated);
  } else {
    const rootManifest = readJson(join(workspaceDir, 'package.json'));
    if (Array.isArray(rootManifest.workspaces)) rootManifest.workspaces.push('libs/backend-probe');
    else rootManifest.workspaces.packages.push('libs/backend-probe');
    writeJson(join(workspaceDir, 'package.json'), rootManifest);
  }
  const appManifest = readJson(join(webDir, 'package.json'));
  appManifest.dependencies = { ...appManifest.dependencies, [packageName]: spec };
  writeJson(join(webDir, 'package.json'), appManifest);
  return null;
}

/** Writes an import of the probe library into the frontend app, runs `lint` (the app's lint,
 * uncached) and removes the file again. Holds when lint fails with the boundary rule's message. */
export function checkBoundaryViolation({ webDir, packageName, lint }) {
  const probeFile = join(webDir, 'src', 'boundary-probe.ts');
  writeFileSync(probeFile, `import { BACKEND_PROBE } from '${packageName}';\nexport const boundaryProbe = BACKEND_PROBE;\n`);
  try {
    const { status, output } = lint();
    if (status === 0) return { error: `lint passed with the app importing ${packageName} (scope:backend)`, output };
    if (!output.includes('can not depend on libs tagged with "scope:backend"')) return { error: "lint failed, but not with the boundary rule's message", output };
    return null;
  } finally {
    rmSync(probeFile, { force: true });
  }
}
