import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { resolveToolTarget } from './tool-target.ts';

/** A workspace whose root package.json depends on react (Vite apps need it to be recognised). */
function workspace(): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('package.json', JSON.stringify({ name: '@a/source', private: true, devDependencies: { react: '19.0.0' } }));
  return tree;
}

function viteApp(tree: Tree, dir: string, name = `@a/${dir}`): void {
  tree.write(`apps/${dir}/project.json`, JSON.stringify({ name, projectType: 'application', sourceRoot: `apps/${dir}/src` }));
  tree.write(`apps/${dir}/vite.config.mts`, "import react from '@vitejs/plugin-react';\n");
}

function nextApp(tree: Tree, dir: string, name = `@a/${dir}`): void {
  tree.write(`apps/${dir}/project.json`, JSON.stringify({ name, projectType: 'application', sourceRoot: `apps/${dir}` }));
  tree.write(`apps/${dir}/next.config.js`, 'module.exports = {};\n');
  tree.write(`apps/${dir}/src/app/page.tsx`, '');
}

function api(tree: Tree): void {
  tree.write('apps/api/project.json', JSON.stringify({ name: '@a/api', projectType: 'application', sourceRoot: 'apps/api/src' }));
}

function recordFrontends(tree: Tree, projects: string[]): void {
  tree.write('toolkit.config.json', JSON.stringify({ frontends: projects.map((project) => ({ project, framework: 'react-vite', sourceRoot: 'src' })) }));
}

describe('resolveToolTarget', () => {
  it('picks the one frontend app next to a backend', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    api(tree);
    expect(resolveToolTarget(tree, undefined)).toEqual({ kind: 'found', project: '@a/web', root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'react-vite' });
  });

  it('finds a Next.js app with its src/ as the source root', () => {
    const tree = workspace();
    nextApp(tree, 'web');
    expect(resolveToolTarget(tree, undefined)).toEqual({ kind: 'found', project: '@a/web', root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'next' });
  });

  it('two frontend apps without a record or --project are refused, naming both', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    viteApp(tree, 'admin');
    expect(resolveToolTarget(tree, undefined)).toEqual({ kind: 'refused', refusal: { reason: 'ambiguous-frontend', candidates: ['@a/admin', '@a/web'] } });
  });

  it('--project picks one of two', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    viteApp(tree, 'admin');
    expect(resolveToolTarget(tree, '@a/admin')).toMatchObject({ kind: 'found', project: '@a/admin', root: 'apps/admin' });
  });

  it('a backend named with --project is refused', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    api(tree);
    expect(resolveToolTarget(tree, '@a/api')).toEqual({ kind: 'refused', refusal: { reason: 'not-a-frontend', project: '@a/api', recordedFrontends: [] } });
  });

  it('a library named with --project is refused', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src' }));
    expect(resolveToolTarget(tree, '@a/ui')).toEqual({ kind: 'refused', refusal: { reason: 'not-a-frontend', project: '@a/ui', recordedFrontends: [] } });
  });

  it('recorded frontends: a project outside the list is refused', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    viteApp(tree, 'admin');
    recordFrontends(tree, ['@a/web']);
    expect(resolveToolTarget(tree, '@a/admin')).toEqual({ kind: 'refused', refusal: { reason: 'not-a-frontend', project: '@a/admin', recordedFrontends: ['@a/web'] } });
  });

  it('recorded frontends: the only recorded one is picked without --project', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    viteApp(tree, 'admin');
    recordFrontends(tree, ['@a/web']);
    expect(resolveToolTarget(tree, undefined)).toMatchObject({ kind: 'found', project: '@a/web' });
  });

  it('recorded frontends: two recorded without --project are refused with the recorded names', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    viteApp(tree, 'admin');
    recordFrontends(tree, ['@a/web', '@a/admin']);
    expect(resolveToolTarget(tree, undefined)).toEqual({ kind: 'refused', refusal: { reason: 'ambiguous-frontend', candidates: ['@a/web', '@a/admin'] } });
  });

  it('expo and generic apps are unsupported', () => {
    const expo = workspace();
    expo.write('apps/mobile/project.json', JSON.stringify({ name: '@a/mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    expo.write('apps/mobile/app.json', JSON.stringify({ expo: { name: 'mobile' } }));
    expect(resolveToolTarget(expo, undefined)).toEqual({ kind: 'refused', refusal: { reason: 'unsupported-framework', project: '@a/mobile', framework: 'expo' } });

    const generic = createTreeWithEmptyWorkspace();
    generic.write('apps/web/project.json', JSON.stringify({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web/src' }));
    expect(resolveToolTarget(generic, undefined)).toEqual({ kind: 'refused', refusal: { reason: 'unsupported-framework', project: '@a/web', framework: 'generic' } });
  });

  it('an unknown project and an empty workspace are refused', () => {
    const tree = workspace();
    viteApp(tree, 'web');
    expect(resolveToolTarget(tree, '@a/nope')).toEqual({ kind: 'refused', refusal: { reason: 'project-not-found', project: '@a/nope' } });
    expect(resolveToolTarget(createTreeWithEmptyWorkspace(), undefined)).toEqual({ kind: 'refused', refusal: { reason: 'no-frontend-app', otherProjects: [] } });
  });
});
