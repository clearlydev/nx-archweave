import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { buildWorkspaceChecks, doctorProjects } from './workspace-checks.ts';

function check(tree: Tree, id: string) {
  return buildWorkspaceChecks(tree).find((c) => c.id === id);
}

function webApp(extra: Record<string, string> = {}): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'web/src', tags: ['scope:frontend'] }));
  tree.write('web/next.config.js', 'module.exports = {};\n');
  for (const [path, content] of Object.entries(extra)) tree.write(path, content);
  return tree;
}

describe('doctorProjects', () => {
  it('lists every project with its source root, tags and type', () => {
    const tree = webApp();
    tree.write('libs/ui/project.json', JSON.stringify({ name: 'ui', projectType: 'library', sourceRoot: 'libs/ui/src', tags: ['scope:shared'] }));
    expect(doctorProjects(tree)).toEqual([
      { name: 'ui', root: 'libs/ui', sourceRoot: 'libs/ui/src', tags: ['scope:shared'], projectType: 'library' },
      { name: 'web', root: 'web', sourceRoot: 'web/src', tags: ['scope:frontend'], projectType: 'application' },
    ]);
  });

  it('a project without a declared type gets the one Nx infers (tsconfig.lib.json: a library)', () => {
    const tree = webApp();
    tree.write('libs/kit/package.json', JSON.stringify({ name: '@a/kit', nx: {} }));
    tree.write('libs/kit/tsconfig.lib.json', '{}');
    expect((doctorProjects(tree) ?? []).find((project) => project.root === 'libs/kit')).toMatchObject({ projectType: 'library' });
  });
});

describe('doctorProjects — an inferred root app', () => {
  const rootApp = (): Tree => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('package.json', JSON.stringify({ name: '@a/site', devDependencies: { react: '19.0.0', vite: '^8.0.0' } }));
    tree.write('vite.config.mts', "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n");
    tree.write('src/main.tsx', '');
    return tree;
  };

  it('a root package.json without an nx key that is a recognised app is listed, as the generators find it', () => {
    expect((doctorProjects(rootApp()) ?? []).find((project) => project.root === '.')).toMatchObject({ name: '@a/site', root: '.', sourceRoot: 'src', tags: [], projectType: 'application' });
  });

  it('not when a root project already exists', () => {
    const tree = rootApp();
    tree.write('project.json', JSON.stringify({ name: 'root-app', projectType: 'application', sourceRoot: 'src' }));
    expect((doctorProjects(tree) ?? []).filter((project) => project.root === '.' || project.root === '').map((project) => project.name)).toEqual(['root-app']);
  });
});

describe('doctorProjects — package names and dependencies (for the Tailwind @source check)', () => {
  it("reads each project's package.json name and the names it depends on", () => {
    const tree = webApp();
    tree.write('web/package.json', JSON.stringify({ name: '@a/web', dependencies: { '@a/ui': 'workspace:*', react: '19.0.0' }, devDependencies: { vite: '^8.0.0' } }));
    tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src' }));
    tree.write('libs/ui/package.json', JSON.stringify({ name: '@a/ui' }));
    const byName = Object.fromEntries((doctorProjects(tree) ?? []).map((project) => [project.name, project]));
    expect(byName['web']).toMatchObject({ packageName: '@a/web', dependencies: ['@a/ui', 'react', 'vite'] });
    expect(byName['@a/ui']).toMatchObject({ packageName: '@a/ui', dependencies: [] });
  });

  it('a project without a readable package.json has neither field', () => {
    const tree = webApp();
    tree.write('web/package.json', '{ not json');
    const web = (doctorProjects(tree) ?? []).find((project) => project.name === 'web');
    expect(web).not.toHaveProperty('packageName');
    expect(web).not.toHaveProperty('dependencies');
  });
});

describe('doctorProjects — what the FSD-like scan skips', () => {
  it('marks a backend (named api, or carrying the backend tag) and an e2e project fsdScan: false; apps and libraries stay as before', () => {
    const tree = webApp();
    tree.write('libs/ui/project.json', JSON.stringify({ name: 'ui', projectType: 'library', sourceRoot: 'libs/ui/src' }));
    tree.write('apps/api/project.json', JSON.stringify({ name: 'api', projectType: 'application', sourceRoot: 'apps/api/src' }));
    tree.write('apps/server/project.json', JSON.stringify({ name: 'server', projectType: 'application', sourceRoot: 'apps/server/src', tags: ['scope:backend'] }));
    tree.write('apps/web-e2e/project.json', JSON.stringify({ name: 'web-e2e', projectType: 'application', sourceRoot: 'apps/web-e2e/src' }));
    const scan = Object.fromEntries((doctorProjects(tree) ?? []).map((project) => [project.name, project.fsdScan]));
    expect(scan).toEqual({ api: false, server: false, 'web-e2e': false, ui: undefined, web: undefined });
  });
});

describe('buildWorkspaceChecks', () => {
  it('names the frontend app, its framework and where its layers live', () => {
    const tree = webApp();
    expect(check(tree, 'frontend-resolution')).toMatchObject({ status: 'pass', evidence: ['web'] });
    expect(check(tree, 'frontend-resolution')?.message).toContain('web/src');
    expect(check(tree, 'framework-profile')).toMatchObject({ status: 'pass', message: expect.stringContaining('next') });
  });

  it('two frontends: lists them and how to pick one', () => {
    const tree = webApp();
    tree.write('admin/project.json', JSON.stringify({ name: 'admin', projectType: 'application', sourceRoot: 'admin/src' }));
    expect(check(tree, 'frontend-resolution')).toMatchObject({ status: 'warning', evidence: ['admin', 'web'] });
    expect(check(tree, 'frontend-resolution')?.suggestedAction).toContain('--project');
  });

  it('an unrecognised framework is said out loud', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('web/project.json', JSON.stringify({ name: 'web', projectType: 'application', sourceRoot: 'web/src' }));
    expect(check(tree, 'framework-profile')).toMatchObject({ status: 'warning' });
  });

  it('lists the slice groups it detects', () => {
    const tree = webApp({ 'web/src/features/mypage/order/index.ts': '', 'web/src/features/mypage/claims/index.ts': '', 'web/src/features/login/index.ts': '' });
    expect(check(tree, 'slice-groups')).toMatchObject({ status: 'pass', evidence: ['features/mypage'] });
  });

  it('warns that slice generators skip specs without a test runner', () => {
    expect(check(webApp(), 'test-runner')).toMatchObject({ status: 'warning' });
    expect(check(webApp({ 'jest.config.ts': '' }), 'test-runner')).toMatchObject({ status: 'pass', message: expect.stringContaining('jest') });
  });

  it('suggests sharedPublicApi: file when imports mostly reach inside shared segments', () => {
    const tree = webApp({
      'web/src/features/a/model/a.ts': "import { x } from '@/shared/lib/format/currency';\nimport { y } from '../../../shared/lib/date';\n",
      'web/src/pages/home/ui/home.tsx': "import { b } from '@/shared/ui/button/button';\n",
    });
    expect(check(tree, 'fsd-policy-suggestion')).toMatchObject({ status: 'warning', suggestedAction: expect.stringContaining('"sharedPublicApi": "file"') });
    // one key added to the existing fsd object, never a whole fsd object that would drop its other keys
    expect(check(tree, 'fsd-policy-suggestion')?.suggestedAction).toContain('to the fsd object in toolkit.config.json');
    expect(check(tree, 'fsd-policy-suggestion')?.suggestedAction).not.toContain('"fsd": {');
  });

  it('no suggestion when imports go through the segments', () => {
    const tree = webApp({ 'web/src/features/a/model/a.ts': "import { x } from '@/shared/lib';\n" });
    expect(check(tree, 'fsd-policy-suggestion')).toMatchObject({ status: 'pass' });
  });
});

describe('buildWorkspaceChecks — recorded frontends', () => {
  it('two frontends that toolkit.config.json records are no longer a warning', () => {
    const tree = webApp();
    tree.write('admin/project.json', JSON.stringify({ name: 'admin', projectType: 'application', sourceRoot: 'admin/src' }));
    tree.write('toolkit.config.json', JSON.stringify({ frontends: [{ project: 'admin', framework: 'react-vite', sourceRoot: 'admin/src' }, { project: 'web', framework: 'next', sourceRoot: 'web/src' }] }));
    expect(check(tree, 'frontend-resolution')).toMatchObject({ status: 'pass', evidence: ['admin', 'web'] });
  });
});
