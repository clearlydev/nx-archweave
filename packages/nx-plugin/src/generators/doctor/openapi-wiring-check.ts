import { getProjects, type Tree } from '@nx/devkit';
import { posix } from 'node:path';
import { createDoctorCheck, type DoctorCheck } from '@nx-archweave/shared';
import {
  appendOrvalEntry,
  chainAppToGenerateApi,
  OPENAPI_WEBPACK_LINES,
  openApiTarget,
  orvalAppEntry,
  ORVAL_CONFIG_FILES,
  placeTarget,
  planGeneratedExport,
  readSharedTypesConfig,
  wireOpenApiWebpack,
} from '@nx-archweave/template-engine';
import { findNestApp, projectTargets, SNAPSHOT_FILE } from '../add-openapi/generator.ts';
import { readApiRecord } from '../shared/api-record.ts';
import { resolveToolTarget } from '../shared/tool-target.ts';
import { readToolkitConfig } from '../shared/toolkit-config-file.ts';

const readJson = (tree: Tree, path: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(tree.read(path, 'utf-8') ?? 'null');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/** The five pieces add-openapi wires, for each app toolkit.config.json records (openapi.projects):
 * the app's orval entry, the api's openapi target and webpack entry (--input=nest), shared-types'
 * ./generated export, and the app's build (and typecheck) waiting for ^generate-api. Each is told
 * the way add-openapi tells whether it is already there; nothing is written. */
export function buildOpenApiWiringCheck(tree: Tree): DoctorCheck {
  const base = { id: 'openapi-wiring', label: 'add-openapi wiring' } as const;
  const config = readToolkitConfig(tree);
  const section = config?.['openapi'];
  const record = typeof section === 'object' && section !== null ? (section as Record<string, unknown>) : null;
  const input = record?.['input'];
  const projects = Array.isArray(record?.['projects']) ? (record['projects'] as unknown[]).filter((name): name is string => typeof name === 'string') : [];
  if (typeof input !== 'string' || projects.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: 'add-openapi has not set up an app here — nothing to check', evidence: [] });
  }
  const evidence: string[] = [];
  const piece = (present: boolean, text: string) => evidence.push(present ? text : `missing: ${text}`);
  const sharedTypes = readSharedTypesConfig(config);
  const sharedTypesRoot = sharedTypes === false ? null : sharedTypes.path;
  const sharedTypesPackage = sharedTypesRoot === null ? null : readJson(tree, posix.join(sharedTypesRoot, 'package.json'))?.['name'];
  const known = getProjects(tree);

  for (const project of projects) {
    if (!known.has(project)) {
      evidence.push(`missing: ${project} (recorded in toolkit.config.json, no such project)`);
      continue;
    }
    const app = resolveToolTarget(tree, project);
    const configFile = ORVAL_CONFIG_FILES.find((name) => tree.exists(name));
    if (configFile === undefined) {
      evidence.push('missing: orval.config.mjs (no orval config)');
    } else if (app.kind === 'found' && sharedTypesRoot !== null && typeof sharedTypesPackage === 'string') {
      const tsconfig = ['tsconfig.app.json', 'tsconfig.json'].map((name) => posix.join(app.root, name)).find((path) => tree.exists(path)) ?? posix.join(app.root, 'tsconfig.json');
      const entry = orvalAppEntry({ name: project, sourceRoot: app.sourceRoot, tsconfig, sharedTypesPackage, sharedTypesRoot });
      const result = appendOrvalEntry(tree.read(configFile, 'utf-8') ?? '', project, entry);
      if (result.status === 'unrecognized') evidence.push(`${configFile}: can't tell whether it holds the ${project} entry (${result.reason})`);
      else piece(result.status !== 'applied', `${configFile}: the ${project} entry${result.status === 'name-taken' ? " (edited, not add-openapi's text)" : ''}`);
    }
    if (app.kind === 'found') {
      for (const { name, placement } of chainAppToGenerateApi(app.framework, projectTargets(tree, app.root)?.targets)) {
        if (placement.status === 'conflict') evidence.push(`${project}: can't read its ${name} target`);
        else piece(placement.status === 'present', `${project}: ${name} waits for ^generate-api`);
      }
    }
  }

  if (input === 'nest' && sharedTypesRoot !== null) {
    const apiRecord = readApiRecord(config);
    const api = apiRecord.kind === 'invalid' ? null : findNestApp(tree, apiRecord.kind === 'root' ? apiRecord.root : null);
    if (api === null) {
      evidence.push('missing: the Nest app --input=nest builds the document from (a folder named api, or the api.root add-backend recorded)');
    } else {
      const file = projectTargets(tree, api.root);
      const wanted = openApiTarget({ apiRoot: api.root, distDir: posix.join(api.root, 'dist'), snapshot: `${sharedTypesRoot}/${SNAPSHOT_FILE}` });
      piece(file !== null && placeTarget(file.targets['openapi'], wanted).status !== 'added', `${file?.path ?? posix.join(api.root, 'project.json')}: the openapi target`);
      const webpackPath = posix.join(api.root, 'webpack.config.js');
      const webpack = tree.read(webpackPath, 'utf-8');
      const wired = webpack === null ? null : wireOpenApiWebpack(webpack, OPENAPI_WEBPACK_LINES);
      if (wired?.status === 'unrecognized') evidence.push(`${webpackPath}: can't tell whether it builds openapi.ts (${wired.reason})`);
      else piece(wired?.status === 'already-applied', `${webpackPath}: the openapi entry`);
    }
  }

  if (sharedTypesRoot !== null) {
    const manifest = posix.join(sharedTypesRoot, 'package.json');
    piece(planGeneratedExport(readJson(tree, manifest)?.['exports']).status === 'present', `${manifest}: the ./generated export`);
  }

  const order = (line: string) => (line.includes('orval') ? 0 : line.includes(': the openapi target') ? 1 : line.includes('webpack') ? 2 : line.includes('./generated') ? 3 : 4);
  evidence.sort((a, b) => order(a.replace(/^missing: /, '')) - order(b.replace(/^missing: /, '')));
  const missing = evidence.filter((line) => line.startsWith('missing: ') || line.includes("can't"));
  if (missing.length === 0) {
    return createDoctorCheck({ ...base, status: 'pass', message: `the wiring add-openapi wrote is in place for ${projects.join(', ')}`, evidence });
  }
  const file = input === 'file' ? ' --file=<the OpenAPI JSON document>' : '';
  return createDoctorCheck({
    ...base,
    status: 'warning',
    message: missing.join('; '),
    evidence,
    suggestedAction: `Rerun nx g @clearlydev/nx-archweave:add-openapi --project=${projects[0]} --input=${input}${file} (try --dryRun first): it adds what is missing and leaves the rest.`,
  });
}
