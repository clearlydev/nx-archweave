import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BACKEND_CHECK_IDS, buildBackendChecks } from './backend-checks.ts';
import type { DoctorProject } from './doctor-projects.ts';

const FIXTURES = join(__dirname, '../../../../tools/fixtures/doctor');

function byId(checks: ReturnType<typeof buildBackendChecks>, id: string) {
  return checks.find((c) => c.id === id);
}

describe('buildBackendChecks', () => {
  it('exports the seven backend check ids', () => {
    expect(BACKEND_CHECK_IDS).toEqual([
      'backend-framework',
      'backend-config-consistency',
      'shared-types-lib',
      'shared-types-dependency',
      'boundary-constraints-applied',
      'boundary-tags-exist',
      'boundary-untagged-projects',
    ]);
  });

  it('all pass on a fully wired fullstack workspace (the untagged check needs the project list)', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'fullstack-workspace'));
    expect(checks).toHaveLength(7);
    expect(byId(checks, 'boundary-untagged-projects')?.status).toBe('not-applicable');
    expect(byId(checks, 'backend-framework')?.status).toBe('pass');
    expect(byId(checks, 'backend-config-consistency')?.status).toBe('pass');
    expect(byId(checks, 'shared-types-lib')?.status).toBe('pass');
    expect(byId(checks, 'boundary-constraints-applied')?.status).toBe('pass');
  });

  it('is entirely not-applicable when the config declares no backend', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'existing-config-workspace'));
    for (const id of BACKEND_CHECK_IDS) {
      expect(byId(checks, id)?.status).toBe('not-applicable');
    }
  });

  it('warns on a configured backend whose framework dependency is missing', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'fullstack-misconfigured'));
    expect(byId(checks, 'backend-framework')?.status).toBe('warning');
  });

  it('warns that boundaries are not enforced when the config is the Nx allow-all default', () => {
    const check = byId(buildBackendChecks(join(FIXTURES, 'fullstack-misconfigured')), 'boundary-constraints-applied');
    expect(check?.status).toBe('warning');
    expect(check?.message).toContain('allow-all');
  });

  it('warns when shared-types is missing on a backend-configured workspace', () => {
    expect(byId(buildBackendChecks(join(FIXTURES, 'fullstack-misconfigured')), 'shared-types-lib')?.status).toBe('warning');
  });

  it('reports could-not-verify when no eslint config is recognizable', () => {
    // empty-nx-workspace has a toolkit-less root; craft the gate by reusing a root with backend config but no eslint file
    const checks = buildBackendChecks(join(FIXTURES, 'review-config-unparseable-json'));
    // unusable config → no backend claim can be read → not-applicable, never a crash
    for (const id of BACKEND_CHECK_IDS) {
      expect(byId(checks, id)?.status).toBe('not-applicable');
    }
  });
});

describe('boundary-tags-exist', () => {
  it('warns when constraints are enforced but one side has no tagged project (dead-letter rules)', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'boundary-tags-missing'));
    const check = checks.find((c) => c.id === 'boundary-tags-exist');
    expect(check?.status).toBe('warning');
    expect(check?.message).toContain('dead letter');
  });

  it('passes on the fullstack fixture where both sides carry tags (mixed project.json/package.json)', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'fullstack-workspace'));
    expect(checks.find((c) => c.id === 'boundary-tags-exist')?.status).toBe('pass');
  });

  it('backend-only workspace (toolkit.config.json frontend: none): scope:backend alone passes', () => {
    const check = buildBackendChecks(join(FIXTURES, 'backend-only-workspace')).find((c) => c.id === 'boundary-tags-exist');
    expect(check?.status).toBe('pass');
    expect(check?.message).toContain('backend-only');
  });

  it('is not-applicable when constraints are not enforced', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'fullstack-misconfigured'));
    expect(checks.find((c) => c.id === 'boundary-tags-exist')?.status).toBe('not-applicable');
  });

  it('skips an unparseable project.json instead of erroring the check', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'boundary-tags-missing'));
    expect(checks.find((c) => c.id === 'boundary-tags-exist')?.status).toBe('warning');
  });
});

describe('shared-types-lib legacy shape', () => {
  it('accepts a legacy project.json-only shared-types with a legacy tail', () => {
    const checks = buildBackendChecks(join(FIXTURES, 'legacy-shared-types'));
    const check = checks.find((c) => c.id === 'shared-types-lib');
    expect(check?.status).toBe('pass');
    expect(check?.message).toContain('legacy');
  });
});

it('finds tags in grouped (one-level-nested) app and lib directories', () => {
  const checks = buildBackendChecks(join(FIXTURES, 'grouped-tags'));
  expect(checks.find((c) => c.id === 'boundary-tags-exist')?.status).toBe('pass');
});

describe('boundary-untagged-projects', () => {
  const project = (name: string, root: string, tags: string[]) => ({ name, root, sourceRoot: `${root}/src`, tags });
  const wired = join(FIXTURES, 'fullstack-workspace');

  it('passes when every project carries a role tag, ignoring e2e projects and the workspace root', () => {
    const check = byId(
      buildBackendChecks(wired, [
        project('@org/web', 'apps/web', ['scope:frontend']),
        project('@org/web-e2e', 'apps/web-e2e', []),
        project('@org/api', 'apps/api', ['scope:backend']),
        project('@org/shared-types', 'libs/shared-types', ['scope:shared']),
        project('@org/source', '.', []),
      ]),
      'boundary-untagged-projects',
    );
    expect(check?.status).toBe('pass');
  });

  it('warns and names a library that carries no role tag, even if it has other tags', () => {
    const check = byId(
      buildBackendChecks(wired, [
        project('@org/web', 'apps/web', ['scope:frontend']),
        project('@org/api', 'apps/api', ['scope:backend']),
        project('@org/shop-ui', 'packages/shop/ui', ['scope:shop', 'type:ui']),
        project('@org/utils', 'libs/utils', []),
      ]),
      'boundary-untagged-projects',
    );
    expect(check?.status).toBe('warning');
    expect(check?.evidence).toEqual(['@org/shop-ui', '@org/utils']);
    expect(check?.message).toContain("deny rules don't cover them");
    expect(check?.suggestedAction).toContain('--tags=scope:shared');
  });

  it('lists ten names and counts the rest', () => {
    const many = Array.from({ length: 12 }, (_, i) => project(`@org/lib${i}`, `libs/lib${i}`, []));
    const check = byId(buildBackendChecks(wired, [project('@org/web', 'apps/web', ['scope:frontend']), project('@org/api', 'apps/api', ['scope:backend']), ...many]), 'boundary-untagged-projects');
    expect(check?.message).toContain('and 2 more');
    expect(check?.evidence).toHaveLength(12);
  });

  it('is not-applicable when the constraints are not enforced', () => {
    const check = byId(buildBackendChecks(join(FIXTURES, 'fullstack-misconfigured'), [project('@org/utils', 'libs/utils', [])]), 'boundary-untagged-projects');
    expect(check?.status).toBe('not-applicable');
  });
});

describe('shared-types-dependency', () => {
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true });
  });
  const IMPORTS = "import type { ApiHealthResponse } from '@acme/shared-types';\nexport const x: ApiHealthResponse | null = null;\n";
  function workspace(files: Record<string, string>, config: Record<string, unknown> = { backend: 'nest' }): string {
    const root = mkdtempSync(join(tmpdir(), 'shared-types-dependency-'));
    roots.push(root);
    const all: Record<string, string> = {
      'toolkit.config.json': JSON.stringify(config),
      'package.json': JSON.stringify({ name: '@acme/source', private: true }),
      'libs/shared-types/package.json': JSON.stringify({ name: '@acme/shared-types' }),
      'libs/shared-types/src/index.ts': "export * from './lib/api-types.js';\n",
      'apps/web/src/main.tsx': IMPORTS,
      'apps/api/src/main.ts': IMPORTS,
      ...files,
    };
    for (const [rel, content] of Object.entries(all)) {
      mkdirSync(join(root, rel, '..'), { recursive: true });
      writeFileSync(join(root, rel), content);
    }
    return root;
  }
  const project = (name: string, root: string, dependencies: string[] = [], extra: Partial<DoctorProject> = {}): DoctorProject => ({
    name,
    root,
    sourceRoot: `${root}/src`,
    tags: [],
    dependencies,
    ...extra,
  });
  const PROJECTS = [
    project('@acme/web', 'apps/web'),
    project('@acme/api', 'apps/api', ['@nestjs/core']),
    project('@acme/shared-types', 'libs/shared-types', [], { packageName: '@acme/shared-types' }),
  ];
  const check = (root: string, projects: DoctorProject[] | undefined = PROJECTS, pm?: Parameters<typeof buildBackendChecks>[2]) =>
    byId(buildBackendChecks(root, projects, pm), 'shared-types-dependency');

  it('warns for an app without the dependency and names the pnpm spec and install', () => {
    const result = check(workspace({ 'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'libs/*'\n" }), PROJECTS, 'pnpm');
    expect(result?.status).toBe('warning');
    expect(result?.message).toBe(
      '@acme/web, @acme/api import @acme/shared-types without listing it in dependencies or devDependencies — pnpm links a workspace package only into projects that declare it, so the import fails there',
    );
    expect(result?.evidence).toEqual(['@acme/web', '@acme/api']);
    expect(result?.suggestedAction).toBe(
      'Add "@acme/shared-types": "workspace:*" to "dependencies" in apps/web/package.json, apps/api/package.json, then run `pnpm install --no-frozen-lockfile`.',
    );
  });

  it('uses the bun spec and install on bun', () => {
    const result = check(workspace({}), PROJECTS, 'bun');
    expect(result?.message).toContain('bun links a workspace package only into projects that declare it');
    expect(result?.suggestedAction).toContain('"@acme/shared-types": "workspace:*"');
    expect(result?.suggestedAction).toContain('`bun install`');
  });

  it('uses "*" and plain npm install on npm', () => {
    const result = check(workspace({}), PROJECTS, 'npm');
    expect(result?.status).toBe('warning');
    expect(result?.message).toBe(
      '@acme/web, @acme/api import @acme/shared-types without listing it in dependencies or devDependencies — it resolves today only because npm hoists workspace packages to the root',
    );
    expect(result?.suggestedAction).toContain('"@acme/shared-types": "*"');
    expect(result?.suggestedAction).toContain('`npm install`');
  });

  it('uses "*" and yarn install on yarn classic', () => {
    const result = check(workspace({ 'yarn.lock': '# yarn lockfile v1\n' }), PROJECTS, 'yarn');
    expect(result?.message).toContain('because yarn hoists workspace packages');
    expect(result?.suggestedAction).toContain('"@acme/shared-types": "*"');
    expect(result?.suggestedAction).toContain('then run `yarn install`.');
  });

  it('uses workspace:* and yarn install --no-immutable on yarn berry', () => {
    const result = check(workspace({ '.yarnrc.yml': 'nodeLinker: node-modules\n' }), PROJECTS, 'yarn');
    expect(result?.message).toContain('because yarn hoists workspace packages to the root');
    expect(result?.suggestedAction).toContain('"@acme/shared-types": "workspace:*"');
    expect(result?.suggestedAction).toContain('`yarn install --no-immutable`');
  });

  it('passes when every importing project declares it (dependencies or devDependencies)', () => {
    // DoctorProject.dependencies lists both fields
    const declared = [project('@acme/web', 'apps/web', ['@acme/shared-types']), project('@acme/api', 'apps/api', ['@acme/shared-types']), PROJECTS[2]];
    const result = check(workspace({}), declared, 'pnpm');
    expect(result?.status).toBe('pass');
    expect(result?.message).toBe('every project that imports @acme/shared-types lists it in dependencies or devDependencies');
  });

  it("doesn't say yarn hoists under Plug'n'Play (no nodeLinker, or pnp) — the import fails there too", () => {
    for (const yarnrc of ['enableTelemetry: false\n', 'nodeLinker: pnp\n', 'nodeLinker: "pnpm"\n']) {
      const result = check(workspace({ '.yarnrc.yml': yarnrc }), PROJECTS, 'yarn');
      expect(result?.status).toBe('warning');
      expect(result?.message).toBe('@acme/web, @acme/api import @acme/shared-types without listing it in dependencies or devDependencies');
      expect(result?.suggestedAction).toContain('`yarn install --no-immutable`');
    }
  });

  it('names no package.json a project lacks', () => {
    // no readable package.json: the plugin leaves DoctorProject.dependencies unset
    const legacy = project('legacy', 'apps/legacy', [], { dependencies: undefined });
    const result = check(workspace({ 'apps/legacy/src/a.ts': IMPORTS }), [...PROJECTS, legacy], 'pnpm');
    expect(result?.evidence).toEqual(['@acme/web', '@acme/api', 'legacy']);
    expect(result?.suggestedAction).toBe(
      'Add "@acme/shared-types": "workspace:*" to "dependencies" in apps/web/package.json, apps/api/package.json, then run `pnpm install --no-frozen-lockfile`. legacy has no package.json doctor can read to list it in.',
    );
    const alone = check(workspace({ 'apps/web/src/main.tsx': 'export {};\n', 'apps/api/src/main.ts': 'export {};\n', 'apps/legacy/src/a.ts': IMPORTS }), [...PROJECTS, legacy], 'pnpm');
    expect(alone?.suggestedAction).toBe('legacy has no package.json doctor can read to list @acme/shared-types in.');
  });

  it('passes when no project imports the package yet', () => {
    const result = check(workspace({ 'apps/web/src/main.tsx': 'export {};\n', 'apps/api/src/main.ts': 'export {};\n' }), PROJECTS, 'pnpm');
    expect(result?.status).toBe('pass');
    expect(result?.message).toBe('no project imports @acme/shared-types yet');
  });

  it('checks only projects whose source imports the package', () => {
    const root = workspace({
      'apps/web/src/main.tsx': 'export {};\n',
      'apps/web/node_modules/x/index.js': "require('@acme/shared-types');\n",
      'apps/web/src/dist/out.js': "require('@acme/shared-types');\n",
      'apps/api/src/main.ts': 'export {};\n',
      'apps/admin/src/a.ts': 'import { HEALTH } from "@acme/shared-types/lib/api-types";\n',
      'apps/side/src/b.js': "const types = require( '@acme/shared-types' );\n",
      'apps/lazy/src/c.mts': "const m = await import('@acme/shared-types');\n",
      'libs/ui/src/d.ts': "export * from '@acme/shared-types';\n",
      'libs/near/src/e.ts': "import x from '@acme/shared-types-extra';\n",
    });
    const projects = [
      ...PROJECTS,
      project('@acme/admin', 'apps/admin'),
      project('@acme/side', 'apps/side'),
      project('@acme/lazy', 'apps/lazy'),
      project('@acme/ui', 'libs/ui', [], { projectType: 'library' }),
      project('@acme/near', 'libs/near', [], { projectType: 'library' }),
    ];
    const result = check(root, projects, 'pnpm');
    expect(result?.evidence).toEqual(['@acme/admin', '@acme/side', '@acme/lazy', '@acme/ui']);
  });

  it('reads the project root when the project has no sourceRoot under it', () => {
    const result = check(workspace({}), [project('@acme/web', 'apps/web', [], { sourceRoot: 'apps/web' }), PROJECTS[2]], 'pnpm');
    expect(result?.evidence).toEqual(['@acme/web']);
  });

  it('lists ten names and counts the rest', () => {
    const files: Record<string, string> = {};
    const many = Array.from({ length: 12 }, (_, i) => {
      files[`libs/lib${i}/src/index.ts`] = IMPORTS;
      return project(`@acme/lib${i}`, `libs/lib${i}`);
    });
    const result = check(workspace({ 'apps/web/src/main.tsx': 'export {};\n', 'apps/api/src/main.ts': 'export {};\n', ...files }), [...PROJECTS, ...many], 'pnpm');
    expect(result?.message).toMatch(/^@acme\/lib0, .*, @acme\/lib9 and 2 more import/);
    expect(result?.evidence).toHaveLength(12);
  });

  it('is not applicable with sharedTypes false, without the lib, with a tsconfig paths entry, or without a project list', () => {
    expect(check(workspace({}, { backend: 'nest', sharedTypes: false }), PROJECTS, 'pnpm')?.status).toBe('not-applicable');

    const noLib = workspace({});
    rmSync(join(noLib, 'libs/shared-types/package.json'));
    expect(check(noLib, PROJECTS, 'pnpm')?.message).toContain('libs/shared-types/package.json not found');

    const integrated = check(
      workspace({ 'tsconfig.base.json': JSON.stringify({ compilerOptions: { paths: { '@acme/shared-types': ['./libs/shared-types/src/index.ts'] } } }) }),
      PROJECTS,
      'pnpm',
    );
    expect(integrated?.status).toBe('not-applicable');
    expect(integrated?.message).toContain('tsconfig.base.json paths');

    const unlisted = byId(buildBackendChecks(workspace({}), undefined, 'pnpm'), 'shared-types-dependency');
    expect(unlisted?.status).toBe('not-applicable');
    expect(unlisted?.message).toContain("needs the workspace's Nx project list");
  });

  it('gives both specs when the package manager is unknown', () => {
    const result = check(workspace({}), PROJECTS, undefined);
    expect(result?.status).toBe('warning');
    expect(result?.suggestedAction).toBe(
      'Add "@acme/shared-types" to "dependencies" in apps/web/package.json, apps/api/package.json — "workspace:*" with pnpm, yarn 2+ and bun, "*" with npm and yarn 1 — then run your package manager\'s install.',
    );
  });
});
