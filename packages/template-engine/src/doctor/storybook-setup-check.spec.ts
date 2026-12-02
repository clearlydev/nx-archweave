import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DoctorProject } from './doctor-projects.ts';
import { buildStorybookSetupCheck } from './storybook-setup-check.ts';

const VITE = "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n";
const MAIN = "export default { stories: ['../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'] };\n";
const NX_MAIN = "export default { stories: ['../src/app/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'] };\n";
const ESLINT = "import storybook from 'eslint-plugin-storybook';\n\nexport default [\n  { ignores: ['storybook-static'] },\n  ...storybook.configs['flat/recommended'],\n];\n";

const roots: string[] = [];
function workspace(files: Record<string, string | null>): string {
  const root = mkdtempSync(join(tmpdir(), 'storybook-setup-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const record = (storybook: string[], tailwind: string[] = [], storybookTailwind: string[] = []) =>
  JSON.stringify({ storybook: { projects: storybook, ...(storybookTailwind.length > 0 ? { tailwind: storybookTailwind } : {}) }, ...(tailwind.length > 0 ? { tailwind: { projects: tailwind } } : {}) });
const web: DoctorProject = { name: '@a/web', root: 'apps/web', sourceRoot: 'apps/web/src', tags: [], packageName: '@a/web', dependencies: [], projectType: 'application' };
const ui: DoctorProject = { name: '@a/ui', root: 'libs/ui', sourceRoot: 'libs/ui/src', tags: [], projectType: 'library' };

const viteApp = (overrides: Record<string, string | null> = {}) =>
  workspace({
    'toolkit.config.json': record(['@a/web']),
    'package.json': JSON.stringify({ devDependencies: { react: '19.0.0' } }),
    'apps/web/vite.config.mts': VITE,
    'apps/web/src/main.tsx': '',
    'apps/web/.storybook/main.ts': MAIN,
    'apps/web/.storybook/preview.ts': '',
    'apps/web/eslint.config.mjs': ESLINT,
    ...overrides,
  });
const nextApp = (overrides: Record<string, string | null> = {}) =>
  workspace({
    'toolkit.config.json': record(['@a/web'], ['@a/web']),
    'apps/web/next.config.js': 'module.exports = {};\n',
    'apps/web/src/app/layout.tsx': "import './global.css';\n",
    'apps/web/src/app/global.css': '@import "tailwindcss";\n',
    'apps/web/.storybook/main.ts': "export default { stories: ['../**/*.@(mdx|stories.@(js|jsx|ts|tsx))'] };\n",
    'apps/web/.storybook/preview.ts': "import '../src/app/global.css';\n",
    'apps/web/eslint.config.mjs': ESLINT,
    ...overrides,
  });

describe('storybook-setup', () => {
  it('no record: nothing to check', () => {
    const check = buildStorybookSetupCheck(workspace({ 'toolkit.config.json': '{}' }), [web]);
    expect(check).toMatchObject({ id: 'storybook-setup', label: 'Storybook setup', status: 'pass', message: 'Storybook was not added by nx-archweave — nothing to check' });
  });

  it('all set up: pass (React + Vite, and Next.js with Tailwind)', () => {
    expect(buildStorybookSetupCheck(viteApp(), [web]).status).toBe('pass');
    expect(buildStorybookSetupCheck(nextApp(), [web]).status).toBe('pass');
  });

  it('no .storybook/main', () => {
    const check = buildStorybookSetupCheck(viteApp({ 'apps/web/.storybook/main.ts': null }), [web]);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain("@a/web: no .storybook/main in apps/web — run Nx's Storybook setup (nx g @nx/storybook:configuration @a/web)");
  });

  it("stories that don't reach the whole source root", () => {
    const check = buildStorybookSetupCheck(viteApp({ 'apps/web/.storybook/main.ts': NX_MAIN }), [web]);
    expect(check.evidence).toContain("@a/web: apps/web/.storybook/main.ts's stories don't reach every layer under apps/web/src — use '../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'");
  });

  it('ESLint without the plugin or the storybook-static ignore', () => {
    const check = buildStorybookSetupCheck(viteApp({ 'apps/web/eslint.config.mjs': 'export default [];\n' }), [web]);
    expect(check.evidence).toContain('@a/web: apps/web/eslint.config.mjs does not load eslint-plugin-storybook');
    expect(check.evidence).toContain("@a/web: apps/web/eslint.config.mjs does not ignore storybook-static — lint reads the built Storybook otherwise");
  });

  it('an app without an ESLint flat config: no ESLint lines (lint is not set up there)', () => {
    const check = buildStorybookSetupCheck(viteApp({ 'apps/web/eslint.config.mjs': null }), [web]);
    expect(check.status).toBe('pass');
    expect(check.evidence.some((line) => line.includes('eslint'))).toBe(false);
  });

  it('a recorded app that is neither React (Vite) nor Next.js is a warning, as in tailwind-setup', () => {
    const root = workspace({ 'toolkit.config.json': record(['@a/web']), 'apps/web/src/main.ts': 'export {};\n' });
    const check = buildStorybookSetupCheck(root, [web]);
    expect(check.status).toBe('warning');
    expect(check.evidence.some((line) => line.startsWith('@a/web: not a React (Vite) or Next.js app'))).toBe(true);
  });

  it("ignores written another way, or in the root config, and the plugin under another name all pass", () => {
    expect(buildStorybookSetupCheck(viteApp({ 'apps/web/eslint.config.mjs': ESLINT.replace("'storybook-static'", "'**/storybook-static'") }), [web]).status).toBe('pass');
    const rootIgnore = viteApp({
      'apps/web/eslint.config.mjs': ESLINT.replace("  { ignores: ['storybook-static'] },\n", ''),
      'eslint.config.mjs': "export default [\n  { ignores: ['**/storybook-static'] },\n];\n",
    });
    expect(buildStorybookSetupCheck(rootIgnore, [web]).status).toBe('pass');
    const renamed = viteApp({ 'apps/web/eslint.config.mjs': ESLINT.replace('import storybook', 'import sb').replace('...storybook.configs', '...sb.configs') });
    expect(buildStorybookSetupCheck(renamed, [web]).status).toBe('pass');
  });

  it("a Tailwind app whose stylesheet is missing: the line says so instead of asking for an import of it", () => {
    const check = buildStorybookSetupCheck(viteApp({ 'toolkit.config.json': record(['@a/web'], ['@a/web']) }), [web]);
    expect(check.evidence).toContain("@a/web: the app's Tailwind stylesheet apps/web/src/app/styles/index.css is missing (see tailwind-setup), so the preview can't import it");
    expect(check.evidence.some((line) => line.includes('add import'))).toBe(false);
  });

  it('a Tailwind app whose preview does not import the stylesheet', () => {
    const check = buildStorybookSetupCheck(nextApp({ 'apps/web/.storybook/preview.ts': '' }), [web]);
    expect(check.evidence).toContain("@a/web: apps/web/.storybook/preview.ts does not import apps/web/src/app/global.css — add import '../src/app/global.css'; first");
  });

  it('a recorded project not found is a warning, and the others are still checked', () => {
    const check = buildStorybookSetupCheck(viteApp({ 'toolkit.config.json': record(['@a/gone', '@a/web']), 'apps/web/.storybook/main.ts': NX_MAIN }), [web]);
    expect(check.evidence).toContain('recorded project @a/gone not found');
    expect(check.evidence.some((line) => line.startsWith('@a/web: apps/web/.storybook/main.ts'))).toBe(true);
  });

  it('without the project list it cannot check the recorded apps', () => {
    expect(buildStorybookSetupCheck(viteApp(), undefined)).toMatchObject({ status: 'warning', message: 'Could not read the workspace projects — the recorded Storybook apps were not checked' });
  });

  describe('a library', () => {
    /** Nx's react-vite library main after add-storybook --tailwind (the parts the check reads). */
    const LIB_MAIN =
      "import { mergeConfig } from 'vite';\nimport react from '@vitejs/plugin-react'\nimport tailwindcss from '@tailwindcss/vite';\n\nconst config = {\n  stories: ['../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'],\n  framework: { name: getAbsolutePath('@storybook/react-vite'), options: {} },\n  viteFinal: async (config) => mergeConfig(config, { plugins: [react(), tailwindcss(), ] }),\n};\nexport default config;\n";
    const library = (overrides: Record<string, string | null> = {}, tailwind = true) =>
      workspace({
        'toolkit.config.json': record(['@a/ui'], [], tailwind ? ['@a/ui'] : []),
        'libs/ui/.storybook/main.ts': LIB_MAIN,
        'libs/ui/.storybook/tailwind.css': '@import "tailwindcss";\n@source "../src";\n',
        'libs/ui/.storybook/preview.ts': "import './tailwind.css';\n",
        'libs/ui/eslint.config.mjs': ESLINT,
        ...overrides,
      });

    it('all set up: pass, with and without Tailwind', () => {
      expect(buildStorybookSetupCheck(library(), [ui])).toMatchObject({ status: 'pass', message: 'Storybook is set up in @a/ui' });
      const plain = library({ 'libs/ui/.storybook/main.ts': LIB_MAIN.replace("import tailwindcss from '@tailwindcss/vite';\n", '').replace('tailwindcss(), ', ''), 'libs/ui/.storybook/tailwind.css': null, 'libs/ui/.storybook/preview.ts': '' }, false);
      expect(buildStorybookSetupCheck(plain, [ui]).status).toBe('pass');
    });

    it('no .storybook/main: the setup command with react-vite', () => {
      const check = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/main.ts': null }), [ui]);
      expect(check.evidence).toContain("@a/ui: no .storybook/main in libs/ui — run Nx's Storybook setup (nx g @nx/storybook:configuration @a/ui --uiFramework=@storybook/react-vite)");
    });

    it("Nx's library glob, and ESLint without the plugin", () => {
      const check = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/main.ts': LIB_MAIN.replace('../src/**/', '../src/lib/**/'), 'libs/ui/eslint.config.mjs': 'export default [];\n' }), [ui]);
      expect(check.evidence).toContain("@a/ui: libs/ui/.storybook/main.ts's stories don't reach every layer under libs/ui/src — use '../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'");
      expect(check.evidence).toContain('@a/ui: libs/ui/eslint.config.mjs does not load eslint-plugin-storybook');
    });

    it('recorded with Tailwind: the Vite plugin, tailwind.css and the preview import, one line each', () => {
      const noPlugin = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/main.ts': LIB_MAIN.replace('tailwindcss(), ', '') }), [ui]);
      expect(noPlugin.evidence).toEqual([
        "@a/ui: libs/ui/.storybook/main.ts does not load Tailwind — add import tailwindcss from '@tailwindcss/vite'; and tailwindcss() in viteFinal's plugins, after react()",
      ]);
      const noCss = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/tailwind.css': null }), [ui]);
      expect(noCss.evidence).toEqual(['@a/ui: libs/ui/.storybook/tailwind.css is missing — rerun add-storybook --project=@a/ui']);
      const noSource = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/tailwind.css': '@import "tailwindcss";\n' }), [ui]);
      expect(noSource.evidence).toEqual(['@a/ui: libs/ui/.storybook/tailwind.css does not load Tailwind with @source "../src" — add @import "tailwindcss"; and @source "../src";']);
      const noImport = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/preview.ts': '' }), [ui]);
      expect(noImport.evidence).toEqual(["@a/ui: libs/ui/.storybook/preview.ts does not import ./tailwind.css — add import './tailwind.css'; first"]);
    });

    it('not recorded with Tailwind: no Tailwind lines even when parts are missing', () => {
      const check = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/tailwind.css': null, 'libs/ui/.storybook/preview.ts': '' }, false), [ui]);
      expect(check.status).toBe('pass');
    });

    it('a library built with Vite: Tailwind is checked in the Vite config its main names', () => {
      const BUNDLER_VITE_MAIN =
        "const config = {\n  stories: ['../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'],\n  framework: {\n    name: getAbsolutePath('@storybook/react-vite'),\n    options: {\n      builder: {\n        viteConfigPath: 'vite.config.mts',\n      },\n    },\n  },\n};\nexport default config;\n";
      const VITE_CONFIG = "import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\nexport default { plugins: [react(), tailwindcss()] };\n";
      const wired = library({ 'libs/ui/.storybook/main.ts': BUNDLER_VITE_MAIN, 'libs/ui/vite.config.mts': VITE_CONFIG });
      expect(buildStorybookSetupCheck(wired, [ui]).status).toBe('pass');
      const unwired = library({ 'libs/ui/.storybook/main.ts': BUNDLER_VITE_MAIN, 'libs/ui/vite.config.mts': VITE_CONFIG.replace('tailwindcss()', '') });
      expect(buildStorybookSetupCheck(unwired, [ui]).evidence).toEqual([
        "@a/ui: libs/ui/vite.config.mts does not load Tailwind — its Storybook loads this Vite config (viteConfigPath); add import tailwindcss from '@tailwindcss/vite'; and tailwindcss() in its plugins array, right after react()",
      ]);
      const neither = library({ 'libs/ui/.storybook/main.ts': BUNDLER_VITE_MAIN.replace(/\n {6}builder: \{\n.*\n {6}\},/, '') });
      const evidence = buildStorybookSetupCheck(neither, [ui]).evidence;
      expect(evidence).toEqual([
        "@a/ui: libs/ui/.storybook/main.ts has no viteFinal or viteConfigPath — add import tailwindcss from '@tailwindcss/vite'; and tailwindcss() in the plugins of the Vite config this Storybook uses",
      ]);
    });

    it("a main with neither viteFinal nor viteConfigPath: Tailwind is checked in the library's one vite.config, which its Storybook loads by default", () => {
      const NO_TARGET_MAIN = "const config = {\n  stories: ['../src/**/*.@(mdx|stories.@(js|jsx|ts|tsx))'],\n  framework: { name: getAbsolutePath('@storybook/react-vite') },\n};\nexport default config;\n";
      const VITE_CONFIG = "import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\nexport default { plugins: [react(), tailwindcss()] };\n";
      const wired = library({ 'libs/ui/.storybook/main.ts': NO_TARGET_MAIN, 'libs/ui/vite.config.ts': VITE_CONFIG });
      expect(buildStorybookSetupCheck(wired, [ui]).status).toBe('pass');
      const unwired = library({ 'libs/ui/.storybook/main.ts': NO_TARGET_MAIN, 'libs/ui/vite.config.ts': VITE_CONFIG.replace('tailwindcss()', '') });
      expect(buildStorybookSetupCheck(unwired, [ui]).evidence).toEqual([
        "@a/ui: libs/ui/vite.config.ts does not load Tailwind — .storybook/main names no viteConfigPath, so its Storybook loads this Vite config; add import tailwindcss from '@tailwindcss/vite'; and tailwindcss() in its plugins array, right after react()",
      ]);
      const several = library({ 'libs/ui/.storybook/main.ts': NO_TARGET_MAIN, 'libs/ui/vite.config.ts': VITE_CONFIG, 'libs/ui/vite.config.mts': VITE_CONFIG });
      expect(buildStorybookSetupCheck(several, [ui]).evidence).toEqual([
        "@a/ui: libs/ui/.storybook/main.ts has no viteFinal or viteConfigPath — add import tailwindcss from '@tailwindcss/vite'; and tailwindcss() in the plugins of the Vite config this Storybook uses",
      ]);
    });

    it('a library whose Storybook is neither @storybook/react-vite nor @storybook/nextjs: no switch steps to point at', () => {
      const check = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/main.ts': "export default { stories: ['../src/**/*.stories.ts'], framework: { name: '@storybook/vue3-vite' } };\n" }), [ui]);
      expect(check.evidence).toEqual(['@a/ui: its Storybook uses @storybook/vue3-vite — add-storybook supports React (Vite) libraries only']);
    });

    it('a library whose Storybook is not @storybook/react-vite', () => {
      const check = buildStorybookSetupCheck(library({ 'libs/ui/.storybook/main.ts': "export default { stories: ['../**/*.stories.tsx'], framework: { name: '@storybook/nextjs' } };\n" }), [ui]);
      expect(check.evidence).toEqual([
        '@a/ui: its Storybook uses @storybook/nextjs — add-storybook supports React (Vite) libraries only; rerun add-storybook --project=@a/ui for the steps that switch it',
      ]);
    });

    it('an app and a library recorded together: Tailwind follows tailwind.projects for the app and storybook.tailwind for the library', () => {
      const both = (overrides: Record<string, string | null> = {}) =>
        nextApp({
          'toolkit.config.json': record(['@a/web', '@a/ui'], ['@a/web'], ['@a/ui']),
          'libs/ui/.storybook/main.ts': LIB_MAIN,
          'libs/ui/.storybook/tailwind.css': '@import "tailwindcss";\n@source "../src";\n',
          'libs/ui/.storybook/preview.ts': "import './tailwind.css';\n",
          'libs/ui/eslint.config.mjs': ESLINT,
          ...overrides,
        });
      expect(buildStorybookSetupCheck(both(), [web, ui])).toMatchObject({ status: 'pass', message: 'Storybook is set up in @a/web, @a/ui' });
      expect(buildStorybookSetupCheck(both({ 'libs/ui/.storybook/preview.ts': '' }), [web, ui]).evidence).toEqual([
        "@a/ui: libs/ui/.storybook/preview.ts does not import ./tailwind.css — add import './tailwind.css'; first",
      ]);
      expect(buildStorybookSetupCheck(both({ 'apps/web/.storybook/preview.ts': '' }), [web, ui]).evidence).toEqual([
        "@a/web: apps/web/.storybook/preview.ts does not import apps/web/src/app/global.css — add import '../src/app/global.css'; first",
      ]);
    });

    it('the suggested action names a project, not only apps', () => {
      expect(buildStorybookSetupCheck(library({ 'libs/ui/.storybook/preview.ts': '' }), [ui])).toMatchObject({
        message: 'Storybook setup is incomplete in the recorded projects',
        suggestedAction: expect.stringContaining('rerun add-storybook --project=<project>'),
      });
    });
  });
});
