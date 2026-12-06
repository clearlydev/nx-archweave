/** A dependency add-openapi adds to the root package.json, for the inputs that need it. */
export interface OpenApiDependency {
  name: string;
  field: 'dependencies' | 'devDependencies';
  /** The lower bound is the version add-openapi was checked on. */
  range: string;
  inputs: readonly ('nest' | 'url' | 'file')[];
  /** Build scripts the package brings in that pnpm stops on when nothing decided them. */
  buildScripts: readonly string[];
  /** What was checked on the lower bound, said when an older one is installed. */
  checked: string;
}

/**
 * Measured on Nx 24.1.0. orval's esbuild is only an install script (its binary comes from
 * @esbuild/<platform>), and @scarf/scarf under @nestjs/swagger only reports the install, so pnpm
 * records both as not allowed where nothing decided them.
 */
export const OPENAPI_DEPENDENCIES: readonly OpenApiDependency[] = [
  {
    name: 'orval',
    field: 'devDependencies',
    range: '^8.51.0',
    inputs: ['nest', 'url', 'file'],
    buildScripts: ['esbuild'],
    checked: "schemas mode 'single', importPath, clean and the file extensions orval takes from tsconfig were checked on 8.51.0",
  },
  {
    name: '@tanstack/react-query',
    field: 'dependencies',
    range: '^5.108.4',
    inputs: ['nest', 'url', 'file'],
    buildScripts: [],
    checked: 'the client orval generates (useQuery and useMutation with a QueryClient, DataTag with the error type) was checked on 5.108.4',
  },
  {
    name: '@nestjs/swagger',
    field: 'dependencies',
    range: '^12.1.3',
    inputs: ['nest'],
    buildScripts: ['@scarf/scarf'],
    checked: "openapi.ts and the Swagger CLI plugin were checked on 12.1.3 with Nest 12.6.3, and CI compares the document they write",
  },
];

/** The report line for a dependency installed (or declared) below its lower bound. The generator
 * doesn't change versions. */
export function outdatedDependencyLine(dependency: OpenApiDependency, found: string, raiseCommand: string): string {
  return `${dependency.name} ${found} is older than add-openapi needs (${dependency.range}): ${dependency.checked}. Nothing was changed; raise it with: ${raiseCommand}`;
}
