import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { runAddTailwind, tailwindStylesheet } from './generator.ts';
import { renderAddTailwindReport } from './render.ts';

const NX24_VITE = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  "import react from '@vitejs/plugin-react';",
  "import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';",
  '',
  'export default defineConfig(() => ({',
  '  root: import.meta.dirname,',
  '  plugins: [react(), nxReadySignal()],',
  '}));',
  '',
].join('\n');
const NX24_APP = "// Uncomment this line to use CSS modules\n// import styles from './app.module.css';\nimport NxWelcome from \"./nx-welcome\";\n\nexport function App() {\n  return <NxWelcome title=\"@a/web\"/>;\n}\n\nexport default App;\n";
const LAYOUT = "import './global.css';\n\nexport default function RootLayout({ children }: { children: React.ReactNode }) {\n  return <html><body>{children}</body></html>;\n}\n";
const SASS_LINK = 'https://tailwindcss.com/docs/compatibility#sass-less-and-stylus';

function viteWorkspace(options: { root?: string } = {}): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('package.json', JSON.stringify({ name: '@a/source', private: true, devDependencies: { react: '19.0.0', vite: '^8.0.0' } }, null, 2) + '\n');
  const root = options.root ?? 'apps/web';
  const prefix = root === '.' ? '' : `${root}/`;
  tree.write(`${prefix}project.json`, JSON.stringify({ name: '@a/web', projectType: 'application', sourceRoot: `${prefix}src` }));
  tree.write(`${prefix}vite.config.mts`, NX24_VITE);
  tree.write(`${prefix}index.html`, '<link rel="stylesheet" href="/src/styles.css" />\n<script type="module" src="/src/main.tsx"></script>\n');
  tree.write(`${prefix}src/styles.css`, '/* You can add global styles to this file */\n');
  tree.write(`${prefix}src/main.tsx`, "import App from './app/app';\n");
  tree.write(`${prefix}src/app/app.tsx`, NX24_APP);
  return tree;
}

function nextWorkspace(): Tree {
  const tree = createTreeWithEmptyWorkspace();
  tree.write('package.json', JSON.stringify({ name: '@a/source', private: true, dependencies: { next: '~16.4.1', react: '19.0.0' } }, null, 2) + '\n');
  tree.write('apps/web/project.json', JSON.stringify({ name: '@a/web', projectType: 'application', sourceRoot: 'apps/web' }));
  tree.write('apps/web/next.config.js', 'module.exports = {};\n');
  tree.write('apps/web/src/app/layout.tsx', LAYOUT);
  tree.write('apps/web/src/app/global.css', 'html { color: black; }\n');
  tree.write('apps/web/src/app/page.tsx', 'export default function Index() { return null; }\n');
  return tree;
}

const read = (tree: Tree, path: string) => tree.read(path, 'utf-8');
const devDependencies = (tree: Tree) => (JSON.parse(read(tree, 'package.json') ?? '{}') as { devDependencies?: Record<string, string> }).devDependencies ?? {};
const toolkitConfig = (tree: Tree) => JSON.parse(read(tree, 'toolkit.config.json') ?? 'null') as unknown;
const outcomes = (report: ReturnType<typeof runAddTailwind>) => Object.fromEntries(report.steps.map((step) => [step.file, step.outcome]));

describe('add-tailwind — React (Vite)', () => {
  it('wires the Nx 24 app: plugin, stylesheet, import, dependencies and the record', () => {
    const tree = viteWorkspace();
    const report = runAddTailwind(tree, {});
    expect(report.refusal).toBeNull();
    expect(outcomes(report)).toEqual({
      'apps/web/vite.config.mts': 'applied',
      'apps/web/src/app/styles/index.css': 'created',
      'apps/web/src/app/app.tsx': 'applied',
    });
    expect(read(tree, 'apps/web/vite.config.mts')).toContain('plugins: [react(), tailwindcss(), nxReadySignal()]');
    expect(read(tree, 'apps/web/src/app/styles/index.css')).toBe('@import "tailwindcss";\n@source "../../../../../libs";\n');
    expect(read(tree, 'apps/web/src/app/app.tsx')).toBe(`import './styles/index.css';\n${NX24_APP}`);
    expect(devDependencies(tree)).toMatchObject({ tailwindcss: '^4.3.5', '@tailwindcss/vite': '^4.3.5' });
    expect(report.added).toEqual(['tailwindcss', '@tailwindcss/vite']);
    expect(report.record).toBe('created');
    expect(toolkitConfig(tree)).toEqual({ tailwind: { projects: ['@a/web'] } });
  });

  it("wires Nx 23's vite config shape", () => {
    const tree = viteWorkspace();
    tree.write('apps/web/vite.config.mts', NX24_VITE.replace("import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';\n", '').replace('[react(), nxReadySignal()]', '[react()]'));
    runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/vite.config.mts')).toContain('plugins: [react(), tailwindcss()]');
  });

  it('a second run changes nothing', () => {
    const tree = viteWorkspace();
    runAddTailwind(tree, {});
    const before = tree.listChanges().map((change) => [change.path, change.content?.toString()]);
    const again = runAddTailwind(tree, {});
    expect(tree.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);
    expect(new Set(again.steps.map((step) => step.outcome))).toEqual(new Set(['already-applied']));
    expect(again.dependencies).toBe('present');
    expect(again.record).toBe('unchanged');
  });

  it('no app module: that step is left to the user with the line to add, the rest is applied', () => {
    const tree = viteWorkspace();
    tree.delete('apps/web/src/app/app.tsx');
    const report = runAddTailwind(tree, {});
    const step = report.steps.find((s) => s.file === 'apps/web/src/app/app.tsx');
    expect(step).toEqual({ file: 'apps/web/src/app/app.tsx', outcome: 'not-wired', reason: 'no-app-module', lines: ["import './styles/index.css';"] });
    expect(outcomes(report)['apps/web/vite.config.mts']).toBe('applied');
    expect(report.record).toBe('created');
    expect(renderAddTailwindReport(report)).toContain("    import './styles/index.css';");
  });

  it('an unknown vite config shape is left alone, with the lines to add', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/vite.config.mts', "export default { build: {} };\n");
    const report = runAddTailwind(tree, {});
    expect(report.steps.find((s) => s.file === 'apps/web/vite.config.mts')).toMatchObject({ outcome: 'not-wired', reason: 'no-plugins-array' });
    expect(read(tree, 'apps/web/vite.config.mts')).toBe("export default { build: {} };\n");
    expect(renderAddTailwindReport(report)).toContain("import tailwindcss from '@tailwindcss/vite';");
  });

  it('a vite config calling the plugin outside its plugins array is left alone, and the report says why', () => {
    const tree = viteWorkspace();
    const hoisted = NX24_VITE.replace("import react from '@vitejs/plugin-react';", "import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\nconst tw = tailwindcss();");
    tree.write('apps/web/vite.config.mts', hoisted);
    const report = runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/vite.config.mts')).toBe(hoisted);
    expect(renderAddTailwindReport(report)).toContain('apps/web/vite.config.mts: NOT changed — tailwindcss() is called outside the plugins array.');
  });

  it('already wired by hand: no file changes, only the record', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/vite.config.mts', NX24_VITE.replace("import react from '@vitejs/plugin-react';", "import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';").replace('[react(), ', '[react(), tailwindcss(), '));
    tree.write('apps/web/src/app/styles/index.css', '@import "tailwindcss";\n@source "../../../../../libs";\n');
    tree.write('apps/web/src/app/app.tsx', `import './styles/index.css';\n${NX24_APP}`);
    tree.write('package.json', JSON.stringify({ name: '@a/source', devDependencies: { react: '19.0.0', tailwindcss: '^4.1.0', '@tailwindcss/vite': '^4.1.0' } }));
    const report = runAddTailwind(tree, {});
    expect(new Set(report.steps.map((step) => step.outcome))).toEqual(new Set(['already-applied']));
    expect(report.dependencies).toBe('present');
    expect(report.record).toBe('created');
  });

  it('Tailwind already loaded from the stylesheet index.html links: that file gets the @source, nothing new is created', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/styles.css', '@import "tailwindcss";\nbody { margin: 0; }\n');
    const report = runAddTailwind(tree, {});
    expect(tree.exists('apps/web/src/app/styles/index.css')).toBe(false);
    expect(read(tree, 'apps/web/src/app/app.tsx')).toBe(NX24_APP);
    expect(read(tree, 'apps/web/src/styles.css')).toBe('@import "tailwindcss";\n@source "../../../libs";\nbody { margin: 0; }\n');
    expect(outcomes(report)).toEqual({ 'apps/web/vite.config.mts': 'applied', 'apps/web/src/styles.css': 'applied' });
    expect(devDependencies(tree)).toMatchObject({ tailwindcss: '^4.3.5', '@tailwindcss/vite': '^4.3.5' });
    expect(report.record).toBe('created');
    expect(renderAddTailwindReport(report)).toContain('The app already imports Tailwind from apps/web/src/styles.css, so that file was used');
  });

  it('Tailwind already loaded from a stylesheet a module imports: that file is used', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/main.tsx', "import './tailwind.css';\nimport App from './app/app';\n");
    tree.write('apps/web/src/tailwind.css', '@import "tailwindcss";\n');
    const report = runAddTailwind(tree, {});
    expect(tree.exists('apps/web/src/app/styles/index.css')).toBe(false);
    expect(read(tree, 'apps/web/src/app/app.tsx')).toBe(NX24_APP);
    expect(read(tree, 'apps/web/src/tailwind.css')).toBe('@import "tailwindcss";\n@source "../../../libs";\n');
    expect(outcomes(report)['apps/web/src/tailwind.css']).toBe('applied');
  });

  it('the app-layer stylesheet already loaded from another module: app.tsx is left alone', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/main.tsx', "import './app/styles/index.css';\nimport App from './app/app';\n");
    tree.write('apps/web/src/app/styles/index.css', 'body {}\n');
    const report = runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/src/app/app.tsx')).toBe(NX24_APP);
    expect(read(tree, 'apps/web/src/app/styles/index.css')).toBe('@import "tailwindcss";\n@source "../../../../../libs";\nbody {}\n');
    expect(outcomes(report)).toEqual({ 'apps/web/vite.config.mts': 'applied', 'apps/web/src/app/styles/index.css': 'applied' });
  });

  it('dependencies the app declares in its own package.json are not added again at the root', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/package.json', JSON.stringify({ name: '@a/web', devDependencies: { tailwindcss: '^4.1.0', '@tailwindcss/vite': '^4.1.0' } }));
    const rootBefore = read(tree, 'package.json');
    const report = runAddTailwind(tree, {});
    expect(report.dependencies).toBe('present');
    expect(read(tree, 'package.json')).toBe(rootBefore);
    expect(report.installCommand).toBeNull();
  });

  it("Tailwind's split imports (no Preflight) in a linked stylesheet: that file is used, no full import is added", () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/styles.css', '@import "tailwindcss/theme.css" layer(theme);\n@import "tailwindcss/utilities.css" layer(utilities);\n');
    runAddTailwind(tree, {});
    expect(tree.exists('apps/web/src/app/styles/index.css')).toBe(false);
    expect(read(tree, 'apps/web/src/styles.css')).not.toContain('@import "tailwindcss";');
  });

  it('Tailwind already loaded by hand: a second run changes nothing', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/styles.css', '@import "tailwindcss";\n');
    runAddTailwind(tree, {});
    const before = tree.listChanges().map((change) => [change.path, change.content?.toString()]);
    const again = runAddTailwind(tree, {});
    expect(tree.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);
    expect(new Set(again.steps.map((step) => step.outcome))).toEqual(new Set(['already-applied']));
    expect(again.dependencies).toBe('present');
    expect(again.record).toBe('unchanged');
  });

  it('workspaceLayout.libsDir is followed', () => {
    const tree = viteWorkspace();
    tree.write('nx.json', JSON.stringify({ workspaceLayout: { libsDir: 'packages' } }));
    runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/src/app/styles/index.css')).toContain('@source "../../../../../packages";');
  });

  it('standalone app at the workspace root', () => {
    const tree = viteWorkspace({ root: '.' });
    const report = runAddTailwind(tree, {});
    expect(outcomes(report)).toMatchObject({ 'vite.config.mts': 'applied', 'src/app/styles/index.css': 'created', 'src/app/app.tsx': 'applied' });
    expect(read(tree, 'src/app/styles/index.css')).toContain('@source "../../../libs";');
  });
});

describe('add-tailwind — a Storybook add-storybook recorded', () => {
  const withStorybook = (tree: Tree, preview: string | null = ''): Tree => {
    tree.write('toolkit.config.json', JSON.stringify({ storybook: { projects: ['@a/web'] } }, null, 2) + '\n');
    if (preview !== null) tree.write('apps/web/.storybook/preview.ts', preview);
    return tree;
  };

  it('add-tailwind after add-storybook adds the preview import once', () => {
    const tree = withStorybook(viteWorkspace());
    const report = runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/styles/index.css';\n");
    expect(outcomes(report)['apps/web/.storybook/preview.ts']).toBe('applied');
    const again = runAddTailwind(tree, {});
    expect(outcomes(again)['apps/web/.storybook/preview.ts']).toBe('already-applied');
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/styles/index.css';\n");
  });

  it('the preview imports the hand-wired stylesheet, above its other imports', () => {
    const tree = withStorybook(viteWorkspace(), "import './fonts.css';\nexport default {};\n");
    tree.write('apps/web/src/styles.css', '@import "tailwindcss";\n');
    runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/styles.css';\nimport './fonts.css';\nexport default {};\n");
  });

  it('no Storybook record: no preview step', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/.storybook/preview.ts', '');
    const report = runAddTailwind(tree, {});
    expect(outcomes(report)['apps/web/.storybook/preview.ts']).toBeUndefined();
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe('');
  });

  it('recorded but no preview file: the line is reported', () => {
    const report = runAddTailwind(withStorybook(viteWorkspace(), null), {});
    expect(report.steps.find((step) => step.file === 'apps/web/.storybook/preview.ts')).toMatchObject({ outcome: 'not-wired', reason: 'no-preview', lines: ["import '../src/app/styles/index.css';"] });
  });

  it("Next.js: the root layout's stylesheet", () => {
    const tree = nextWorkspace();
    tree.write('toolkit.config.json', JSON.stringify({ storybook: { projects: ['@a/web'] } }));
    tree.write('apps/web/.storybook/preview.ts', '');
    runAddTailwind(tree, {});
    expect(read(tree, 'apps/web/.storybook/preview.ts')).toBe("import '../src/app/global.css';\n");
  });
});

describe('add-tailwind — Next.js', () => {
  it('creates the PostCSS config and loads Tailwind from the stylesheet the root layout imports', () => {
    const tree = nextWorkspace();
    const report = runAddTailwind(tree, {});
    expect(outcomes(report)).toEqual({ 'apps/web/postcss.config.mjs': 'created', 'apps/web/src/app/global.css': 'applied' });
    expect(read(tree, 'apps/web/postcss.config.mjs')).toBe("const config = {\n  plugins: {\n    '@tailwindcss/postcss': {},\n  },\n};\n\nexport default config;\n");
    expect(read(tree, 'apps/web/src/app/global.css')).toBe('@import "tailwindcss";\n@source "../../../../libs";\nhtml { color: black; }\n');
    expect(read(tree, 'apps/web/src/app/layout.tsx')).toBe(LAYOUT);
    expect(report.added).toEqual(['tailwindcss', '@tailwindcss/postcss', 'postcss']);
  });

  it('an existing PostCSS config without Tailwind is left alone', () => {
    const tree = nextWorkspace();
    tree.write('apps/web/postcss.config.js', 'module.exports = { plugins: { autoprefixer: {} } };\n');
    const report = runAddTailwind(tree, {});
    expect(report.steps.find((s) => s.file === 'apps/web/postcss.config.js')).toMatchObject({ outcome: 'not-wired', reason: 'postcss-config-without-tailwind' });
    expect(read(tree, 'apps/web/postcss.config.js')).toBe('module.exports = { plugins: { autoprefixer: {} } };\n');
    expect(tree.exists('apps/web/postcss.config.mjs')).toBe(false);
  });

  it('a root layout importing two stylesheets is left to the user', () => {
    const tree = nextWorkspace();
    tree.write('apps/web/src/app/layout.tsx', `import './reset.css';\n${LAYOUT}`);
    const report = runAddTailwind(tree, {});
    expect(report.steps.find((s) => s.file === 'apps/web/src/app/layout.tsx')).toMatchObject({ outcome: 'not-wired', reason: 'several-css-imports' });
    expect(read(tree, 'apps/web/src/app/global.css')).toBe('html { color: black; }\n');
  });

  it('the lines left to the user are only lines to add; where they go is said apart', () => {
    const tree = nextWorkspace();
    tree.write('apps/web/src/app/layout.tsx', `import './reset.css';\n${LAYOUT}`);
    const report = runAddTailwind(tree, {});
    expect(report.steps.find((s) => s.file === 'apps/web/src/app/layout.tsx')).toMatchObject({
      lines: ['@import "tailwindcss";', '@source "../../../../libs";'],
      target: 'the stylesheet the root layout imports',
    });
    const text = renderAddTailwindReport(report);
    expect(text).toContain('Add these lines to the stylesheet the root layout imports:\n    @import "tailwindcss";\n    @source "../../../../libs";');
    expect(text).not.toContain('(in the stylesheet');
  });
});

describe('add-tailwind — refusals write nothing and record nothing', () => {
  const untouched = (tree: Tree, run: () => ReturnType<typeof runAddTailwind>) => {
    const before = tree.listChanges().map((change) => [change.path, change.content?.toString()]);
    const report = run();
    expect(tree.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);
    return report;
  };

  it('Tailwind v3 in package.json', () => {
    const tree = viteWorkspace();
    tree.write('package.json', JSON.stringify({ devDependencies: { react: '19.0.0', tailwindcss: '^3.4.0' } }));
    expect(untouched(tree, () => runAddTailwind(tree, {})).refusal).toEqual({ reason: 'tailwind-v3', evidence: ['package.json: tailwindcss ^3.4.0'] });
  });

  it('a tailwind.config.js', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/tailwind.config.js', 'module.exports = {};\n');
    expect(untouched(tree, () => runAddTailwind(tree, {})).refusal).toEqual({ reason: 'tailwind-v3', evidence: ['apps/web/tailwind.config.js'] });
  });

  it('Sass global styles (React + Vite): the stylesheet index.html links', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/index.html', '<link rel="stylesheet" href="/src/styles.scss" />\n');
    const report = untouched(tree, () => runAddTailwind(tree, {}));
    expect(report.refusal).toEqual({ reason: 'sass', evidence: ['apps/web/index.html links /src/styles.scss'] });
    const text = renderAddTailwindReport(report);
    expect(text).toContain(SASS_LINK);
    expect(text).toContain('nothing was written');
  });

  it('Sass global styles (React + Vite): a styles.scss next to the app code, or one main.tsx imports', () => {
    const file = viteWorkspace();
    file.write('apps/web/src/styles.scss', 'body {}\n');
    expect(untouched(file, () => runAddTailwind(file, {})).refusal).toMatchObject({ reason: 'sass', evidence: ['apps/web/src/styles.scss'] });

    const imported = viteWorkspace();
    imported.write('apps/web/src/main.tsx', "import './global.sass';\nimport App from './app/app';\n");
    expect(untouched(imported, () => runAddTailwind(imported, {})).refusal).toMatchObject({ reason: 'sass', evidence: ['apps/web/src/main.tsx imports ./global.sass'] });
  });

  it('Sass global styles (Next.js): the root layout imports a .scss', () => {
    const tree = nextWorkspace();
    tree.write('apps/web/src/app/layout.tsx', LAYOUT.replace('./global.css', './global.scss'));
    expect(untouched(tree, () => runAddTailwind(tree, {})).refusal).toEqual({ reason: 'sass', evidence: ['apps/web/src/app/layout.tsx imports ./global.scss'] });
  });

  it('a component-level *.module.scss alone is not Sass global styles', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/app/app.module.scss', '.page {}\n');
    expect(runAddTailwind(tree, {}).refusal).toBeNull();
  });

  it('two frontend apps without a record or --project: the candidates and --project', () => {
    const tree = viteWorkspace();
    tree.write('apps/admin/project.json', JSON.stringify({ name: '@a/admin', projectType: 'application', sourceRoot: 'apps/admin/src' }));
    tree.write('apps/admin/vite.config.mts', NX24_VITE);
    const report = untouched(tree, () => runAddTailwind(tree, {}));
    expect(report.refusal).toEqual({ reason: 'ambiguous-frontend', candidates: ['@a/admin', '@a/web'] });
    const text = renderAddTailwindReport(report);
    expect(text).toContain('--project');
    expect(text).toContain('@a/admin');
  });

  it('--project on the same workspace applies to that app only', () => {
    const tree = viteWorkspace();
    tree.write('apps/admin/project.json', JSON.stringify({ name: '@a/admin', projectType: 'application', sourceRoot: 'apps/admin/src' }));
    tree.write('apps/admin/vite.config.mts', NX24_VITE);
    tree.write('apps/admin/src/app/app.tsx', NX24_APP);
    const report = runAddTailwind(tree, { project: '@a/admin' });
    expect(report.project).toBe('@a/admin');
    expect(read(tree, 'apps/web/vite.config.mts')).toBe(NX24_VITE);
    expect(read(tree, 'apps/admin/vite.config.mts')).toContain('tailwindcss()');
  });

  it('an Expo app and a backend --project', () => {
    const expo = createTreeWithEmptyWorkspace();
    expo.write('apps/mobile/project.json', JSON.stringify({ name: '@a/mobile', projectType: 'application', sourceRoot: 'apps/mobile/src' }));
    expo.write('apps/mobile/app.json', JSON.stringify({ expo: { name: 'mobile' } }));
    expect(untouched(expo, () => runAddTailwind(expo, {})).refusal).toMatchObject({ reason: 'unsupported-framework', framework: 'expo' });

    const backend = viteWorkspace();
    backend.write('apps/api/project.json', JSON.stringify({ name: '@a/api', projectType: 'application', sourceRoot: 'apps/api/src' }));
    expect(untouched(backend, () => runAddTailwind(backend, { project: '@a/api' })).refusal).toMatchObject({ reason: 'not-a-frontend', project: '@a/api' });
  });
});

describe('add-tailwind — dry run and the record', () => {
  it('a dry run writes nothing and reports what the real run does', () => {
    const dry = viteWorkspace();
    const before = dry.listChanges().map((change) => [change.path, change.content?.toString()]);
    const dryReport = runAddTailwind(dry, { dryRun: true });
    expect(dry.listChanges().map((change) => [change.path, change.content?.toString()])).toEqual(before);

    const real = viteWorkspace();
    const realReport = runAddTailwind(real, {});
    const body = (text: string) => text.split('\n').filter((line) => !line.includes('dry-run'));
    expect(body(renderAddTailwindReport(dryReport))).toEqual(body(renderAddTailwindReport(realReport)));
  });

  it('reports not recorded when toolkit.config.json is not a JSON object', () => {
    const tree = viteWorkspace();
    tree.write('toolkit.config.json', '[]\n');
    const report = runAddTailwind(tree, {});
    expect(report.record).toBe('unrecognized');
    expect(read(tree, 'toolkit.config.json')).toBe('[]\n');
    expect(outcomes(report)['apps/web/vite.config.mts']).toBe('applied');
    expect(renderAddTailwindReport(report)).toContain('not recorded');
  });

  it("not recorded and a step left to the user: the report doesn't claim the app is recorded", () => {
    const tree = viteWorkspace();
    tree.write('toolkit.config.json', '[]\n');
    tree.delete('apps/web/src/app/app.tsx');
    const text = renderAddTailwindReport(runAddTailwind(tree, {}));
    expect(text).toContain('not recorded');
    expect(text).not.toContain('The app is recorded');
    expect(text).toContain('Some files were left for you (above).');
  });

  it('says so when a non-object "tailwind" value is replaced by the project list', () => {
    const tree = viteWorkspace();
    tree.write('toolkit.config.json', '{ "tailwind": true }\n');
    const report = runAddTailwind(tree, {});
    expect(report.replacedSection).toBe(true);
    expect(toolkitConfig(tree)).toEqual({ tailwind: { projects: ['@a/web'] } });
    expect(renderAddTailwindReport(report)).toContain('"tailwind" was not an object');
  });

  it('prints the install command when dependencies were added, and not otherwise', () => {
    const tree = viteWorkspace();
    tree.write('pnpm-lock.yaml', '');
    const first = runAddTailwind(tree, {});
    expect(renderAddTailwindReport(first)).toContain('pnpm install');
    expect(renderAddTailwindReport(runAddTailwind(tree, {}))).not.toContain('pnpm install');
  });
});

describe('tailwindStylesheet', () => {
  it('is the app layer stylesheet for React + Vite and the root layout one for Next.js', () => {
    expect(tailwindStylesheet(viteWorkspace(), { root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'react-vite' })).toBe('apps/web/src/app/styles/index.css');
    expect(tailwindStylesheet(nextWorkspace(), { root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'next' })).toBe('apps/web/src/app/global.css');
    const noLayout = nextWorkspace();
    noLayout.delete('apps/web/src/app/layout.tsx');
    expect(tailwindStylesheet(noLayout, { root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'next' })).toBeNull();
  });

  it('is the stylesheet a React + Vite app already loads Tailwind from, when one does', () => {
    const tree = viteWorkspace();
    tree.write('apps/web/src/styles.css', '@import "tailwindcss";\n');
    expect(tailwindStylesheet(tree, { root: 'apps/web', sourceRoot: 'apps/web/src', framework: 'react-vite' })).toBe('apps/web/src/styles.css');
  });
});
