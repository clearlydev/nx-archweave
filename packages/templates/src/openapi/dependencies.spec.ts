import { OPENAPI_DEPENDENCIES, outdatedDependencyLine } from './dependencies.ts';

describe('add-openapi dependencies', () => {
  it('pins the measured versions as lower bounds, per input, with the build scripts each brings', () => {
    expect(OPENAPI_DEPENDENCIES.map(({ name, field, range, inputs, buildScripts }) => ({ name, field, range, inputs, buildScripts }))).toEqual([
      { name: 'orval', field: 'devDependencies', range: '^8.51.0', inputs: ['nest', 'url', 'file'], buildScripts: ['esbuild'] },
      { name: '@tanstack/react-query', field: 'dependencies', range: '^5.108.4', inputs: ['nest', 'url', 'file'], buildScripts: [] },
      { name: '@nestjs/swagger', field: 'dependencies', range: '^12.1.3', inputs: ['nest'], buildScripts: ['@scarf/scarf'] },
    ]);
  });

  it('says what is below the checked version, why it matters and how to raise it', () => {
    const orval = OPENAPI_DEPENDENCIES[0];
    expect(outdatedDependencyLine(orval, '8.20.0', 'pnpm add -D -w orval@^8.51.0')).toBe(
      "orval 8.20.0 is older than add-openapi needs (^8.51.0): schemas mode 'single', importPath, clean and the file extensions orval takes from tsconfig were checked on 8.51.0. Nothing was changed; raise it with: pnpm add -D -w orval@^8.51.0",
    );
  });
});
