import { belowOpenApiMinimum, missingOpenApiDependencies, openApiBuildDecisions } from './dependencies.ts';

const DEPENDENCIES = [
  { name: 'orval', field: 'devDependencies', range: '^8.51.0', inputs: ['nest', 'url', 'file'], buildScripts: ['esbuild'] },
  { name: '@tanstack/react-query', field: 'dependencies', range: '^5.108.4', inputs: ['nest', 'url', 'file'], buildScripts: [] },
  { name: '@nestjs/swagger', field: 'dependencies', range: '^12.1.3', inputs: ['nest'], buildScripts: ['@scarf/scarf'] },
] as const;
const NX_PNPM = ['packages:', "  - 'apps/*'", '  - libs/*', '', 'allowBuilds:', "  '@parcel/watcher': false", '  nx: true', ''].join('\n');

describe('add-openapi dependencies', () => {
  it('nest input adds orval, @tanstack/react-query and @nestjs/swagger; url and file inputs add no @nestjs/swagger', () => {
    expect(missingOpenApiDependencies('nest', {}, DEPENDENCIES)).toEqual([
      { field: 'devDependencies', name: 'orval', range: '^8.51.0' },
      { field: 'dependencies', name: '@tanstack/react-query', range: '^5.108.4' },
      { field: 'dependencies', name: '@nestjs/swagger', range: '^12.1.3' },
    ]);
    for (const input of ['url', 'file'] as const) {
      expect(missingOpenApiDependencies(input, {}, DEPENDENCIES).map((dependency) => dependency.name)).toEqual(['orval', '@tanstack/react-query']);
    }
  });

  it('keeps ranges that are already there', () => {
    expect(missingOpenApiDependencies('nest', { '@tanstack/react-query': '^5.90.0', orval: '^8.60.0' }, DEPENDENCIES)).toEqual([
      { field: 'dependencies', name: '@nestjs/swagger', range: '^12.1.3' },
    ]);
  });

  it('reports a dependency below the version add-openapi was checked on, from the installed version or else the declared range', () => {
    expect(
      belowOpenApiMinimum('nest', { orval: '8.20.0', '@tanstack/react-query': '^5.90.0', '@nestjs/swagger': '12.1.3' }, DEPENDENCIES),
    ).toEqual([
      { name: 'orval', found: '8.20.0' },
      { name: '@tanstack/react-query', found: '^5.90.0' },
    ]);
    // at or above the lower bound, missing, or a spec with no version in it: nothing to report
    expect(belowOpenApiMinimum('nest', { orval: '~9.0.0', '@tanstack/react-query': 'latest' }, DEPENDENCIES)).toEqual([]);
    // url and file inputs don't look at @nestjs/swagger
    expect(belowOpenApiMinimum('file', { '@nestjs/swagger': '11.0.0' }, DEPENDENCIES)).toEqual([]);
  });

  it('pnpm: nest input records esbuild and @scarf/scarf as false when undecided', () => {
    const pending = NX_PNPM.replace('  nx: true\n', '  nx: true\n  esbuild: set this to true or false\n');
    expect(openApiBuildDecisions('pnpm', pending, 'nest', DEPENDENCIES)).toEqual({
      status: 'updated',
      target: 'allowBuilds',
      changes: [
        { name: 'esbuild', previous: 'pending' },
        { name: '@scarf/scarf', previous: 'absent' },
      ],
      text: NX_PNPM.replace('  nx: true\n', "  nx: true\n  esbuild: false\n  '@scarf/scarf': false\n"),
    });
  });

  it('pnpm: url and file inputs record esbuild only, never @scarf/scarf', () => {
    for (const input of ['url', 'file'] as const) {
      const result = openApiBuildDecisions('pnpm', NX_PNPM, input, DEPENDENCIES);
      expect(result).toMatchObject({ status: 'updated', changes: [{ name: 'esbuild', previous: 'absent' }] });
      expect(result.status === 'updated' && result.text).toBe(NX_PNPM.replace('  nx: true\n', '  nx: true\n  esbuild: false\n'));
      expect(result.status === 'updated' && result.text).not.toContain('scarf');
    }
  });

  it('pnpm: leaves a decided esbuild or @scarf/scarf as it is', () => {
    const decided = NX_PNPM.replace('  nx: true\n', "  nx: true\n  esbuild: true\n  '@scarf/scarf': false\n");
    expect(openApiBuildDecisions('pnpm', decided, 'nest', DEPENDENCIES)).toEqual({
      status: 'unchanged',
      target: 'allowBuilds',
      changes: [
        { name: 'esbuild', previous: 'allowed' },
        { name: '@scarf/scarf', previous: 'denied' },
      ],
    });
  });

  it('other managers: no allowBuilds change', () => {
    for (const pm of ['npm', 'yarn', 'bun'] as const) {
      expect(openApiBuildDecisions(pm, NX_PNPM, 'nest', DEPENDENCIES)).toEqual({ status: 'not-pnpm' });
    }
  });
});
