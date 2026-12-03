import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DoctorProject } from './doctor-projects.ts';
import { buildTailwindSetupCheck } from './tailwind-setup-check.ts';

const VITE = "import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\nexport default { plugins: [react(), tailwindcss()] };\n";
const VITE_CSS = '@import "tailwindcss";\n@source "../../../../../libs";\n';
const APP = "import './styles/index.css';\nexport default function App() { return null; }\n";
const POSTCSS = "const config = { plugins: { '@tailwindcss/postcss': {} } };\nexport default config;\n";
const LAYOUT = "import './global.css';\nexport default function RootLayout() { return null; }\n";
const NEXT_CSS = '@import "tailwindcss";\n@source "../../../../libs";\nhtml {}\n';

const roots: string[] = [];
function workspace(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'tailwind-setup-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const recorded = (...projects: string[]) => JSON.stringify({ preset: 'solo', tailwind: { projects } });
const web = (extra: Partial<DoctorProject> = {}): DoctorProject => ({ name: '@a/web', root: 'apps/web', sourceRoot: 'apps/web/src', tags: [], packageName: '@a/web', dependencies: [], ...extra });

const viteApp = (overrides: Record<string, string | null> = {}): Record<string, string> => {
  const files: Record<string, string | null> = {
    'toolkit.config.json': recorded('@a/web'),
    'package.json': JSON.stringify({ devDependencies: { react: '19.0.0' } }),
    'apps/web/vite.config.mts': VITE,
    'apps/web/src/app/styles/index.css': VITE_CSS,
    'apps/web/src/app/app.tsx': APP,
    ...overrides,
  };
  return Object.fromEntries(Object.entries(files).filter((entry): entry is [string, string] => entry[1] !== null));
};
const nextApp = (overrides: Record<string, string | null> = {}): Record<string, string> => {
  const files: Record<string, string | null> = {
    'toolkit.config.json': recorded('@a/web'),
    'apps/web/next.config.js': 'module.exports = {};\n',
    'apps/web/postcss.config.mjs': POSTCSS,
    'apps/web/src/app/layout.tsx': LAYOUT,
    'apps/web/src/app/global.css': NEXT_CSS,
    ...overrides,
  };
  return Object.fromEntries(Object.entries(files).filter((entry): entry is [string, string] => entry[1] !== null));
};

describe('tailwind-setup', () => {
  it('no record: nothing to check', () => {
    const check = buildTailwindSetupCheck(workspace({ 'toolkit.config.json': '{ "preset": "solo" }' }), [web()]);
    expect(check).toMatchObject({ id: 'tailwind-setup', status: 'pass', message: 'Tailwind was not added by nx-archweave — nothing to check' });
  });

  it('all wired: pass (React + Vite and Next.js)', () => {
    expect(buildTailwindSetupCheck(workspace(viteApp()), [web()]).status).toBe('pass');
    expect(buildTailwindSetupCheck(workspace(nextApp()), [web()]).status).toBe('pass');
  });

  it('a recorded project not found is a warning, and the other recorded apps are still checked', () => {
    const root = workspace(viteApp({ 'toolkit.config.json': recorded('@a/gone', '@a/web'), 'apps/web/vite.config.mts': "export default { plugins: [] };\n" }));
    const check = buildTailwindSetupCheck(root, [web()]);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain('recorded project @a/gone not found');
    expect(check.evidence.some((line) => line.startsWith('@a/web: apps/web/vite.config.mts'))).toBe(true);
  });

  it('missing vite plugin', () => {
    const check = buildTailwindSetupCheck(workspace(viteApp({ 'apps/web/vite.config.mts': "export default { plugins: [] };\n" })), [web()]);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain('@a/web: apps/web/vite.config.mts does not load @tailwindcss/vite');
  });

  it('a vite plugin imported but not called, or called but not imported, is missing', () => {
    for (const config of [VITE.replace('tailwindcss()', '').replace(', ]', ']'), VITE.replace("import tailwindcss from '@tailwindcss/vite';\n", '')]) {
      const check = buildTailwindSetupCheck(workspace(viteApp({ 'apps/web/vite.config.mts': config })), [web()]);
      expect(check.evidence).toContain('@a/web: apps/web/vite.config.mts does not load @tailwindcss/vite');
    }
  });

  it('missing @import', () => {
    const check = buildTailwindSetupCheck(workspace(viteApp({ 'apps/web/src/app/styles/index.css': 'body {}\n' })), [web()]);
    expect(check.evidence).toContain('@a/web: apps/web/src/app/styles/index.css has no @import "tailwindcss"');
  });

  it('stylesheet imported by nothing', () => {
    const check = buildTailwindSetupCheck(workspace(viteApp({ 'apps/web/src/app/app.tsx': 'export default function App() { return null; }\n' })), [web()]);
    expect(check.evidence).toContain("@a/web: nothing under apps/web/src imports apps/web/src/app/styles/index.css — add import './styles/index.css'; to apps/web/src/app/app.tsx");
  });

  it('an import from another module counts', () => {
    const root = workspace(viteApp({ 'apps/web/src/app/app.tsx': 'export default 1;\n', 'apps/web/src/main.tsx': "import './app/styles/index.css';\n" }));
    expect(buildTailwindSetupCheck(root, [web()]).status).toBe('pass');
  });

  it('Tailwind wired by hand in a stylesheet index.html links counts, and its @source is the one checked', () => {
    const handWired = viteApp({
      'apps/web/src/app/styles/index.css': null,
      'apps/web/src/app/app.tsx': 'export default function App() { return null; }\n',
      'apps/web/index.html': '<html><head><link rel="stylesheet" href="/src/styles.css" /></head></html>\n',
      'apps/web/src/styles.css': '@import "tailwindcss";\n@source "../../../libs";\n',
    });
    expect(buildTailwindSetupCheck(workspace(handWired), [web()]).status).toBe('pass');
    const ui: DoctorProject = { name: '@a/ui', root: 'packages/ui', sourceRoot: 'packages/ui/src', tags: [], packageName: '@a/ui', dependencies: [] };
    const outside = buildTailwindSetupCheck(workspace(handWired), [web({ dependencies: ['@a/ui'] }), ui]);
    expect(outside.evidence).toEqual(['@a/web: depends on @a/ui (packages/ui), which no @source in apps/web/src/styles.css covers — add @source "../../../packages/ui";']);
  });

  it('Tailwind wired by hand in a stylesheet a module imports counts', () => {
    const root = workspace(
      viteApp({
        'apps/web/src/app/styles/index.css': null,
        'apps/web/src/app/app.tsx': 'export default function App() { return null; }\n',
        'apps/web/src/main.tsx': "import './tailwind.css';\n",
        'apps/web/src/tailwind.css': '@import "tailwindcss";\n',
      }),
    );
    expect(buildTailwindSetupCheck(root, [web()]).status).toBe('pass');
  });

  it('a stylesheet the app loads without the import, and no app-layer stylesheet: a warning', () => {
    const root = workspace(
      viteApp({
        'apps/web/src/app/styles/index.css': null,
        'apps/web/src/app/app.tsx': 'export default function App() { return null; }\n',
        'apps/web/index.html': '<link rel="stylesheet" href="/src/styles.css" />\n',
        'apps/web/src/styles.css': 'body {}\n',
      }),
    );
    const check = buildTailwindSetupCheck(root, [web()]);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain('@a/web: no stylesheet the app loads has @import "tailwindcss", and apps/web/src/app/styles/index.css is missing');
  });

  it('a recorded app that is neither React (Vite) nor Next.js is a warning, not an error', () => {
    const root = workspace({ 'toolkit.config.json': recorded('@a/web'), 'apps/web/src/main.ts': 'export {};\n' });
    const check = buildTailwindSetupCheck(root, [web()]);
    expect(check.status).toBe('warning');
    expect(check.evidence.some((line) => line.startsWith('@a/web: not a React (Vite) or Next.js app'))).toBe(true);
  });

  it('Next.js: no PostCSS plugin, or the root layout imports no stylesheet with the import', () => {
    const noPostcss = buildTailwindSetupCheck(workspace(nextApp({ 'apps/web/postcss.config.mjs': null })), [web()]);
    expect(noPostcss.evidence).toContain('@a/web: no PostCSS config in apps/web loads @tailwindcss/postcss');
    const noImport = buildTailwindSetupCheck(workspace(nextApp({ 'apps/web/src/app/global.css': 'html {}\n' })), [web()]);
    expect(noImport.evidence).toContain('@a/web: apps/web/src/app/global.css has no @import "tailwindcss"');
    const noLayoutCss = buildTailwindSetupCheck(workspace(nextApp({ 'apps/web/src/app/layout.tsx': 'export default function RootLayout() { return null; }\n' })), [web()]);
    expect(noLayoutCss.evidence).toContain('@a/web: apps/web/src/app/layout.tsx imports no single local stylesheet to load Tailwind from');
  });

  it('a library outside every @source is a warning naming the line to add', () => {
    const root = workspace(viteApp());
    const ui: DoctorProject = { name: '@a/ui', root: 'packages/ui', sourceRoot: 'packages/ui/src', tags: [], packageName: '@a/ui', dependencies: [] };
    const check = buildTailwindSetupCheck(root, [web({ dependencies: ['@a/ui', 'react'] }), ui]);
    expect(check.status).toBe('warning');
    expect(check.evidence).toContain('@a/web: depends on @a/ui (packages/ui), which no @source in apps/web/src/app/styles/index.css covers — add @source "../../../../../packages/ui";');
  });

  it('a glob @source covers the folder before its first wildcard', () => {
    const ui: DoctorProject = { name: '@a/ui', root: 'libs/ui', sourceRoot: 'libs/ui/src', tags: [], packageName: '@a/ui', dependencies: [] };
    const glob = (line: string) => workspace(viteApp({ 'apps/web/src/app/styles/index.css': `@import "tailwindcss";\n${line}\n` }));
    expect(buildTailwindSetupCheck(glob('@source "../../../../../libs/**/*.{ts,tsx}";'), [web({ dependencies: ['@a/ui'] }), ui]).status).toBe('pass');
    expect(buildTailwindSetupCheck(glob('@source "../../../../../libs/u*/src";'), [web({ dependencies: ['@a/ui'] }), ui]).status).toBe('pass');
    const other = buildTailwindSetupCheck(glob('@source "../../../../../packages/**/*.tsx";'), [web({ dependencies: ['@a/ui'] }), ui]);
    expect(other.evidence).toContain('@a/web: depends on @a/ui (libs/ui), which no @source in apps/web/src/app/styles/index.css covers — add @source "../../../../../libs/ui";');
  });

  it('a library under libs/ is covered', () => {
    const root = workspace(viteApp());
    const ui: DoctorProject = { name: '@a/ui', root: 'libs/ui', sourceRoot: 'libs/ui/src', tags: [], packageName: '@a/ui', dependencies: [] };
    expect(buildTailwindSetupCheck(root, [web({ dependencies: ['@a/ui'] }), ui]).status).toBe('pass');
  });

  it('without the project list it cannot check the recorded apps', () => {
    const check = buildTailwindSetupCheck(workspace(viteApp()), undefined);
    expect(check).toMatchObject({ status: 'warning', message: 'Could not read the workspace projects — the recorded Tailwind apps were not checked' });
  });
});
