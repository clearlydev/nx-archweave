import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { runAddStorybook } from './generator.ts';
import { renderAddStorybookReport } from './render.ts';

/** `@nx/storybook:configuration`'s main.ts for a React + Vite app (Nx 24.1.0), stories part. */
const NX_VITE_MAIN = "import type { StorybookConfig } from '@storybook/react-vite';\n\nconst config: StorybookConfig = {\n  stories: [\n    \n    '../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n  ],\n  addons: [],\n};\n\nexport default config;\n";
const NX_NEXT_MAIN = NX_VITE_MAIN.replace('@storybook/react-vite', '@storybook/nextjs').replace("    '../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n  ],", "    '../**/*.@(mdx|stories.@(js|jsx|ts|tsx))' ],");

interface Workspace {
  packageManager?: string;
  lockfile?: string;
  storybook?: boolean;
  main?: boolean;
}

function viteWorkspace(options: Workspace = {}): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const dev: Record<string, string> = { react: '19.0.0', vite: '^8.0.0', ...(options.storybook === false ? {} : { storybook: '^10.6.2', '@storybook/react-vite': '^10.6.2' }) };
  tree.write('package.json', JSON.stringify({ name: '@a/source', private: true, ...(options.packageManager ? { packageManager: options.packageManager } : {}), devDependencies: dev }, null, 2) + '\n');
  if (options.lockfile) tree.write(options.lockfile, '');
  tree.write('apps/web/project.json', JSON.stringify({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web/src' }));
  tree.write('apps/web/vite.config.mts', "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n");
  tree.write('apps/web/src/main.tsx', "import App from './app/app';\n");
  tree.write('apps/web/src/app/app.tsx', 'export default function App() { return null; }\n');
  if (options.main !== false) {
    tree.write('apps/web/.storybook/main.ts', NX_VITE_MAIN);
    tree.write('apps/web/.storybook/preview.ts', '');
  }
  return tree;
}

function nextWorkspace(options: Workspace = {}): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const dev: Record<string, string> = options.storybook === false ? {} : { storybook: '^10.6.2', '@storybook/nextjs': '^10.6.2' };
  tree.write(
    'package.json',
    JSON.stringify({ name: '@a/source', private: true, ...(options.packageManager ? { packageManager: options.packageManager } : {}), dependencies: { next: '~16.4.1', react: '19.0.0' }, devDependencies: dev }, null, 2) + '\n',
  );
  if (options.lockfile) tree.write(options.lockfile, '');
  tree.write('apps/web/project.json', JSON.stringify({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web' }));
  tree.write('apps/web/next.config.js', 'module.exports = {};\n');
  tree.write('apps/web/src/app/layout.tsx', "import './global.css';\nexport default function RootLayout() { return null; }\n");
  tree.write('apps/web/src/app/global.css', 'html {}\n');
  if (options.main !== false) {
    tree.write('apps/web/.storybook/main.ts', NX_NEXT_MAIN);
    tree.write('apps/web/.storybook/preview.ts', '');
  }
  return tree;
}

const changedPaths = (tree: Tree) => tree.listChanges().map((change) => change.path);

describe('add-storybook — prerequisites', () => {
  it('no Storybook config: the Nx steps with the full project name, nothing written, nothing recorded', () => {
    const tree = viteWorkspace({ main: false, packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' });
    const before = changedPaths(tree);
    const report = runAddStorybook(tree, {});
    expect(report.refusal).toEqual({
      reason: 'no-storybook-config',
      project: '@a/web',
      commands: [
        'pnpm nx add @nx/storybook',
        'pnpm nx g @nx/storybook:configuration @a/web --uiFramework=@storybook/react-vite --interactionTests=false',
        'pnpm nx g @clearlydev/nx-archweave:add-storybook',
      ],
      coreJsPure: null,
    });
    expect(changedPaths(tree)).toEqual(before);
    expect(tree.exists('toolkit.config.json')).toBe(false);
    const text = renderAddStorybookReport(report);
    expect(text).toContain('add-storybook refused — nothing was written.');
    expect(text).toContain('    1. pnpm nx add @nx/storybook');
    expect(text).toContain('    3. pnpm nx g @clearlydev/nx-archweave:add-storybook');
  });

  it('a --project given is passed on to the rerun', () => {
    const report = runAddStorybook(viteWorkspace({ main: false }), { project: '@a/web' });
    expect(report.refusal).toMatchObject({ commands: expect.arrayContaining([expect.stringMatching(/add-storybook --project=@a\/web$/)]) });
  });

  it('the core-js-pure step only for pnpm 11 and Next.js', () => {
    const next11 = runAddStorybook(nextWorkspace({ main: false, packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' }), {});
    expect(next11.refusal).toMatchObject({
      commands: expect.arrayContaining(['pnpm nx g @nx/storybook:configuration @a/web --uiFramework=@storybook/nextjs --interactionTests=false']),
      coreJsPure: ["pnpm approve-builds '!core-js-pure'", 'pnpm install'],
    });
    const text = renderAddStorybookReport(next11);
    expect(text).toContain('ERR_PNPM_IGNORED_BUILDS: core-js-pure');
    expect(text).toContain("         pnpm approve-builds '!core-js-pure'");
    expect(runAddStorybook(nextWorkspace({ main: false, packageManager: 'pnpm@10.30.0', lockfile: 'pnpm-lock.yaml' }), {}).refusal).toMatchObject({ coreJsPure: null });
    expect(runAddStorybook(viteWorkspace({ main: false, packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' }), {}).refusal).toMatchObject({ coreJsPure: null });
    expect(runAddStorybook(nextWorkspace({ main: false, lockfile: 'package-lock.json' }), {}).refusal).toMatchObject({ coreJsPure: null, commands: expect.arrayContaining(['npm exec nx -- add @nx/storybook']) });
  });

  it('pnpm of unknown major on Next.js shows the core-js-pure step', () => {
    const report = runAddStorybook(nextWorkspace({ main: false, lockfile: 'pnpm-lock.yaml' }), {});
    expect(report.refusal).toMatchObject({ coreJsPure: ["pnpm approve-builds '!core-js-pure'", 'pnpm install'] });
  });

  it('storybook missing from package.json while .storybook/main exists', () => {
    const tree = viteWorkspace({ storybook: false });
    const report = runAddStorybook(tree, {});
    expect(report.refusal).toEqual({ reason: 'no-storybook-dependency', project: '@a/web' });
    expect(renderAddStorybookReport(report)).toContain('storybook');
  });
});

describe('add-storybook — which app', () => {
  it('a library --project is refused, writing and recording nothing', () => {
    const tree = viteWorkspace();
    tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src' }));
    tree.write('libs/ui/.storybook/main.ts', NX_VITE_MAIN);
    const before = changedPaths(tree);
    const report = runAddStorybook(tree, { project: '@a/ui' });
    expect(report.refusal).toMatchObject({ reason: 'not-a-frontend', project: '@a/ui' });
    expect(changedPaths(tree)).toEqual(before);
    expect(renderAddStorybookReport(report)).toContain('@a/ui is not a frontend app');
  });

  it('two frontend apps without --project: the candidates', () => {
    const tree = viteWorkspace();
    tree.write('apps/admin/project.json', JSON.stringify({ name: '@a/admin', projectType: 'application', sourceRoot: 'apps/admin/src' }));
    tree.write('apps/admin/vite.config.mts', "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n");
    tree.write('apps/admin/src/main.tsx', '');
    const report = runAddStorybook(tree, {});
    expect(report.refusal).toMatchObject({ reason: 'ambiguous-frontend' });
    expect(renderAddStorybookReport(report)).toContain('rerun with --project=<one of them>');
  });

  it("an unsupported framework names add-storybook in the report", () => {
    expect(
      renderAddStorybookReport({ ...runAddStorybook(viteWorkspace(), { dryRun: true }), refusal: { reason: 'unsupported-framework', project: '@a/m', framework: 'expo' } }),
    ).toContain('add-storybook supports React (Vite) and Next.js apps');
  });
});
