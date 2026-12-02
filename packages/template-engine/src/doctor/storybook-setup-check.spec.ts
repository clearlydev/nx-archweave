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

const record = (storybook: string[], tailwind: string[] = []) => JSON.stringify({ storybook: { projects: storybook }, ...(tailwind.length > 0 ? { tailwind: { projects: tailwind } } : {}) });
const web: DoctorProject = { name: '@a/web', root: 'apps/web', sourceRoot: 'apps/web/src', tags: [], packageName: '@a/web', dependencies: [] };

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
});
