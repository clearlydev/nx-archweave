// The add-openapi probes of e2e-create.mjs, as functions so they can run against any workspace:
// the e2e calls them on the workspace it creates. Each check returns null when it holds, or
// { error, output } saying what went wrong.
//
// add-openapi writes the client but leaves main.tsx / the root layout to the user (its report gives
// the two lines): the probe wraps the app in QueryProvider the way the report says, and plants a
// component that uses the generated client, so the build, typecheck and lint that follow cover it.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const readJson = (file) => JSON.parse(readFileSync(file, 'utf-8'));

/** The command after "Install them: " in add-openapi's report, split for spawnSync, or null. */
export function installCommandFrom(report) {
  const line = /Install them: (.+?)(?: \(|$)/m.exec(report)?.[1];
  return line === undefined ? null : line.trim().split(/\s+/);
}

/** Wraps the app in QueryProvider as add-openapi's report says: main.tsx (React + Vite) or the
 * root layout (Next.js). */
export function wrapQueryProvider({ webDir, frontend }) {
  const file = frontend === 'next' ? join(webDir, 'src', 'app', 'layout.tsx') : join(webDir, 'src', 'main.tsx');
  const text = readFileSync(file, 'utf-8');
  const next =
    frontend === 'next'
      ? text.replace(/^(import [^\n]*\n)/m, "$1import { QueryProvider } from './providers';\n").replace(/<body>\{children\}<\/body>/, '<body>\n        <QueryProvider>{children}</QueryProvider>\n      </body>')
      : text.replace(/^(import App from [^\n]*\n)/m, "$1import { QueryProvider } from './app/providers/query-provider';\n").replace(/<App \/>/, '<QueryProvider>\n      <App />\n    </QueryProvider>');
  if (next === text || !next.includes('<QueryProvider>')) return { error: `${relative(webDir, file)} isn't the shape the probe wraps`, output: text };
  writeFileSync(file, next);
  return null;
}

/** A component that calls the generated client through shared/api's public API: GET /api of
 * Nx's Nest template (appGetData), or GET /api/posts of the file-input fixture (postsList). */
export function plantOpenApiClient({ webDir, frontend, input }) {
  const [hook, fn] = input === 'file' ? ['usePostsList', 'postsList'] : ['useAppGetData', 'appGetData'];
  if (frontend === 'next') {
    const dir = join(webDir, 'src', 'app', 'openapi-probe');
    mkdirSync(dir, { recursive: true });
    // the server render calls the API at request time, never while next build prerenders
    writeFileSync(
      join(dir, 'page.tsx'),
      `import { ${fn} } from '@/shared/api';\nimport { ClientProbe } from './client-probe';\n\nexport const dynamic = 'force-dynamic';\n\nexport default async function Page() {\n  const result = await ${fn}();\n  return (\n    <main>\n      <p>{JSON.stringify(result.data)}</p>\n      <ClientProbe />\n    </main>\n  );\n}\n`,
    );
    writeFileSync(join(dir, 'client-probe.tsx'), `'use client';\nimport { ${hook} } from '@/shared/api';\n\nexport function ClientProbe() {\n  const { status } = ${hook}();\n  return <p>{status}</p>;\n}\n`);
    return;
  }
  writeFileSync(join(webDir, 'src', 'app', 'openapi-probe.tsx'), `import { ${hook} } from '../shared/api';\n\nexport function OpenApiProbe() {\n  const { status } = ${hook}();\n  return <p>{status}</p>;\n}\n`);
}

/** Nx targets of the project whose root is `dir`: project.json `targets`, else package.json `nx.targets`. */
function targetsOf(dir) {
  if (existsSync(join(dir, 'project.json'))) return readJson(join(dir, 'project.json')).targets ?? {};
  return readJson(join(dir, 'package.json')).nx?.targets ?? {};
}

/** What add-openapi wrote: the orval config with the app's entry, shared-types' generate-api (and
 * fetch-openapi for url), the api's openapi target and openapi.ts for nest, the app's client files,
 * and toolkit.config.json's record — never a URL or a file path. */
export function checkOpenApiWiring({ workspaceDir, webDir, apiDir, sharedTypesDir, frontend, input, project }) {
  const orval = join(workspaceDir, 'orval.config.mjs');
  if (!existsSync(orval) || !readFileSync(orval, 'utf-8').includes(`'${project}': {`)) return { error: `orval.config.mjs has no entry for ${project}` };
  const sharedTargets = targetsOf(sharedTypesDir);
  if (!sharedTargets['generate-api']?.command?.startsWith('orval --config')) return { error: "shared-types has no add-openapi generate-api target", output: JSON.stringify(sharedTargets, null, 2) };
  if ((input === 'url') !== (sharedTargets['fetch-openapi'] !== undefined)) return { error: `fetch-openapi ${input === 'url' ? 'is missing' : 'is there'} for --input=${input}` };
  if (input === 'nest') {
    if (!existsSync(join(apiDir, 'src', 'openapi.ts'))) return { error: 'apps/api/src/openapi.ts is missing' };
    if (targetsOf(apiDir).openapi === undefined) return { error: "the api has no openapi target" };
  }
  const client = frontend === 'next' ? ['src/shared/api/fetcher.ts', 'src/shared/api/index.ts', 'src/shared/proxy/proxy.ts', 'src/app/api/[[...path]]/route.ts', 'src/app/providers.tsx'] : ['src/shared/api/fetcher.ts', 'src/shared/api/index.ts', 'src/app/providers/query-provider.tsx'];
  for (const file of client) if (!existsSync(join(webDir, file))) return { error: `${relative(workspaceDir, join(webDir, file))} is missing` };
  const record = readJson(join(workspaceDir, 'toolkit.config.json')).openapi;
  if (record?.input !== input || !record.projects?.includes(project)) return { error: 'toolkit.config.json does not record the app and the input', output: JSON.stringify(record) };
  if (/https?:\/\/|[\\/](?:tmp|var|Users|home)[\\/]/.test(JSON.stringify(record))) return { error: 'toolkit.config.json records an address or a path', output: JSON.stringify(record) };
  return null;
}

/** A digest of what generate-api writes: shared-types' src/generated.ts and the app's generated folder. */
export function generatedDigest({ webDir, sharedTypesDir }) {
  const hash = createHash('sha256');
  const files = [join(sharedTypesDir, 'src', 'generated.ts')];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(join(webDir, 'src', 'shared', 'api', 'generated'));
  for (const file of files) hash.update(file).update(existsSync(file) ? readFileSync(file) : 'missing');
  return { digest: hash.digest('hex'), files: files.length };
}
