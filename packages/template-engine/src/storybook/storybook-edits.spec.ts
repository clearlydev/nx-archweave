import { STORYBOOK_ESLINT_IGNORE, STORYBOOK_ESLINT_IMPORT, STORYBOOK_ESLINT_SPREAD } from '@nx-archweave/templates';
import { loadsTailwindVitePlugin, wireTailwindVitePlugin } from '../tailwind/tailwind-edits.ts';
import {
  applyStorybookEslintConfig,
  ensurePreviewImport,
  storiesCoverSource,
  storybookEslintStatus,
  storybookDefaultViteConfig,
  storybookMainFramework,
  storybookViteTarget,
  widenStoriesGlob,
} from './storybook-edits.ts';

/** What `@nx/storybook:configuration` writes (Nx 24.1.0), around the stories array. */
const NX_VITE_MAIN = [
  '',
  "import type { StorybookConfig } from '@storybook/react-vite';",
  '',
  '',
  'const config: StorybookConfig = {',
  '  stories: [',
  '    ',
  "    '../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'",
  '  ],',
  '  addons: [],',
  '};',
  '',
  'export default config;',
  '',
].join('\n');
const NX_NEXT_MAIN = NX_VITE_MAIN.replace("@storybook/react-vite", '@storybook/nextjs').replace("    '../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n  ],", "    '../**/*.@(mdx|stories.@(js|jsx|ts|tsx))' ],");

/** What `@nx/storybook:configuration --uiFramework=@storybook/react-vite` writes for a library
 * in a Next.js workspace (Nx 24.1.0); a Vite workspace's has `plugins: [react(), ]` and no
 * vite-tsconfig-paths. */
const NX_LIB_MAIN_NEXT_WORKSPACE = [
  '',
  'import { fileURLToPath } from "node:url";',
  'import { dirname } from "node:path";',
  '',
  "import type { StorybookConfig } from '@storybook/react-vite';",
  '',
  "import { mergeConfig } from 'vite';",
  "import tsconfigPaths from 'vite-tsconfig-paths';",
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
  '      plugins: [react(), tsconfigPaths({ loose: true })],',
  '    }),',
  '  ',
  '};',
  '',
  '',
  'function getAbsolutePath(value: string): any {',
  '  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));',
  '}',
  '',
  '',
  'export default config;',
  '',
  '// To customize your Vite configuration you can use the viteFinal field.',
  '',
].join('\n');
/** What `@nx/storybook:configuration` writes (Nx 24.1.0) for a library built with Vite
 * (`--bundler=vite`): no viteFinal, Storybook loads the library's own Vite config. */
const NX_LIB_MAIN_BUNDLER_VITE = [
  '',
  'import { fileURLToPath } from "node:url";',
  'import { dirname } from "node:path";',
  '',
  "import type { StorybookConfig } from '@storybook/react-vite';",
  '',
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
  '      builder: {',
  "        viteConfigPath: 'vite.config.mts',",
  '      },',
  '      ',
  '    },',
  '  },',
  '  ',
  '};',
  '',
  '',
  'function getAbsolutePath(value: string): any {',
  '  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));',
  '}',
  '',
  '',
  'export default config;',
  '',
  '',
  '',
  '',
  '// To customize your Vite configuration you can use the viteFinal field.',
  '// Check https://storybook.js.org/docs/react/builders/vite#configuration',
  '// and https://nx.dev/recipes/storybook/custom-builder-configs',
  '',
].join('\n');

const NX_LIB_MAIN_VITE_WORKSPACE = NX_LIB_MAIN_NEXT_WORKSPACE.replace("import tsconfigPaths from 'vite-tsconfig-paths';\n", '').replace('plugins: [react(), tsconfigPaths({ loose: true })],', 'plugins: [react(), ],');

/** Nx 24's Next.js app config after add-fsd-lite --applyEslint. */
const NEXT_ESLINT = [
  'import nx from "@nx/eslint-plugin";',
  'import nextVitals from "eslint-config-next/core-web-vitals";',
  'import baseConfig from "../../eslint.config.mjs";',
  "import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';",
  '',
  'const eslintConfig = [',
  '    ...nextVitals,',
  '    ...baseConfig,',
  "  ...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname, root: 'src', routerDirs: ['pages'] }),",
  '];',
  '',
  'export default eslintConfig;',
  '',
].join('\n');

describe('widenStoriesGlob', () => {
  it("widens Nx's library glob ('../src/lib/**') to the whole source root", () => {
    const result = widenStoriesGlob(NX_LIB_MAIN_VITE_WORKSPACE);
    expect(result.status === 'applied' && result.text).toContain("    '../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'\n");
    expect(result.status === 'applied' && result.text.includes('src/lib/**')).toBe(false);
  });

  it("widens Nx's react-vite glob to the whole source root", () => {
    expect(widenStoriesGlob(NX_VITE_MAIN)).toEqual({ status: 'applied', text: NX_VITE_MAIN.replace("'../src/app/**/", "'../src/**/") });
  });

  it("keeps Nx's next glob, which already covers src", () => {
    expect(widenStoriesGlob(NX_NEXT_MAIN)).toEqual({ status: 'already-applied' });
    expect(storiesCoverSource(NX_NEXT_MAIN)).toBe(true);
  });

  it('an unknown stories shape is reported', () => {
    expect(widenStoriesGlob(NX_VITE_MAIN.replace("'../src/app/**/", "'../src/features/**/"))).toEqual({ status: 'unrecognized', reason: 'narrow-stories-glob' });
    expect(widenStoriesGlob('export default {};\n')).toEqual({ status: 'unrecognized', reason: 'no-stories-glob' });
    expect(storiesCoverSource(NX_VITE_MAIN)).toBe(false);
  });

  it('a commented-out glob does not count', () => {
    expect(storiesCoverSource(NX_VITE_MAIN.replace("    '../src/app/", "    // '../src/**/*.tsx',\n    '../src/app/"))).toBe(false);
  });
});

describe('applyStorybookEslintConfig', () => {
  it('adds the storybook lines after the FSD entry, keeping it', () => {
    const result = applyStorybookEslintConfig(NEXT_ESLINT);
    expect(result).toEqual({
      status: 'applied',
      text: NEXT_ESLINT.replace(
        "import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';",
        `import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\n${STORYBOOK_ESLINT_IMPORT}`,
      ).replace("routerDirs: ['pages'] }),\n];", `routerDirs: ['pages'] }),\n  ${STORYBOOK_ESLINT_IGNORE}\n  ${STORYBOOK_ESLINT_SPREAD}\n];`),
    });
  });

  it('adds only what is missing', () => {
    const withIgnore = NEXT_ESLINT.replace('];', `  ${STORYBOOK_ESLINT_IGNORE}\n];`);
    const result = applyStorybookEslintConfig(withIgnore);
    expect(result.status === 'applied' && result.text.split("storybook-static").length - 1).toBe(1);
    expect(result.status === 'applied' && result.text).toContain(STORYBOOK_ESLINT_IMPORT);
    expect(result.status === 'applied' && result.text).toContain(STORYBOOK_ESLINT_SPREAD);
  });

  it('already has all three: nothing to do', () => {
    const done = applyStorybookEslintConfig(NEXT_ESLINT);
    expect(done.status === 'applied' && applyStorybookEslintConfig(done.text)).toEqual({ status: 'already-applied' });
    expect(done.status === 'applied' && storybookEslintStatus(done.text)).toEqual({ plugin: true, ignore: true });
    expect(storybookEslintStatus(NEXT_ESLINT)).toEqual({ plugin: false, ignore: false });
  });

  it('the plugin imported under another name: its spread is recognised, and a missing one uses that name', () => {
    const named = NEXT_ESLINT.replace("import { fsdBoundaries }", "import sb from 'eslint-plugin-storybook';\nimport { fsdBoundaries }");
    const complete = named.replace('];', `  ${STORYBOOK_ESLINT_IGNORE}\n  ...sb.configs['flat/recommended'],\n];`);
    expect(applyStorybookEslintConfig(complete)).toEqual({ status: 'already-applied' });
    expect(storybookEslintStatus(complete)).toEqual({ plugin: true, ignore: true });
    const result = applyStorybookEslintConfig(named);
    expect(result.status === 'applied' && result.text).toContain("  ...sb.configs['flat/recommended'],\n];");
    expect(result.status === 'applied' && result.text.split('eslint-plugin-storybook').length - 1).toBe(1);
  });

  it("the ignore written as '**/storybook-static' or 'storybook-static/**' counts", () => {
    for (const glob of ['**/storybook-static', 'storybook-static/**', '**/storybook-static/**']) {
      const config = NEXT_ESLINT.replace('];', `  { ignores: ['${glob}'] },\n];`);
      expect(storybookEslintStatus(config).ignore).toBe(true);
      const result = applyStorybookEslintConfig(config);
      expect(result.status === 'applied' && result.text.split('storybook-static').length - 1).toBe(1);
    }
  });

  it("an ignore in the root config the app's config spreads counts", () => {
    const root = "export default [\n  { ignores: ['**/storybook-static'] },\n];\n";
    expect(storybookEslintStatus(NEXT_ESLINT, root).ignore).toBe(true);
    const result = applyStorybookEslintConfig(NEXT_ESLINT, root);
    expect(result.status === 'applied' && result.text).not.toContain('storybook-static');
    expect(result.status === 'applied' && result.text).toContain(STORYBOOK_ESLINT_SPREAD);
  });


  it('an unknown config shape', () => {
    expect(applyStorybookEslintConfig('module.exports = [];\n')).toEqual({ status: 'unrecognized', reason: 'unknown-eslint-config' });
  });

  it('keeps CRLF line endings', () => {
    const result = applyStorybookEslintConfig(NEXT_ESLINT.replace(/\n/g, '\r\n'));
    expect(result.status === 'applied' && /[^\r]\n/.test(result.text)).toBe(false);
  });
});

describe('ensurePreviewImport', () => {
  it("Nx's empty preview gets the import", () => {
    expect(ensurePreviewImport('', '../src/app/styles/index.css')).toEqual({ status: 'applied', text: "import '../src/app/styles/index.css';\n" });
  });

  it('a preview that imports another stylesheet gets ours first, so Tailwind comes before it', () => {
    expect(ensurePreviewImport("import './fonts.css';\n", '../src/styles.css')).toEqual({ status: 'applied', text: "import '../src/styles.css';\nimport './fonts.css';\n" });
  });

  it('already imported, also when the path is written another way', () => {
    expect(ensurePreviewImport('import "../src/styles.css";\n', '../src/styles.css')).toEqual({ status: 'already-applied' });
    expect(ensurePreviewImport("import './../src/styles.css';\nconst preview = {};\nexport default preview;\n", '../src/styles.css')).toEqual({ status: 'already-applied' });
  });

  it("a preview with code (Storybook's own shape) gets the import above its first import", () => {
    const preview = "// Storybook preview\nimport type { Preview } from '@storybook/react-vite';\n\nconst preview: Preview = { parameters: {} };\nexport default preview;\n";
    expect(ensurePreviewImport(preview, '../src/styles.css')).toEqual({
      status: 'applied',
      text: "// Storybook preview\nimport '../src/styles.css';\nimport type { Preview } from '@storybook/react-vite';\n\nconst preview: Preview = { parameters: {} };\nexport default preview;\n",
    });
  });

  it('a preview with code and no imports gets it at the top', () => {
    expect(ensurePreviewImport('export default {};\n', '../src/styles.css')).toEqual({ status: 'applied', text: "import '../src/styles.css';\nexport default {};\n" });
  });

  it('keeps CRLF line endings', () => {
    expect(ensurePreviewImport("import './a.css';\r\nexport default {};\r\n", '../src/styles.css')).toEqual({
      status: 'applied',
      text: "import '../src/styles.css';\r\nimport './a.css';\r\nexport default {};\r\n",
    });
  });
});

describe("a library's viteFinal", () => {
  it("wires tailwindcss() into Nx's library viteFinal (Vite workspace: [react(), ])", () => {
    const result = wireTailwindVitePlugin(NX_LIB_MAIN_VITE_WORKSPACE);
    expect(result.status).toBe('applied');
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain("import react from '@vitejs/plugin-react'\nimport tailwindcss from '@tailwindcss/vite';\n");
    expect(text).toContain('plugins: [react(), tailwindcss(), ],');
  });

  it("wires tailwindcss() into Nx's library viteFinal (Next workspace: [react(), tsconfigPaths(…)])", () => {
    const result = wireTailwindVitePlugin(NX_LIB_MAIN_NEXT_WORKSPACE);
    expect(result.status === 'applied' && result.text).toContain('plugins: [react(), tailwindcss(), tsconfigPaths({ loose: true })],');
    expect(result.status === 'applied' && loadsTailwindVitePlugin(result.text)).toBe(true);
  });

  it("a main that still imports the plugin but no longer calls it gets the call back in viteFinal's plugins", () => {
    const result = wireTailwindVitePlugin(`import tailwindcss from '@tailwindcss/vite';\n${NX_LIB_MAIN_VITE_WORKSPACE}`);
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain('plugins: [react(), tailwindcss(), ],');
    expect(text.match(/@tailwindcss\/vite/g)).toHaveLength(1);
  });

  it('a main that still calls the plugin but no longer imports it gets the import back, and no second call', () => {
    const result = wireTailwindVitePlugin(NX_LIB_MAIN_VITE_WORKSPACE.replace('plugins: [react(), ]', 'plugins: [react(), tailwindcss(), ]'));
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain("import react from '@vitejs/plugin-react'\nimport tailwindcss from '@tailwindcss/vite';\n");
    expect(text.match(/tailwindcss\(\)/g)).toHaveLength(1);
    expect(loadsTailwindVitePlugin(text)).toBe(true);
  });

  it('a second run changes nothing', () => {
    const once = wireTailwindVitePlugin(NX_LIB_MAIN_VITE_WORKSPACE);
    expect(once.status === 'applied' && wireTailwindVitePlugin(once.text)).toEqual({ status: 'already-applied' });
  });
});

describe('storybookMainFramework', () => {
  it('reads the framework name', () => {
    expect(storybookMainFramework(NX_LIB_MAIN_NEXT_WORKSPACE)).toBe('@storybook/react-vite');
    expect(storybookMainFramework(NX_LIB_MAIN_NEXT_WORKSPACE.replace("getAbsolutePath('@storybook/react-vite')", "getAbsolutePath('@storybook/nextjs')"))).toBe('@storybook/nextjs');
    expect(storybookMainFramework("export default { framework: { name: '@storybook/react-vite', options: {} } };")).toBe('@storybook/react-vite');
    expect(storybookMainFramework('export default { framework: "@storybook/nextjs" };')).toBe('@storybook/nextjs');
  });

  it("reads the name, not another string, when options come first or hold strings (a library built with Vite)", () => {
    expect(storybookMainFramework(NX_LIB_MAIN_BUNDLER_VITE)).toBe('@storybook/react-vite');
    expect(storybookMainFramework("export default { framework: { options: { builder: { viteConfigPath: 'vite.config.ts' } }, name: '@storybook/react-vite' } };")).toBe('@storybook/react-vite');
    expect(storybookMainFramework("export default { framework: { options: { builder: { viteConfigPath: 'vite.config.ts' } } } };")).toBeNull();
  });

  it('none, or only in a comment', () => {
    expect(storybookMainFramework(NX_VITE_MAIN)).toBeNull();
    expect(storybookMainFramework("// framework: '@storybook/react-vite'\nexport default {};")).toBeNull();
  });
});

describe('storybookViteTarget', () => {
  it("viteFinal (Nx's library setup without a bundler)", () => {
    expect(storybookViteTarget(NX_LIB_MAIN_VITE_WORKSPACE)).toEqual({ kind: 'viteFinal' });
    expect(storybookViteTarget('export default { async viteFinal(config) { return config; } };')).toEqual({ kind: 'viteFinal' });
  });

  it("the Vite config viteConfigPath names (Nx's setup for a library built with Vite)", () => {
    expect(storybookViteTarget(NX_LIB_MAIN_BUNDLER_VITE)).toEqual({ kind: 'viteConfigPath', path: 'vite.config.mts' });
  });

  it('neither, outside comments', () => {
    expect(storybookViteTarget(NX_VITE_MAIN)).toEqual({ kind: 'none' });
    expect(storybookViteTarget(`${NX_VITE_MAIN}// viteFinal: async (config) => config,\n`)).toEqual({ kind: 'none' });
  });
});

describe('storybookDefaultViteConfig', () => {
  const existing = (...paths: string[]) => (path: string) => paths.includes(path);

  it("the project root's one Vite config, under any name Vite looks for", () => {
    expect(storybookDefaultViteConfig('libs/ui', existing('libs/ui/vite.config.mts'))).toBe('libs/ui/vite.config.mts');
    expect(storybookDefaultViteConfig('libs/ui', existing('libs/ui/vite.config.cjs'))).toBe('libs/ui/vite.config.cjs');
    expect(storybookDefaultViteConfig('.', existing('vite.config.ts'))).toBe('vite.config.ts');
  });

  it('none, or several', () => {
    expect(storybookDefaultViteConfig('libs/ui', existing('vite.config.ts', 'libs/ui/vitest.config.mts'))).toBeNull();
    expect(storybookDefaultViteConfig('libs/ui', existing('libs/ui/vite.config.ts', 'libs/ui/vite.config.mts'))).toBeNull();
  });
});

describe('loadsTailwindVitePlugin on a library main', () => {
  it('the import and the call', () => {
    expect(loadsTailwindVitePlugin(NX_LIB_MAIN_VITE_WORKSPACE)).toBe(false);
    expect(loadsTailwindVitePlugin(NX_LIB_MAIN_VITE_WORKSPACE.replace('plugins: [react(), ]', 'plugins: [react(), tailwindcss(), ]'))).toBe(false);
    expect(loadsTailwindVitePlugin(`import tw from '@tailwindcss/vite';\n${NX_LIB_MAIN_VITE_WORKSPACE}`)).toBe(false);
    expect(loadsTailwindVitePlugin(`import tw from '@tailwindcss/vite';\n${NX_LIB_MAIN_VITE_WORKSPACE.replace('plugins: [react(), ]', 'plugins: [react(), tw(), ]')}`)).toBe(true);
  });

  it('commented out does not count', () => {
    expect(loadsTailwindVitePlugin(`// import tailwindcss from '@tailwindcss/vite';\n${NX_LIB_MAIN_VITE_WORKSPACE.replace('plugins: [react(), ]', 'plugins: [react(), /* tailwindcss() */ ]')}`)).toBe(false);
  });
});
