import type { Tree } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { initGenerator, runInit, type InitDeps } from './generator.ts';
import { runAddStorybook } from '../add-storybook/generator.ts';
import { leftForYou } from './left-for-you.ts';
import { renderInitReport } from './render.ts';

const CLEAN: InitDeps = { workingTreeChanges: () => [] };

/** What Nx 24 writes for a React (Vite) app's vite.config.mts. */
const NX24_VITE = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  "import react from '@vitejs/plugin-react';",
  '',
  'export default defineConfig(() => ({',
  '  root: import.meta.dirname,',
  '  plugins: [react()],',
  '}));',
  '',
].join('\n');

/** A React (Vite) app (or more) the way Nx 24 sets one up, with what add-tailwind edits. */
function viteApps(...names: string[]): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('package.json', JSON.stringify({ name: '@a/source', private: true, devDependencies: { react: '19.0.0', vite: '^8.0.0' } }, null, 2) + '\n');
  for (const name of names.length === 0 ? ['web'] : names) {
    tree.write(`apps/${name}/project.json`, JSON.stringify({ name: `@a/${name}`, projectType: 'application', sourceRoot: `apps/${name}/src` }));
    tree.write(`apps/${name}/vite.config.mts`, NX24_VITE);
    tree.write(`apps/${name}/index.html`, '<script type="module" src="/src/main.tsx"></script>\n');
    tree.write(`apps/${name}/src/main.tsx`, "import App from './app/app';\n");
    tree.write(`apps/${name}/eslint.config.mjs`, "import nx from '@nx/eslint-plugin';\nimport baseConfig from '../../eslint.config.mjs';\n\nexport default [\n  ...baseConfig,\n  ...nx.configs['flat/react'],\n];\n");
    tree.write(`apps/${name}/src/app/app.tsx`, "import NxWelcome from './nx-welcome';\n\nexport function App() {\n  return <NxWelcome title=\"web\" />;\n}\n\nexport default App;\n");
  }
  return tree;
}

const sectionsOf = (report: ReturnType<typeof runInit>, id: string) => report.sections.filter((section) => section.id === id);
const toolkitConfig = (tree: Tree) => JSON.parse(tree.read('toolkit.config.json', 'utf-8') ?? '{}') as Record<string, { projects?: string[] }>;

describe('runInit — --tailwind', () => {
  it("runs add-tailwind for the app and shows its report as init's add-tailwind section", () => {
    const tree = viteApps();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: true }, CLEAN);
    const [section] = sectionsOf(report, 'tailwind');
    expect(section).toMatchObject({ enabled: true, report: { kind: 'tailwind', report: { project: '@a/web', refusal: null } } });
    expect(tree.read('apps/web/vite.config.mts', 'utf-8')).toContain('tailwindcss()');
    expect(toolkitConfig(tree)['tailwind']).toEqual({ projects: ['@a/web'] });
    const text = renderInitReport(report);
    expect(text).toContain('## add-tailwind');
    expect(text).toContain('Tailwind CSS v4 for @a/web');
  });

  it('without --tailwind and nothing recorded: no add-tailwind section, and the report is as before', () => {
    const tree = viteApps();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(sectionsOf(report, 'tailwind')).toEqual([]);
    expect(renderInitReport(report)).not.toContain('add-tailwind');
    expect(tree.read('apps/web/vite.config.mts', 'utf-8')).toBe(NX24_VITE);
  });

  it('a rerun without the flag runs add-tailwind again for the recorded apps, and changes nothing', () => {
    const tree = viteApps();
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: true }, CLEAN);
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    const [section] = sectionsOf(report, 'tailwind');
    expect(section?.report?.kind === 'tailwind' && section.report.report.steps.every((step) => step.outcome === 'already-applied')).toBe(true);
    expect(report.written).toEqual({ created: [], modified: [] });
  });

  it('--tailwind=false skips it even when recorded, and removes nothing', () => {
    const tree = viteApps();
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: true }, CLEAN);
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: false }, CLEAN);
    expect(sectionsOf(report, 'tailwind')).toEqual([]);
    expect(tree.read('apps/web/vite.config.mts', 'utf-8')).toContain('tailwindcss()');
    expect(toolkitConfig(tree)['tailwind']).toEqual({ projects: ['@a/web'] });
  });

  it('every app --project names gets it', () => {
    const tree = viteApps('web', 'admin');
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', project: '@a/web,@a/admin', tailwind: true }, CLEAN);
    expect(sectionsOf(report, 'tailwind').map((section) => section.report?.kind === 'tailwind' && section.report.report.project)).toEqual(['@a/web', '@a/admin']);
    expect(toolkitConfig(tree)['tailwind']).toEqual({ projects: ['@a/web', '@a/admin'] });
  });

  it('an add-tailwind refusal is left for you, so --strict fails on it while a plain run exits 0', async () => {
    const tree = viteApps();
    tree.write('package.json', JSON.stringify({ name: '@a/source', devDependencies: { react: '19.0.0', vite: '^8.0.0', tailwindcss: '^3.4.0' } }));
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: true }, CLEAN);
    expect(sectionsOf(report, 'tailwind')[0]?.report).toMatchObject({ kind: 'tailwind', report: { refusal: { reason: 'tailwind-v3' } } });
    expect(leftForYou(report).manual).toContainEqual(expect.stringContaining('add-tailwind refused'));
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const options = { preset: 'quick-start', frontend: 'react-vite', tailwind: true, dryRun: true } as const;
    await expect(initGenerator(tree, options, CLEAN)).resolves.toBeUndefined();
    await expect(initGenerator(tree, { ...options, strict: true }, CLEAN)).rejects.toThrow('init --strict');
    jest.restoreAllMocks();
  });

  it('a backend-only workspace has no app for it: the section says so instead of dropping the flag', () => {
    const tree = createTreeWithEmptyWorkspace();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'none', backend: 'express', tailwind: true }, CLEAN);
    expect(sectionsOf(report, 'tailwind')).toEqual([{ id: 'tailwind', enabled: false, report: null, skippedBecause: 'backend-only workspace — no app for Tailwind' }]);
    expect(renderInitReport(report)).toContain('## add-tailwind\n  skipped (backend-only workspace — no app for Tailwind)');
  });
});

describe('runInit — --steiger', () => {
  it('add-fsd-lite adds steiger as the fsd-check target, its config and its devDependencies', () => {
    const tree = viteApps();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', steiger: true }, CLEAN);
    const [section] = sectionsOf(report, 'fsd');
    expect(section).toMatchObject({ enabled: true, report: { kind: 'fsd', report: { steiger: { config: 'created', target: 'added', dependencies: 'added' } } } });
    expect(tree.read('apps/web/steiger.config.mjs', 'utf-8')).toContain('fsd.configs.recommended');
    expect(JSON.parse(tree.read('package.json', 'utf-8') ?? '{}').devDependencies).toMatchObject({ steiger: '^0.10.0', '@feature-sliced/steiger-plugin': '^0.8.0' });
  });

  it('without --steiger: no steiger config and no devDependencies', () => {
    const tree = viteApps();
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(tree.exists('apps/web/steiger.config.mjs')).toBe(false);
    expect(JSON.parse(tree.read('package.json', 'utf-8') ?? '{}').devDependencies.steiger).toBeUndefined();
  });

  it('a backend-only workspace has no app for it: the FSD section says so instead of dropping the flag', () => {
    const tree = createTreeWithEmptyWorkspace();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'none', backend: 'express', steiger: true }, CLEAN);
    expect(sectionsOf(report, 'fsd')).toEqual([{ id: 'fsd', enabled: false, report: null, skippedBecause: 'backend-only workspace — no app for steiger' }]);
  });
});

/** What `@nx/storybook:configuration` writes for a React (Vite) app (Nx 24.1.0), and the
 * storybook packages it installs at the root. */
const NX_VITE_MAIN =
  "import type { StorybookConfig } from '@storybook/react-vite';\n\nconst config: StorybookConfig = {\n  stories: [\n    \n    '../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n  ],\n  addons: [],\n};\n\nexport default config;\n";
function withStorybook(tree: Tree, app = 'web'): Tree {
  const manifest = JSON.parse(tree.read('package.json', 'utf-8') ?? '{}') as { devDependencies?: Record<string, string> };
  manifest.devDependencies = { ...manifest.devDependencies, storybook: '^10.6.2', '@storybook/react-vite': '^10.6.2' };
  tree.write('package.json', `${JSON.stringify(manifest, null, 2)}\n`);
  tree.write(`apps/${app}/.storybook/main.ts`, NX_VITE_MAIN);
  tree.write(`apps/${app}/.storybook/preview.ts`, '');
  return tree;
}

describe('runInit — --storybook', () => {
  it("an app Nx's Storybook setup has run on: add-storybook finishes it, as init's add-storybook section", () => {
    const tree = withStorybook(viteApps());
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', storybook: true }, CLEAN);
    const [section] = sectionsOf(report, 'storybook');
    expect(section).toMatchObject({ enabled: true, report: { kind: 'storybook', report: { project: '@a/web', refusal: null } } });
    expect(tree.read('apps/web/.storybook/main.ts', 'utf-8')).toContain("'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'");
    expect(toolkitConfig(tree)['storybook']).toEqual({ projects: ['@a/web'] });
    expect(renderInitReport(report)).toContain('## add-storybook');
    expect(leftForYou(report).manual).toEqual([]);
  });

  it("no .storybook/ yet: nothing is written for it, Nx's setup steps are in the report and left for you; --strict fails, a plain run doesn't", async () => {
    const tree = viteApps();
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', storybook: true }, CLEAN);
    expect(sectionsOf(report, 'storybook')[0]?.report).toMatchObject({ kind: 'storybook', report: { refusal: { reason: 'no-storybook-config' } } });
    expect(tree.exists('apps/web/.storybook')).toBe(false);
    expect(renderInitReport(report)).toContain('@nx/storybook:configuration @a/web');
    // a refused add-storybook recorded nothing, so a bare init rerun would not run it: point at add-storybook itself
    const [left] = leftForYou(report).manual;
    expect(left).toBe("@a/web: set up Storybook with Nx's generator, then run add-storybook — the steps are in add-storybook's report above");
    expect(left).not.toContain('rerun init');
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const options = { preset: 'quick-start', frontend: 'react-vite', storybook: true, dryRun: true } as const;
    await expect(initGenerator(tree, options, CLEAN)).resolves.toBeUndefined();
    await expect(initGenerator(tree, { ...options, strict: true }, CLEAN)).rejects.toThrow('init --strict');
    jest.restoreAllMocks();
  });

  it("--tailwind --storybook: add-storybook never gets --tailwind; the app's Storybook loads Tailwind through tailwind.projects", () => {
    const tree = withStorybook(viteApps());
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite', tailwind: true, storybook: true }, CLEAN);
    const [section] = sectionsOf(report, 'storybook');
    // add-storybook given --tailwind for an app says so (tailwindIgnored) — init never passes it
    expect(section?.report?.kind === 'storybook' && section.report.report).toMatchObject({ refusal: null, tailwindRecord: null });
    expect(section?.report?.kind === 'storybook' && section.report.report.tailwindIgnored).toBeUndefined();
    expect(tree.read('apps/web/.storybook/preview.ts', 'utf-8')).toMatch(/^import '\.\.\/src\/app\/styles\/index\.css';/);
    expect(toolkitConfig(tree)['storybook']).toEqual({ projects: ['@a/web'] });
  });

  it('a rerun without the flag finishes the recorded projects again, and changes nothing', () => {
    const tree = withStorybook(viteApps());
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite', storybook: true }, CLEAN);
    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    expect(sectionsOf(report, 'storybook')).toHaveLength(1);
    expect(report.written).toEqual({ created: [], modified: [] });
  });

  it('without --storybook and nothing recorded: no add-storybook section; --storybook=false skips the recorded ones', () => {
    const tree = withStorybook(viteApps());
    expect(sectionsOf(runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN), 'storybook')).toEqual([]);
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite', storybook: true }, CLEAN);
    expect(sectionsOf(runInit(tree, { preset: 'quick-start', frontend: 'react-vite', storybook: false }, CLEAN), 'storybook')).toEqual([]);
  });

  it('a backend-only workspace has no app for it: the section says so', () => {
    const report = runInit(createTreeWithEmptyWorkspace(), { preset: 'quick-start', frontend: 'none', backend: 'express', storybook: true }, CLEAN);
    expect(renderInitReport(report)).toContain('## add-storybook\n  skipped (backend-only workspace — no app for Storybook)');
  });
});

describe('runInit — a library recorded under storybook.projects', () => {
  /** What @nx/storybook:configuration writes for a react-vite library without a bundler (Nx 24.1.0). */
  const NX_LIB_MAIN = [
    "import type { StorybookConfig } from '@storybook/react-vite';",
    "import { mergeConfig } from 'vite';",
    "import react from '@vitejs/plugin-react'",
    '',
    'const config: StorybookConfig = {',
    "  stories: ['../src/lib/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'],",
    '  addons: [],',
    "  framework: { name: '@storybook/react-vite', options: {} },",
    '  viteFinal: async (config) =>',
    '    mergeConfig(config, {',
    '      plugins: [react(), ],',
    '    }),',
    '};',
    '',
    'export default config;',
    '',
  ].join('\n');

  it('a bare rerun finishes the library again without --tailwind, keeps its Tailwind (storybook.tailwind), and changes nothing', () => {
    const tree = withStorybook(viteApps());
    const manifest = JSON.parse(tree.read('package.json', 'utf-8') ?? '{}') as { devDependencies?: Record<string, string> };
    tree.write('package.json', `${JSON.stringify({ ...manifest, devDependencies: { ...manifest.devDependencies, '@vitejs/plugin-react': '^5.2.0' } }, null, 2)}\n`);
    tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src', tags: ['scope:frontend'] }));
    tree.write('libs/ui/src/index.ts', "export * from './lib/ui';\n");
    tree.write('libs/ui/src/lib/ui.tsx', 'export function Ui() { return null; }\n');
    tree.write('libs/ui/.storybook/main.ts', NX_LIB_MAIN);
    tree.write('libs/ui/.storybook/preview.ts', '');
    runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    const wired = tree.read('libs/ui/.storybook/main.ts', 'utf-8');
    expect(wired).toContain('tailwindcss()');
    expect(toolkitConfig(tree)['storybook']).toEqual({ projects: ['@a/ui'], tailwind: ['@a/ui'] });

    const report = runInit(tree, { preset: 'quick-start', frontend: 'react-vite' }, CLEAN);
    const [section] = sectionsOf(report, 'storybook');
    expect(section?.report?.kind === 'storybook' && section.report.report).toMatchObject({ project: '@a/ui', projectType: 'library', refusal: null });
    expect(section?.report?.kind === 'storybook' && section.report.report.tailwindIgnored).toBeUndefined();
    expect(tree.read('libs/ui/.storybook/main.ts', 'utf-8')).toBe(wired);
    expect(report.written).toEqual({ created: [], modified: [] });
  });
});
