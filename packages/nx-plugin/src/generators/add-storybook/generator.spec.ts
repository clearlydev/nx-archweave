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
    expect(report).toMatchObject({ dependencies: 'added', added: ['eslint-plugin-storybook'], record: 'created', installCommand: 'pnpm install', example: null });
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
