import type { ToolkitPackageManager } from '@nx-archweave/shared';
import { type AllowPackageBuildsResult, denyUndecidedBuilds } from '../pnpm/allow-builds.ts';
import { belowLowerBound } from '../environment/lower-bound.ts';
import type { OpenApiInput } from './nx-targets.ts';

/** What add-openapi needs to know about a dependency (the templates' list). */
export interface OpenApiDependencySpec {
  name: string;
  field: 'dependencies' | 'devDependencies';
  range: string;
  inputs: readonly OpenApiInput['kind'][];
  buildScripts: readonly string[];
}

export interface MissingDependency {
  field: 'dependencies' | 'devDependencies';
  name: string;
  range: string;
}

const forInput = (input: OpenApiInput['kind'], dependencies: readonly OpenApiDependencySpec[]) =>
  dependencies.filter((dependency) => dependency.inputs.includes(input));

/** The dependencies to add: each one `declared` doesn't name already (the names in either field of
 * the root and the app's package.json), whatever range it has there. */
export function missingOpenApiDependencies(
  input: OpenApiInput['kind'],
  declared: Readonly<Record<string, unknown>>,
  dependencies: readonly OpenApiDependencySpec[],
): MissingDependency[] {
  return forInput(input, dependencies)
    .filter((dependency) => declared[dependency.name] === undefined)
    .map(({ field, name, range }) => ({ field, name, range }));
}

/**
 * The dependencies already there below their lower bound (the version add-openapi was checked
 * on). `found` is the installed version, or else the declared range, whose lowest version counts.
 * A spec with no version in it (`latest`, `*`, `workspace:*`) can't be compared and isn't reported.
 */
export function belowOpenApiMinimum(
  input: OpenApiInput['kind'],
  found: Readonly<Record<string, string | undefined>>,
  dependencies: readonly OpenApiDependencySpec[],
): { name: string; found: string }[] {
  return forInput(input, dependencies).flatMap((dependency) => {
    const spec = found[dependency.name];
    return spec !== undefined && belowLowerBound(spec, dependency.range) ? [{ name: dependency.name, found: spec }] : [];
  });
}

/** pnpm: the build scripts the input's dependencies bring in (orval's esbuild always, @nestjs/swagger's
 * @scarf/scarf with the Nest input) are recorded as not allowed where nothing decided them. npm, yarn
 * and bun don't stop on them, so nothing changes there. */
export function openApiBuildDecisions(
  pm: ToolkitPackageManager,
  workspaceYaml: string,
  input: OpenApiInput['kind'],
  dependencies: readonly OpenApiDependencySpec[],
  options: { pnpmMajor?: number } = {},
): AllowPackageBuildsResult | { status: 'not-pnpm' } {
  if (pm !== 'pnpm') return { status: 'not-pnpm' };
  return denyUndecidedBuilds(workspaceYaml, forInput(input, dependencies).flatMap((dependency) => [...dependency.buildScripts]), options);
}
