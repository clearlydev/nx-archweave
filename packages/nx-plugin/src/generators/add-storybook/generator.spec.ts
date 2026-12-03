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
        'pnpm nx g @nx/storybook:configuration @a/web --uiFramework=@storybook/react-vite',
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
      commands: expect.arrayContaining(['pnpm nx g @nx/storybook:configuration @a/web --uiFramework=@storybook/nextjs']),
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
    expect(report.refusal).toEqual({ reason: 'no-storybook-dependency', project: '@a/web', command: 'npx nx add @nx/storybook' });
    expect(renderAddStorybookReport(report)).toContain('storybook');
  });
});

describe('add-storybook — which app', () => {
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

/** Nx 24's React + Vite app ESLint config after add-fsd-lite --applyEslint. */
const FSD_ESLINT = [
  "import nx from '@nx/eslint-plugin';",
  "import baseConfig from '../../eslint.config.mjs';",
  "import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';",
  '',
  'const eslintConfig = [',
  "    ...nx.configs['flat/react'],",
  '    ...baseConfig,',
  "  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src' }),",
  '];',
  '',
  'export default eslintConfig;',
  '',
].join('\n');

const read = (tree: Tree, path: string) => tree.read(path, 'utf-8');
const outcomes = (report: ReturnType<typeof runAddStorybook>) => Object.fromEntries(report.steps.map((step) => [step.file, step.outcome]));
const devDependencies = (tree: Tree) => (JSON.parse(read(tree, 'package.json') ?? '{}') as { devDependencies?: Record<string, string> }).devDependencies ?? {};
const withEslint = (tree: Tree): Tree => {
  tree.write('apps/web/eslint.config.mjs', FSD_ESLINT);
  return tree;
};
/** As add-tailwind leaves an app: the record, and for React + Vite the app layer's stylesheet. */
const withTailwindRecord = (tree: Tree, options: { stylesheet?: boolean } = {}): Tree => {
  tree.write('toolkit.config.json', JSON.stringify({ tailwind: { projects: ['@a/web'] } }, null, 2) + '\n');
  if (options.stylesheet !== false && tree.exists('apps/web/vite.config.mts')) tree.write('apps/web/src/app/styles/index.css', '@import "tailwindcss";\n');
  return tree;
};

describe('add-storybook — React (Vite)', () => {
  it('wires the Nx 24 app: stories under src, ESLint lines reported, the plugin and the record', () => {
    const tree = withEslint(viteWorkspace({ packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' }));
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/main.ts')).toContain("'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'");
    expect(read(tree, 'apps/web/eslint.config.mjs')).toBe(FSD_ESLINT);
    expect(outcomes(report)).toEqual({ 'apps/web/.storybook/main.ts': 'applied', 'apps/web/eslint.config.mjs': 'not-wired' });
    expect(devDependencies(tree)['eslint-plugin-storybook']).toBe('^10.6.2');
    expect(report).toMatchObject({ dependencies: 'added', added: ['eslint-plugin-storybook'], record: 'created', installCommand: 'pnpm install --no-frozen-lockfile', example: null });
    expect(JSON.parse(read(tree, 'toolkit.config.json') ?? '{}')).toEqual({ storybook: { projects: ['@a/web'] } });
    const text = renderAddStorybookReport(report);
    expect(text).toContain("    import storybook from 'eslint-plugin-storybook';");
    expect(text).toContain("    { ignores: ['storybook-static'] },");
    expect(text).toContain("ESLint doesn't read .gitignore");
    expect(text).toContain('--applyEslint');
  });

  it('--applyEslint writes the three lines after the FSD entry', () => {
    const tree = withEslint(viteWorkspace());
    const report = runAddStorybook(tree, { applyEslint: true });
    const config = read(tree, 'apps/web/eslint.config.mjs') ?? '';
    expect(config).toContain("import storybook from 'eslint-plugin-storybook';");
    expect(config.indexOf('fsdBoundaries({')).toBeLessThan(config.indexOf("{ ignores: ['storybook-static'] },"));
    expect(config).toContain("...storybook.configs['flat/recommended'],");
    expect(outcomes(report)['apps/web/eslint.config.mjs']).toBe('applied');
  });

  it('an unknown ESLint config shape is left alone with the lines to add', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/eslint.config.mjs', 'module.exports = [];\n');
    const report = runAddStorybook(tree, { applyEslint: true });
    expect(read(tree, 'apps/web/eslint.config.mjs')).toBe('module.exports = [];\n');
    expect(report.steps.find((step) => step.file === 'apps/web/eslint.config.mjs')).toMatchObject({ outcome: 'not-wired', reason: 'unknown-eslint-config' });
  });

  it('a stories glob it does not know is reported, the file left alone', () => {
    const tree = viteWorkspace();
    const main = (read(tree, 'apps/web/.storybook/main.ts') ?? '').replace("'../src/app/**/", "'../src/features/**/");
    tree.write('apps/web/.storybook/main.ts', main);
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/main.ts')).toBe(main);
    expect(report.steps.find((step) => step.file === 'apps/web/.storybook/main.ts')).toMatchObject({ outcome: 'not-wired', reason: 'narrow-stories-glob' });
  });

  it('preview imports the stylesheet the app loads Tailwind from', () => {
    const tree = withTailwindRecord(viteWorkspace());
    tree.write('apps/web/index.html', '<link rel="stylesheet" href="/src/styles.css" />\n');
    tree.write('apps/web/src/styles.css', '@import "tailwindcss";\n');
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/styles.css';\n");
    expect(outcomes(report)['apps/web/.storybook/preview.ts']).toBe('applied');
  });

  it('the app layer stylesheet when Tailwind was added by add-tailwind', () => {
    const tree = withTailwindRecord(viteWorkspace());
    runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/styles/index.css';\n");
  });

  it('no Tailwind record: the preview is left alone', () => {
    const tree = viteWorkspace();
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe('');
    expect(outcomes(report)['apps/web/.storybook/preview.ts']).toBeUndefined();
  });

  it("a preview with code gets the import on top", () => {
    const tree = withTailwindRecord(viteWorkspace());
    tree.write('apps/web/.storybook/preview.ts', "import './fonts.css';\nconst preview = {};\nexport default preview;\n");
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/styles/index.css';\nimport './fonts.css';\nconst preview = {};\nexport default preview;\n");
    expect(outcomes(report)['apps/web/.storybook/preview.ts']).toBe('applied');
  });

  it('eslint-plugin-storybook follows the storybook range, and is not added again when declared', () => {
    const tree = viteWorkspace();
    tree.write('package.json', (read(tree, 'package.json') ?? '').replace('"storybook": "^10.6.2"', '"storybook": "~10.7.0"'));
    runAddStorybook(tree, {});
    expect(devDependencies(tree)['eslint-plugin-storybook']).toBe('~10.7.0');
    const again = runAddStorybook(tree, {});
    expect(again.dependencies).toBe('present');
  });

  it('--example creates the button, its story and the shared/ui public API', () => {
    const tree = viteWorkspace();
    const report = runAddStorybook(tree, { example: true });
    expect(report.example).toEqual({
      outcome: 'created',
      files: ['apps/web/src/shared/ui/button/button.stories.tsx', 'apps/web/src/shared/ui/button/button.tsx', 'apps/web/src/shared/ui/index.ts'],
    });
    expect(read(tree, 'apps/web/src/shared/ui/index.ts')).toBe("export { Button } from './button/button';\n");
    const story = read(tree, 'apps/web/src/shared/ui/button/button.stories.tsx') ?? '';
    expect(story).toContain("import type { Meta, StoryObj } from '@storybook/react-vite';");
    expect(story).toContain("title: 'shared/ui/Button',");
    expect(story).toContain('} satisfies Meta<typeof Button>;');
    expect(story).toContain('type Story = StoryObj<typeof meta>;');
    expect(story).toContain('export const Primary = {} satisfies Story;');
    expect(story).not.toContain('autodocs');
  });

  it('--example skips every file when one of them exists', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/shared/ui/index.ts', "export * from './input';\n");
    const report = runAddStorybook(tree, { example: true });
    expect(report.example).toEqual({ outcome: 'skipped', existing: ['apps/web/src/shared/ui/index.ts'] });
    expect(tree.exists('apps/web/src/shared/ui/button/button.tsx')).toBe(false);
    expect(read(tree, 'apps/web/src/shared/ui/index.ts')).toBe("export * from './input';\n");
    expect(renderAddStorybookReport(report)).toContain('apps/web/src/shared/ui/index.ts');
  });

  it('a second run changes nothing', () => {
    const tree = withTailwindRecord(withEslint(viteWorkspace()));
    runAddStorybook(tree, { applyEslint: true, example: true });
    const before = tree.listChanges().map((change) => [change.path, change.content?.toString()]);
    const again = runAddStorybook(tree, { applyEslint: true });
    expect(tree.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);
    expect(new Set(again.steps.map((step) => step.outcome))).toEqual(new Set(['already-applied']));
    expect(again).toMatchObject({ dependencies: 'present', record: 'unchanged' });
  });

  it('a dry run writes nothing and reports what the real run does', () => {
    const dry = withTailwindRecord(withEslint(viteWorkspace()));
    const before = dry.listChanges().map((change) => [change.path, change.content?.toString()]);
    const dryReport = runAddStorybook(dry, { dryRun: true, applyEslint: true, example: true });
    expect(dry.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);
    const real = runAddStorybook(withTailwindRecord(withEslint(viteWorkspace())), { applyEslint: true, example: true });
    const body = (text: string) => text.split('\n').filter((line) => !line.includes('dry-run'));
    expect(body(renderAddStorybookReport(dryReport))).toEqual(body(renderAddStorybookReport(real)));
  });

  it('the same project twice is recorded once', () => {
    const tree = viteWorkspace();
    runAddStorybook(tree, {});
    runAddStorybook(tree, {});
    expect(JSON.parse(read(tree, 'toolkit.config.json') ?? '{}')).toEqual({ storybook: { projects: ['@a/web'] } });
  });

  it('a toolkit.config.json that is not a JSON object is not rewritten and the report says so', () => {
    const tree = viteWorkspace();
    tree.write('toolkit.config.json', '[]\n');
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'toolkit.config.json')).toBe('[]\n');
    expect(renderAddStorybookReport(report)).toContain('not recorded');
  });
});

describe('add-storybook — configs written another way', () => {
  it("an ignore in the root ESLint config counts: --applyEslint adds only the plugin lines", () => {
    const tree = withEslint(viteWorkspace());
    tree.write('eslint.config.mjs', "export default [\n  { ignores: ['**/storybook-static'] },\n];\n");
    runAddStorybook(tree, { applyEslint: true });
    const config = read(tree, 'apps/web/eslint.config.mjs') ?? '';
    expect(config).toContain("import storybook from 'eslint-plugin-storybook';");
    expect(config).not.toContain('storybook-static');
  });

  it('the plugin under another name, with its spread and the ignore: already set up', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/eslint.config.mjs', FSD_ESLINT.replace("import { fsdBoundaries }", "import sb from 'eslint-plugin-storybook';\nimport { fsdBoundaries }").replace('];', "  { ignores: ['**/storybook-static'] },\n  ...sb.configs['flat/recommended'],\n];"));
    const report = runAddStorybook(tree, { applyEslint: true });
    expect(outcomes(report)['apps/web/eslint.config.mjs']).toBe('already-applied');
  });

  it("a Tailwind app whose stylesheet doesn't exist: the preview is left alone and the report says why", () => {
    const tree = withTailwindRecord(viteWorkspace(), { stylesheet: false });
    const report = runAddStorybook(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe('');
    expect(report.steps.find((step) => step.file === 'apps/web/.storybook/preview.ts')).toMatchObject({ outcome: 'not-wired', reason: 'no-tailwind-stylesheet' });
  });

  it("storybook missing: the command uses the workspace's nx", () => {
    const report = runAddStorybook(viteWorkspace({ storybook: false, lockfile: 'pnpm-lock.yaml' }), {});
    expect(renderAddStorybookReport(report)).toContain('pnpm nx add @nx/storybook');
  });
});

describe('add-storybook — Next.js', () => {
  it("keeps Nx's stories glob and imports the root layout's stylesheet in the preview", () => {
    const tree = withTailwindRecord(nextWorkspace());
    const report = runAddStorybook(tree, { example: true });
    expect(outcomes(report)['apps/web/.storybook/main.ts']).toBe('already-applied');
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/global.css';\n");
    expect(read(tree, 'apps/web/src/shared/ui/button/button.stories.tsx')).toContain("from '@storybook/nextjs'");
  });
});

/** `@nx/storybook:configuration --uiFramework=@storybook/react-vite`'s main.ts for a library in a
 * Vite workspace (Nx 24.1.0, measured); a Next workspace's adds tsconfigPaths after react(). */
const NX_LIB_MAIN = [
  '',
  'import { fileURLToPath } from "node:url";',
  'import { dirname } from "node:path";',
  '',
  "import type { StorybookConfig } from '@storybook/react-vite';",
  '',
  "import { mergeConfig } from 'vite';",
  "import react from '@vitejs/plugin-react'",
  '',
  'const config: StorybookConfig = {',
  '  stories: [',
  '    ',
  "    '../src/lib/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'",
  '  ],',
  '  addons: [],',
  '  framework: {',
  "    name: getAbsolutePath('@storybook/react-vite'),",
  '    options: {',
  '      ',
  '    },',
  '  },',
  '  ',
  '  viteFinal: async (config) =>',
  '    mergeConfig(config, {',
  '      ',
  '      resolve: {',
  '',
  '      },',
  '      plugins: [react(), ],',
  '    }),',
  '  ',
  '};',
  '',
  'function getAbsolutePath(value: string): any {',
  '  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));',
  '}',
  '',
  'export default config;',
  '',
].join('\n');

/** Nx 24.1.0's main for a library built with Vite (--bundler=vite): no viteFinal; Storybook
 * loads the library's vite.config.mts. */
const NX_LIB_BUNDLER_VITE_MAIN = NX_LIB_MAIN.replace("import { mergeConfig } from 'vite';\nimport react from '@vitejs/plugin-react'\n", '')
  .replace('    options: {\n      \n    },', "    options: {\n      \n      builder: {\n        viteConfigPath: 'vite.config.mts',\n      },\n      \n    },")
  .replace(/ {2}viteFinal: async \(config\) =>\n[\s\S]*? {4}\}\),\n/, '');
/** Nx 24.1.0's vite.config.mts for that library (the parts the edit reads). */
const NX_LIB_VITE_CONFIG = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  "import react from '@vitejs/plugin-react';",
  "import dts from 'vite-plugin-dts';",
  "import * as path from 'path';",
  '',
  'export default defineConfig(() => ({',
  '  root: import.meta.dirname,',
  "  plugins: [react(), dts({ entryRoot: 'src', tsconfigPath: path.join(import.meta.dirname, 'tsconfig.lib.json') })],",
  '  // worker: {',
  '  //  plugins: [],',
  '  // },',
  '}));',
  '',
].join('\n');

/** Nx 24's React library ESLint config. */
const NX_LIB_ESLINT = [
  "import nx from '@nx/eslint-plugin';",
  "import baseConfig from '../../eslint.config.mjs';",
  '',
  'export default [',
  '  ...baseConfig,',
  "  ...nx.configs['flat/react'],",
  '  {',
  "    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],",
  '    rules: {},',
  '  },',
  '];',
  '',
].join('\n');

/** A react-vite library `libs/ui` (@a/ui) after Nx's Storybook setup. A Vite workspace declares
 * @vitejs/plugin-react; Nx's setup in a Next workspace doesn't add it. */
function withLibrary(tree: Tree, options: { main?: string | null; pluginReact?: boolean } = {}): Tree {
  tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src', tags: ['scope:frontend'] }));
  tree.write('libs/ui/src/index.ts', "export * from './lib/ui';\n");
  tree.write('libs/ui/src/lib/ui.tsx', 'export function Ui() { return null; }\n');
  tree.write('libs/ui/eslint.config.mjs', NX_LIB_ESLINT);
  if (options.main !== null) {
    tree.write('libs/ui/.storybook/main.ts', options.main ?? NX_LIB_MAIN);
    tree.write('libs/ui/.storybook/preview.ts', '');
  }
  if (options.pluginReact ?? true) {
    const pkg = JSON.parse(tree.read('package.json', 'utf-8') ?? '{}') as { devDependencies?: Record<string, string> };
    tree.write('package.json', JSON.stringify({ ...pkg, devDependencies: { ...pkg.devDependencies, '@vitejs/plugin-react': '^5.2.0' } }, null, 2) + '\n');
  }
  return tree;
}
const LIB_TAILWIND_CSS = '@import "tailwindcss";\n@source "../src";\n';

describe('add-storybook — a library named with --project', () => {
  it('wires a library: stories, ESLint lines, record', () => {
    const tree = withLibrary(viteWorkspace());
    const report = runAddStorybook(tree, { project: '@a/ui', applyEslint: true });
    expect(report).toMatchObject({ refusal: null, project: '@a/ui', projectType: 'library', framework: 'react-vite', dependencies: 'added', added: ['eslint-plugin-storybook'], record: 'created', tailwindRecord: null });
    expect(read(tree, 'libs/ui/.storybook/main.ts')).toContain("    '../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n");
    expect(read(tree, 'libs/ui/.storybook/main.ts')).not.toContain('tailwind');
    expect(read(tree, 'libs/ui/eslint.config.mjs')).toContain("...storybook.configs['flat/recommended'],");
    expect(outcomes(report)).toEqual({ 'libs/ui/.storybook/main.ts': 'applied', 'libs/ui/eslint.config.mjs': 'applied' });
    expect(tree.exists('libs/ui/.storybook/tailwind.css')).toBe(false);
    expect(read(tree, 'libs/ui/.storybook/preview.ts')).toBe('');
    expect(JSON.parse(read(tree, 'toolkit.config.json') ?? '{}')).toEqual({ storybook: { projects: ['@a/ui'] } });
    const text = renderAddStorybookReport(report);
    expect(text).toContain('Storybook for @a/ui (React + Vite library):');
    expect(text).toContain('toolkit.config.json: recorded @a/ui under storybook.projects');
  });

  it('--tailwind: viteFinal, tailwind.css, preview, dependencies, record', () => {
    const tree = withLibrary(viteWorkspace());
    const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    const main = read(tree, 'libs/ui/.storybook/main.ts') ?? '';
    expect(main).toContain("import react from '@vitejs/plugin-react'\nimport tailwindcss from '@tailwindcss/vite';\n");
    expect(main).toContain('plugins: [react(), tailwindcss(), ],');
    expect(main).toContain("'../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'");
    expect(read(tree, 'libs/ui/.storybook/tailwind.css')).toBe(LIB_TAILWIND_CSS);
    expect(read(tree, 'libs/ui/.storybook/preview.ts')).toBe("import './tailwind.css';\n");
    expect(devDependencies(tree)).toMatchObject({ tailwindcss: '^4.3.5', '@tailwindcss/vite': '^4.3.5', 'eslint-plugin-storybook': '^10.6.2' });
    expect(report.added).toEqual(['eslint-plugin-storybook', 'tailwindcss', '@tailwindcss/vite']);
    expect(report.steps).toEqual([
      { file: 'libs/ui/.storybook/main.ts', outcome: 'applied' },
      expect.objectContaining({ file: 'libs/ui/eslint.config.mjs', outcome: 'not-wired', reason: 'without-apply-eslint' }),
      { file: 'libs/ui/.storybook/main.ts', outcome: 'applied', what: 'tailwind-plugin' },
      { file: 'libs/ui/.storybook/tailwind.css', outcome: 'created' },
      { file: 'libs/ui/.storybook/preview.ts', outcome: 'applied' },
    ]);
    expect(report.tailwindRecord).toBe('updated');
    expect(JSON.parse(read(tree, 'toolkit.config.json') ?? '{}')).toEqual({ storybook: { projects: ['@a/ui'], tailwind: ['@a/ui'] } });
    const text = renderAddStorybookReport(report);
    expect(text).toContain('  libs/ui/.storybook/main.ts: updated (Tailwind\'s Vite plugin in viteFinal)');
    expect(text).toContain('  libs/ui/.storybook/tailwind.css: created');
    expect(text).toContain('toolkit.config.json: recorded @a/ui under storybook.tailwind — its Storybook loads Tailwind');
  });

  it('an unknown viteFinal shape is reported with the two lines', () => {
    const tree = withLibrary(viteWorkspace(), { main: NX_LIB_MAIN.replace('      plugins: [react(), ],\n', '') });
    const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    expect(read(tree, 'libs/ui/.storybook/main.ts')).not.toContain('tailwindcss');
    expect(report.steps).toContainEqual({
      file: 'libs/ui/.storybook/main.ts',
      outcome: 'not-wired',
      what: 'tailwind-plugin',
      reason: 'no-plugins-array',
      lines: ["import tailwindcss from '@tailwindcss/vite';", "tailwindcss()  // in viteFinal's plugins, after react()"],
    });
    const text = renderAddStorybookReport(report);
    expect(text).toContain("    tailwindcss()  // in viteFinal's plugins, after react()");
    // the rest still goes in, and the library is recorded so doctor reports what is missing
    expect(read(tree, 'libs/ui/.storybook/tailwind.css')).toBe(LIB_TAILWIND_CSS);
    expect(report.tailwindRecord).toBe('updated');
  });

  it("a second run without --tailwind keeps and completes the library's Tailwind", () => {
    const tree = withLibrary(viteWorkspace());
    runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    const main = read(tree, 'libs/ui/.storybook/main.ts');
    tree.write('libs/ui/.storybook/preview.ts', '');
    tree.delete('libs/ui/.storybook/tailwind.css');
    const second = runAddStorybook(tree, { project: '@a/ui' });
    expect(read(tree, 'libs/ui/.storybook/main.ts')).toBe(main);
    expect(read(tree, 'libs/ui/.storybook/preview.ts')).toBe("import './tailwind.css';\n");
    expect(read(tree, 'libs/ui/.storybook/tailwind.css')).toBe(LIB_TAILWIND_CSS);
    expect(second.tailwindRecord).toBe('unchanged');
    const third = runAddStorybook(tree, { project: '@a/ui' });
    expect(third.steps.filter((step) => step.outcome !== 'not-wired').map((step) => step.outcome)).toEqual(['already-applied', 'already-applied', 'already-applied', 'already-applied']);
  });

  it('a tailwind.css that lost its @source gets it back, other rules kept', () => {
    const tree = withLibrary(viteWorkspace());
    tree.write('libs/ui/.storybook/tailwind.css', '@import "tailwindcss";\n.x { color: red; }\n');
    runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    expect(read(tree, 'libs/ui/.storybook/tailwind.css')).toBe('@import "tailwindcss";\n@source "../src";\n.x { color: red; }\n');
  });

  it('--example on a library is reported and skipped', () => {
    const tree = withLibrary(viteWorkspace());
    const report = runAddStorybook(tree, { project: '@a/ui', example: true });
    expect(report.example).toEqual({ outcome: 'not-for-libraries' });
    expect(changedPaths(tree).some((path) => path.includes('shared/ui'))).toBe(false);
    expect(renderAddStorybookReport(report)).toContain('Example (--example): NOT created — --example applies to apps (shared/ui)');
  });

  it('--tailwind on an app writes nothing for it and says why', () => {
    const tree = viteWorkspace();
    const report = runAddStorybook(tree, { tailwind: true });
    expect(report).toMatchObject({ project: '@a/web', projectType: 'application', tailwindIgnored: true, tailwindRecord: null, added: ['eslint-plugin-storybook'] });
    expect(tree.exists('apps/web/.storybook/tailwind.css')).toBe(false);
    expect(read(tree, 'apps/web/.storybook/main.ts')).not.toContain('tailwind');
    expect(JSON.parse(read(tree, 'toolkit.config.json') ?? '{}')).toEqual({ storybook: { projects: ['@a/web'] } });
    expect(renderAddStorybookReport(report)).toContain('--tailwind: not used for an app — apps follow tailwind.projects (add-tailwind); --tailwind applies to libraries.');
  });

  it('a library without .storybook/main: the commands with --project and react-vite, also in a Next workspace', () => {
    const tree = withLibrary(nextWorkspace({ packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' }), { main: null, pluginReact: false });
    const before = changedPaths(tree);
    const report = runAddStorybook(tree, { project: '@a/ui' });
    expect(report.refusal).toEqual({
      reason: 'no-storybook-config',
      project: '@a/ui',
      commands: ['pnpm nx add @nx/storybook', 'pnpm nx g @nx/storybook:configuration @a/ui --uiFramework=@storybook/react-vite', 'pnpm nx g @clearlydev/nx-archweave:add-storybook --project=@a/ui'],
      coreJsPure: null,
    });
    expect(changedPaths(tree)).toEqual(before);
  });

  it('a @storybook/nextjs library Storybook is refused, with the steps that switch it', () => {
    const tree = withLibrary(nextWorkspace({ packageManager: 'pnpm@11.1.0', lockfile: 'pnpm-lock.yaml' }), {
      main: "import type { StorybookConfig } from '@storybook/nextjs';\nconst config: StorybookConfig = {\n  stories: ['../**/*.@(mdx|stories.@(js|jsx|ts|tsx))'],\n  framework: { name: getAbsolutePath('@storybook/nextjs'), options: {} },\n};\nexport default config;\n",
    });
    const before = changedPaths(tree);
    const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    expect(report.refusal).toEqual({
      reason: 'library-framework',
      project: '@a/ui',
      root: 'libs/ui',
      framework: '@storybook/nextjs',
      commands: ['pnpm nx g @nx/storybook:configuration @a/ui --uiFramework=@storybook/react-vite', 'pnpm nx g @clearlydev/nx-archweave:add-storybook --project=@a/ui'],
    });
    expect(changedPaths(tree)).toEqual(before);
    const text = renderAddStorybookReport(report);
    expect(text).toContain("  @a/ui's Storybook uses @storybook/nextjs; add-storybook supports React (Vite) libraries only.");
    expect(text).toContain('    1. Copy anything you changed in libs/ui/.storybook/ somewhere safe.');
    expect(text).toContain('    2. Delete libs/ui/.storybook/ and libs/ui/tsconfig.storybook.json.');
    expect(text).toContain('    3. pnpm nx g @nx/storybook:configuration @a/ui --uiFramework=@storybook/react-vite');
    expect(text).toContain("    4. Nx lists ./tsconfig.storybook.json twice in libs/ui/tsconfig.json's references — remove one, or typecheck fails.");
    expect(text).toContain("    5. Type the stories from '@storybook/react-vite' instead of '@storybook/nextjs'.");
    expect(text).toContain('    6. pnpm nx g @clearlydev/nx-archweave:add-storybook --project=@a/ui');
  });

  it('any other framework is refused in one line, with no switch steps', () => {
    const tree = withLibrary(viteWorkspace(), { main: "import type { StorybookConfig } from '@storybook/vue3-vite';\nconst config: StorybookConfig = {\n  stories: ['../src/**/*.stories.ts'],\n  framework: { name: getAbsolutePath('@storybook/vue3-vite'), options: {} },\n};\nexport default config;\n" });
    const before = changedPaths(tree);
    const report = runAddStorybook(tree, { project: '@a/ui' });
    expect(report.refusal).toEqual({ reason: 'unsupported-library', project: '@a/ui', root: 'libs/ui', framework: '@storybook/vue3-vite' });
    expect(changedPaths(tree)).toEqual(before);
    expect(renderAddStorybookReport(report)).toBe("add-storybook refused — nothing was written.\n  @a/ui's Storybook uses @storybook/vue3-vite; add-storybook supports React (Vite) libraries only.");
  });

  it('a backend library is refused as one', () => {
    const tree = withLibrary(viteWorkspace());
    tree.write('libs/ui/project.json', JSON.stringify({ name: '@a/ui', projectType: 'library', sourceRoot: 'libs/ui/src', tags: ['scope:backend'] }));
    const report = runAddStorybook(tree, { project: '@a/ui' });
    expect(report.refusal).toEqual({ reason: 'backend-library', project: '@a/ui' });
    expect(renderAddStorybookReport(report)).toContain('  @a/ui is a backend library; add-storybook takes frontend apps and React (Vite) libraries.');
  });

  it('a rerun puts back a tailwindcss() call removed by hand, with no second import', () => {
    const tree = withLibrary(viteWorkspace());
    runAddStorybook(tree, { project: '@a/ui', tailwind: true });
    const wired = read(tree, 'libs/ui/.storybook/main.ts') ?? '';
    tree.write('libs/ui/.storybook/main.ts', wired.replace('tailwindcss(), ', ''));
    const report = runAddStorybook(tree, { project: '@a/ui' });
    expect(read(tree, 'libs/ui/.storybook/main.ts')).toBe(wired);
    expect(report.steps).toContainEqual({ file: 'libs/ui/.storybook/main.ts', outcome: 'applied', what: 'tailwind-plugin' });
  });

  describe('a library built with Vite (no viteFinal; Storybook loads its vite.config)', () => {
    const bundled = (config: string | null = NX_LIB_VITE_CONFIG): Tree => {
      const tree = withLibrary(viteWorkspace(), { main: NX_LIB_BUNDLER_VITE_MAIN });
      if (config !== null) tree.write('libs/ui/vite.config.mts', config);
      return tree;
    };

    it("--tailwind puts the plugin in the library's vite.config.mts, and leaves main's framework alone", () => {
      const tree = bundled();
      const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
      const config = read(tree, 'libs/ui/vite.config.mts') ?? '';
      expect(config).toContain("import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\n");
      expect(config).toContain('  plugins: [react(), tailwindcss(), dts({');
      const main = read(tree, 'libs/ui/.storybook/main.ts') ?? '';
      expect(main).not.toContain('tailwind');
      expect(main).toContain("viteConfigPath: 'vite.config.mts',");
      expect(report.steps).toContainEqual({ file: 'libs/ui/vite.config.mts', outcome: 'applied', what: 'tailwind-plugin-vite-config' });
      expect(read(tree, 'libs/ui/.storybook/tailwind.css')).toBe(LIB_TAILWIND_CSS);
      expect(read(tree, 'libs/ui/.storybook/preview.ts')).toBe("import './tailwind.css';\n");
      const text = renderAddStorybookReport(report);
      expect(text).toContain("  libs/ui/vite.config.mts: updated (Tailwind's Vite plugin — its Storybook loads this config through viteConfigPath)");
      expect(text).not.toContain('viteFinal');
      expect(runAddStorybook(tree, { project: '@a/ui' }).steps).toContainEqual({ file: 'libs/ui/vite.config.mts', outcome: 'already-applied', what: 'tailwind-plugin-vite-config' });
    });

    it('a vite config it cannot edit, or one that is missing, is reported with the lines for that file, not for viteFinal', () => {
      const unknown = runAddStorybook(bundled(NX_LIB_VITE_CONFIG.replace('react(), ', '')), { project: '@a/ui', tailwind: true });
      expect(unknown.steps).toContainEqual({
        file: 'libs/ui/vite.config.mts',
        outcome: 'not-wired',
        what: 'tailwind-plugin-vite-config',
        reason: 'no-react-plugin',
        lines: ["import tailwindcss from '@tailwindcss/vite';", 'tailwindcss()  // in its plugins array, right after react()'],
      });
      const missing = runAddStorybook(bundled(null), { project: '@a/ui', tailwind: true });
      expect(missing.steps).toContainEqual(expect.objectContaining({ file: 'libs/ui/vite.config.mts', outcome: 'not-wired', reason: 'no-vite-config' }));
      for (const report of [unknown, missing]) expect(renderAddStorybookReport(report)).not.toContain('viteFinal');
      expect(renderAddStorybookReport(missing)).toContain('  libs/ui/vite.config.mts: NOT changed — no such file (.storybook/main names it as viteConfigPath). Add this yourself:');
    });

    const NO_TARGET_MAIN = NX_LIB_BUNDLER_VITE_MAIN.replace("      builder: {\n        viteConfigPath: 'vite.config.mts',\n      },\n", '');

    it("a main with neither viteFinal nor viteConfigPath: the plugin goes in the library's one vite.config, which its Storybook loads by default", () => {
      const tree = bundled();
      tree.write('libs/ui/.storybook/main.ts', NO_TARGET_MAIN);
      const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
      expect(read(tree, 'libs/ui/vite.config.mts')).toContain('  plugins: [react(), tailwindcss(), dts({');
      expect(read(tree, 'libs/ui/.storybook/main.ts')).not.toContain('tailwind');
      expect(report.steps).toContainEqual({ file: 'libs/ui/vite.config.mts', outcome: 'applied', what: 'tailwind-plugin-default-vite-config' });
      expect(renderAddStorybookReport(report)).toContain(
        "  libs/ui/vite.config.mts: updated (Tailwind's Vite plugin — .storybook/main names no viteConfigPath, so its Storybook loads this config)",
      );
      expect(runAddStorybook(tree, { project: '@a/ui' }).steps).toContainEqual({ file: 'libs/ui/vite.config.mts', outcome: 'already-applied', what: 'tailwind-plugin-default-vite-config' });
    });

    it('a main with neither viteFinal nor viteConfigPath, and no vite.config or several, says where the plugin goes without naming viteFinal', () => {
      const several = bundled();
      several.write('libs/ui/vite.config.ts', NX_LIB_VITE_CONFIG);
      for (const tree of [bundled(null), several]) {
        tree.write('libs/ui/.storybook/main.ts', NO_TARGET_MAIN);
        const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
        expect(report.steps).toContainEqual(expect.objectContaining({ file: 'libs/ui/.storybook/main.ts', reason: 'no-vite-target' }));
        expect(renderAddStorybookReport(report)).toContain(
          '  libs/ui/.storybook/main.ts: NOT changed — no viteFinal or viteConfigPath in .storybook/main, and no single vite.config in the library, to add the plugin to. Add this yourself:',
        );
      }
      expect(read(several, 'libs/ui/vite.config.mts')).toBe(NX_LIB_VITE_CONFIG);
      expect(read(several, 'libs/ui/vite.config.ts')).toBe(NX_LIB_VITE_CONFIG);
    });

    it('a main with neither viteFinal nor viteConfigPath, and no vite.config, says where the plugin goes without naming viteFinal', () => {
      const tree = bundled(null);
      tree.write('libs/ui/.storybook/main.ts', NO_TARGET_MAIN);
      const report = runAddStorybook(tree, { project: '@a/ui', tailwind: true });
      expect(report.steps).toContainEqual({
        file: 'libs/ui/.storybook/main.ts',
        outcome: 'not-wired',
        what: 'tailwind-plugin',
        reason: 'no-vite-target',
        lines: ["import tailwindcss from '@tailwindcss/vite';", 'tailwindcss()  // in the plugins of the Vite config this Storybook uses'],
      });
      const text = renderAddStorybookReport(report);
      expect(text).toContain('    tailwindcss()  // in the plugins of the Vite config this Storybook uses');
      expect(text).not.toContain('viteFinal\'s plugins');
    });
  });

  it('@vitejs/plugin-react is added at ^5.2.0 only when main.ts imports it and no package.json has it', () => {
    const next = withLibrary(nextWorkspace(), { pluginReact: false });
    const report = runAddStorybook(next, { project: '@a/ui' });
    expect(devDependencies(next)['@vitejs/plugin-react']).toBe('^5.2.0');
    expect(report).toMatchObject({ added: ['eslint-plugin-storybook', '@vitejs/plugin-react'], pluginReact: true });
    expect(renderAddStorybookReport(report)).toContain("  @vitejs/plugin-react: Nx's library setup imports it but didn't add it; ^5.2.0 works with the Vite it installs.");

    const declared = withLibrary(nextWorkspace(), { pluginReact: false });
    declared.write('libs/ui/package.json', JSON.stringify({ name: '@a/ui', devDependencies: { '@vitejs/plugin-react': '^4.0.0' } }));
    expect(runAddStorybook(declared, { project: '@a/ui' })).toMatchObject({ added: ['eslint-plugin-storybook'], pluginReact: false });

    const notImported = withLibrary(nextWorkspace(), { pluginReact: false, main: NX_LIB_MAIN.replace("import react from '@vitejs/plugin-react'\n", '').replace('plugins: [react(), ],', 'plugins: [],') });
    expect(runAddStorybook(notImported, { project: '@a/ui' })).toMatchObject({ added: ['eslint-plugin-storybook'], pluginReact: false });

    const vite = withLibrary(viteWorkspace());
    expect(runAddStorybook(vite, { project: '@a/ui' })).toMatchObject({ pluginReact: false });
  });

  it('dry run equals the real run', () => {
    const dry = withLibrary(viteWorkspace());
    const before = changedPaths(dry);
    const dryReport = runAddStorybook(dry, { project: '@a/ui', tailwind: true, applyEslint: true, dryRun: true });
    expect(changedPaths(dry)).toEqual(before);
    const real = runAddStorybook(withLibrary(viteWorkspace()), { project: '@a/ui', tailwind: true, applyEslint: true });
    expect({ ...dryReport, dryRun: false }).toEqual(real);
  });
});
