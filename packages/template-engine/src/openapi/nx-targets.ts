/** The parts of an Nx target add-openapi writes or reads. */
export interface NxTarget {
  command?: string;
  executor?: string;
  options?: Record<string, unknown>;
  dependsOn?: unknown[];
  inputs?: unknown[];
  outputs?: string[];
  cache?: boolean;
  [key: string]: unknown;
}

export type TargetPlacement =
  | { status: 'added' | 'extended'; target: NxTarget }
  | { status: 'present' }
  /** A target by that name that add-openapi didn't write: left alone and reported. */
  | { status: 'conflict'; existing: unknown };

/** Where the OpenAPI document comes from: built from the Nest app, or a snapshot file the user
 * refreshes (fetch-openapi for `url`, a copy for `file`). */
export type OpenApiInput = { kind: 'nest'; apiProject: string } | { kind: 'url' } | { kind: 'file' };

const WORKSPACE = '{workspaceRoot}';
const inWorkspace = (path: string): string => `${WORKSPACE}/${path}`;

/** The Nest app's `openapi` target: runs the built openapi.js, which writes the snapshot. */
export function openApiTarget(options: { apiRoot: string; distDir: string; snapshot: string }): NxTarget {
  return {
    command: `node ${options.distDir}/openapi.js ${options.snapshot}`,
    options: { cwd: WORKSPACE },
    dependsOn: ['build'],
    inputs: ['default', '^default'],
    outputs: [inWorkspace(options.snapshot)],
    cache: true,
  };
}

/**
 * shared-types' `generate-api` target: runs the whole orval config. With a Nest app it depends on
 * the app's `openapi` target and hashes the document that task wrote (dependentTasksOutputFiles —
 * a plain file input would be hashed before the document is rebuilt); otherwise it hashes the
 * snapshot file. Each app adds its fetch wrapper (orval's mutator) as an input and its generated
 * folder as an output.
 */
export function generateApiTarget(options: { input: OpenApiInput; configFile: string; sharedTypesRoot: string; apps: { sourceRoot: string }[] }): NxTarget {
  const nest = options.input.kind === 'nest';
  return {
    command: `orval --config ${options.configFile}`,
    options: { cwd: WORKSPACE },
    ...(options.input.kind === 'nest' ? { dependsOn: [{ projects: [options.input.apiProject], target: 'openapi' }] } : {}),
    inputs: [
      nest ? { dependentTasksOutputFiles: '**/api.json' } : inWorkspace(`${options.sharedTypesRoot}/openapi/api.json`),
      inWorkspace(options.configFile),
      ...options.apps.map((app) => inWorkspace(`${app.sourceRoot}/shared/api/fetcher.ts`)),
      { externalDependencies: ['orval'] },
    ],
    outputs: [inWorkspace(`${options.sharedTypesRoot}/src/generated.ts`), ...options.apps.map((app) => inWorkspace(`${app.sourceRoot}/shared/api/generated`))],
    cache: true,
  };
}

/** shared-types' `fetch-openapi` target (`--input=url`). The address comes from OPENAPI_URL when
 * it runs, never from the target; the answer changes without any file changing, so no cache. */
export function fetchOpenApiTarget(snapshot: string): NxTarget {
  return { command: `node tools/fetch-openapi.mjs ${snapshot}`, options: { cwd: WORKSPACE }, cache: false };
}

const isTarget = (value: unknown): value is NxTarget => typeof value === 'object' && value !== null && !Array.isArray(value);
const key = (value: unknown): string => JSON.stringify(value);
const union = (existing: unknown[] = [], wanted: unknown[] = []): unknown[] => {
  const seen = new Set(existing.map(key));
  return [...existing, ...wanted.filter((item) => !seen.has(key(item)))];
};

/**
 * Puts `wanted` under its name. Missing → added. A target with the same command, options,
 * dependsOn and cache is ours: its inputs and outputs gain what `wanted` adds (a second app), or
 * nothing changes. Anything else is someone else's target: left alone.
 */
export function placeTarget(existing: unknown, wanted: NxTarget): TargetPlacement {
  if (existing === undefined) return { status: 'added', target: wanted };
  if (!isTarget(existing)) return { status: 'conflict', existing };
  const same = (field: keyof NxTarget): boolean => key(existing[field]) === key(wanted[field]);
  if (!same('command') || !same('options') || !same('dependsOn') || !same('cache')) return { status: 'conflict', existing };
  const inputs = union(existing.inputs, wanted.inputs);
  const outputs = union(existing.outputs, wanted.outputs) as string[];
  if (inputs.length === (existing.inputs ?? []).length && outputs.length === (existing.outputs ?? []).length) return { status: 'present' };
  return { status: 'extended', target: { ...existing, inputs, outputs } };
}

export type AppFramework = 'react-vite' | 'next';
export type ChainedTarget = 'build' | 'typecheck';

/** The targets Nx's plugins infer for each app: Next.js has no inferred typecheck (next build checks types). */
const INFERRED: Record<AppFramework, readonly ChainedTarget[]> = { 'react-vite': ['build', 'typecheck'], next: ['build'] };

/**
 * Makes an app's `build` and `typecheck` wait for shared-types' generate-api (`^generate-api`).
 * `targets` are the ones the project spells out (the generator's tree, not the project graph).
 * A spelled-out target gets the entry after its own dependsOn; one without dependsOn, and a target
 * only a plugin infers, get `['...', '^generate-api']` — Nx puts the inferred dependsOn where `'...'`
 * stands. A target neither spelled out nor inferred for the framework isn't created.
 */
export function chainAppToGenerateApi(framework: AppFramework, targets: Record<string, unknown> | undefined): { name: ChainedTarget; placement: TargetPlacement }[] {
  const chained: { name: ChainedTarget; placement: TargetPlacement }[] = [];
  for (const name of ['build', 'typecheck'] as const) {
    const existing = targets?.[name];
    if (existing === undefined && !INFERRED[framework].includes(name)) continue;
    chained.push({ name, placement: chainTarget(existing) });
  }
  return chained;
}

function chainTarget(existing: unknown): TargetPlacement {
  const entry = '^generate-api';
  if (existing === undefined) return { status: 'added', target: { dependsOn: ['...', entry] } };
  if (!isTarget(existing)) return { status: 'conflict', existing };
  if (existing.dependsOn === undefined) return { status: 'extended', target: { ...existing, dependsOn: ['...', entry] } };
  if (!Array.isArray(existing.dependsOn)) return { status: 'conflict', existing };
  if (existing.dependsOn.includes(entry)) return { status: 'present' };
  return { status: 'extended', target: { ...existing, dependsOn: [...existing.dependsOn, entry] } };
}
