import {
  ensureTailwindCss,
  hasTailwindImport,
  layoutStylesheet,
  loadsTailwindVitePlugin,
  postcssHasTailwind,
  prependStylesheetImport,
  tailwindSourcePaths,
  wireTailwindVitePlugin,
} from './tailwind-edits.ts';

const NX24_VITE = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  "import react from '@vitejs/plugin-react';",
  "import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';",
  '',
  'export default defineConfig(() => ({',
  '  root: import.meta.dirname,',
  '  plugins: [react(), nxReadySignal()],',
  '  // Uncomment this if you are using workers.',
  '  // worker: {',
  '  //  plugins: [],',
  '  // },',
  '}));',
  '',
].join('\n');
const NX23_VITE = NX24_VITE.replace("import { nxReadySignal } from '@nx/vite/plugins/nx-ready-signal.plugin';\n", '').replace(
  'plugins: [react(), nxReadySignal()],',
  'plugins: [react()],',
);
const SOURCE = '@source "../../../../../libs";';
const REACT_IMPORT = "import react from '@vitejs/plugin-react';";

describe('wireTailwindVitePlugin', () => {
  it('wires the Nx 24 vite config', () => {
    const result = wireTailwindVitePlugin(NX24_VITE);
    expect(result.status).toBe('applied');
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain('  plugins: [react(), tailwindcss(), nxReadySignal()],');
    expect(text).toContain("import react from '@vitejs/plugin-react';\nimport tailwindcss from '@tailwindcss/vite';\n");
    // the commented-out worker plugins are not touched
    expect(text).toContain('  //  plugins: [],');
  });

  it('wires the Nx 23 vite config', () => {
    const result = wireTailwindVitePlugin(NX23_VITE);
    expect(result.status === 'applied' && result.text).toContain('  plugins: [react(), tailwindcss()],');
  });

  it('leaves an already wired config', () => {
    const once = wireTailwindVitePlugin(NX24_VITE);
    expect(wireTailwindVitePlugin(once.status === 'applied' ? once.text : '')).toEqual({ status: 'already-applied' });
  });

  it('refuses shapes it does not know', () => {
    expect(wireTailwindVitePlugin("import react from '@vitejs/plugin-react';\nexport default {};\n")).toEqual({ status: 'unrecognized', reason: 'no-plugins-array' });
    expect(wireTailwindVitePlugin(`${NX24_VITE}\nconst other = { plugins: [react()] };\n`)).toEqual({ status: 'unrecognized', reason: 'several-plugins-arrays' });
    expect(wireTailwindVitePlugin(NX24_VITE.replace('react(), ', ''))).toEqual({ status: 'unrecognized', reason: 'no-react-plugin' });
    expect(wireTailwindVitePlugin(NX24_VITE.replace("import react from '@vitejs/plugin-react';\n", ''))).toEqual({ status: 'unrecognized', reason: 'no-react-plugin' });
  });

  it('a config that still imports the plugin but no longer calls it gets the call back, and no second import', () => {
    const result = wireTailwindVitePlugin(NX24_VITE.replace(REACT_IMPORT, `${REACT_IMPORT}\nimport tailwindcss from '@tailwindcss/vite';`));
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain('  plugins: [react(), tailwindcss(), nxReadySignal()],');
    expect(text.match(/@tailwindcss\/vite/g)).toHaveLength(1);
    expect(loadsTailwindVitePlugin(text)).toBe(true);
  });

  it('a config that still calls the plugin but no longer imports it gets the import back, and no second call', () => {
    const result = wireTailwindVitePlugin(NX24_VITE.replace('plugins: [react(), nxReadySignal()]', 'plugins: [react(), tailwindcss(), nxReadySignal()]'));
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain(`${REACT_IMPORT}\nimport tailwindcss from '@tailwindcss/vite';\n`);
    expect(text.match(/tailwindcss\(\)/g)).toHaveLength(1);
    expect(loadsTailwindVitePlugin(text)).toBe(true);
  });

  it('calls the plugin by the name the config imports it under', () => {
    const result = wireTailwindVitePlugin(NX24_VITE.replace(REACT_IMPORT, `${REACT_IMPORT}\nimport tw from '@tailwindcss/vite';`));
    expect(result.status === 'applied' && result.text).toContain('  plugins: [react(), tw(), nxReadySignal()],');
  });

  it('commented-out lines do not count as wired', () => {
    const commented = NX24_VITE.replace(REACT_IMPORT, `${REACT_IMPORT}\n// import tailwindcss from '@tailwindcss/vite';`).replace('plugins: [react(), nxReadySignal()]', 'plugins: [react(), /* tailwindcss(), */ nxReadySignal()]');
    const result = wireTailwindVitePlugin(commented);
    expect(result.status === 'applied' && loadsTailwindVitePlugin(result.text)).toBe(true);
  });

  it('refuses a config that loads the plugin some other way than a default import', () => {
    const required = `const tailwindcss = require('@tailwindcss/vite');\n${NX24_VITE.replace('plugins: [react(), nxReadySignal()]', 'plugins: [react(), tailwindcss(), nxReadySignal()]')}`;
    expect(wireTailwindVitePlugin(required)).toEqual({ status: 'unrecognized', reason: 'tailwind-import-shape' });
  });

  it('only a call inside the plugins array counts: one outside it is refused, so no import or call is added twice', () => {
    // another module's tailwindcss, called outside the array: adding the import would declare it twice
    const otherModule = NX24_VITE.replace(REACT_IMPORT, `${REACT_IMPORT}\nimport { tailwindcss } from './theme';\nconst theme = tailwindcss();`);
    expect(wireTailwindVitePlugin(otherModule)).toEqual({ status: 'unrecognized', reason: 'tailwind-call-outside-plugins' });
    // the plugin itself, called outside the array: adding a call would load it twice
    const hoisted = NX24_VITE.replace(REACT_IMPORT, `${REACT_IMPORT}\nimport tailwindcss from '@tailwindcss/vite';\nconst tw = tailwindcss();`).replace('plugins: [react(), nxReadySignal()]', 'plugins: [react(), tw, nxReadySignal()]');
    expect(wireTailwindVitePlugin(hoisted)).toEqual({ status: 'unrecognized', reason: 'tailwind-call-outside-plugins' });
  });

  it('keeps CRLF line endings', () => {
    const result = wireTailwindVitePlugin(NX24_VITE.replace(/\n/g, '\r\n'));
    const text = result.status === 'applied' ? result.text : '';
    expect(text).toContain("import react from '@vitejs/plugin-react';\r\nimport tailwindcss from '@tailwindcss/vite';\r\n");
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
  });
});

describe('loadsTailwindVitePlugin', () => {
  it('needs both the import and the call, outside comments', () => {
    const wired = wireTailwindVitePlugin(NX24_VITE);
    expect(wired.status === 'applied' && loadsTailwindVitePlugin(wired.text)).toBe(true);
    expect(loadsTailwindVitePlugin(NX24_VITE)).toBe(false);
    expect(loadsTailwindVitePlugin(`import tailwindcss from '@tailwindcss/vite';\n${NX24_VITE}`)).toBe(false);
    expect(loadsTailwindVitePlugin(NX24_VITE.replace('react(), ', 'react(), tailwindcss(), '))).toBe(false);
    expect(loadsTailwindVitePlugin(`// import tailwindcss from '@tailwindcss/vite';\n${NX24_VITE.replace('react(), ', 'react(), tailwindcss(), ')}`)).toBe(false);
  });
});

describe('prependStylesheetImport', () => {
  const APP = "import { HomePage } from '../pages/home';\nexport function App() {\n  return <HomePage />;\n}\nexport default App;\n";

  it('puts the import on the first line', () => {
    expect(prependStylesheetImport(APP, './styles/index.css')).toEqual({ status: 'applied', text: `import './styles/index.css';\n${APP}` });
  });

  it('leaves a module that already imports it', () => {
    expect(prependStylesheetImport(`import "./styles/index.css";\n${APP}`, './styles/index.css')).toEqual({ status: 'already-applied' });
  });

  it("works on Nx 24's React app module, which starts with commented-out lines", () => {
    const nx24 = [
      '// Uncomment this line to use CSS modules',
      "// import styles from './app.module.css';",
      'import NxWelcome from "./nx-welcome";',
      '',
      'export function App() {',
      '  return (',
      '    <div>',
      '      <NxWelcome title="@my-app/web"/>',
      '    </div>',
      '  );',
      '}',
      '',
      'export default App;',
      '',
    ].join('\n');
    expect(prependStylesheetImport(nx24, './styles/index.css')).toEqual({ status: 'applied', text: `import './styles/index.css';\n${nx24}` });
    // the commented-out import does not count as an import of the stylesheet
    expect(prependStylesheetImport(nx24, './app.module.css').status).toBe('applied');
  });

  it('keeps a leading eslint-disable comment attached to the line it disables', () => {
    const disabled = "// eslint-disable-next-line @typescript-eslint/no-unused-vars\nimport styles from './app.module.css';\nexport default function App() { return null; }\n";
    const result = prependStylesheetImport(disabled, './styles/index.css');
    expect(result.status === 'applied' && result.text).toBe(`import './styles/index.css';\n${disabled}`);
  });

  it('refuses a module without imports', () => {
    expect(prependStylesheetImport('export const x = 1;\n', './styles/index.css')).toEqual({ status: 'unrecognized', reason: 'no-imports' });
  });

  it('keeps CRLF line endings', () => {
    const result = prependStylesheetImport(APP.replace(/\n/g, '\r\n'), './styles/index.css');
    expect(result.status === 'applied' && result.text.startsWith("import './styles/index.css';\r\nimport")).toBe(true);
  });
});

describe('ensureTailwindCss', () => {
  it('fills an empty stylesheet with both lines', () => {
    expect(ensureTailwindCss('', SOURCE)).toEqual({ status: 'applied', text: `@import "tailwindcss";\n${SOURCE}\n` });
  });

  it('puts both lines in front of existing rules', () => {
    expect(ensureTailwindCss('html { color: red; }\n', SOURCE)).toEqual({ status: 'applied', text: `@import "tailwindcss";\n${SOURCE}\nhtml { color: red; }\n` });
  });

  it('adds only the missing @source, right after the import', () => {
    expect(ensureTailwindCss('@import "tailwindcss";\nbody {}\n', SOURCE)).toEqual({ status: 'applied', text: `@import "tailwindcss";\n${SOURCE}\nbody {}\n` });
  });

  it('creates nothing twice', () => {
    const once = ensureTailwindCss('', SOURCE);
    expect(ensureTailwindCss(once.status === 'applied' ? once.text : '', SOURCE)).toEqual({ status: 'already-applied' });
  });

  it('recognises tailwind import variants', () => {
    expect(ensureTailwindCss(`@import 'tailwindcss';\n${SOURCE}\n`, SOURCE)).toEqual({ status: 'already-applied' });
    const withSource = ensureTailwindCss('@import "tailwindcss" source("../src");\n', SOURCE);
    expect(withSource).toEqual({ status: 'applied', text: `@import "tailwindcss" source("../src");\n${SOURCE}\n` });
  });

  it("Tailwind's split imports (Preflight left out) count as loading Tailwind: no full import is added", () => {
    const split = '@import "tailwindcss/theme.css" layer(theme);\n@import "tailwindcss/utilities.css" layer(utilities);\n';
    expect(hasTailwindImport(split)).toBe(true);
    expect(ensureTailwindCss(split, SOURCE)).toEqual({
      status: 'applied',
      text: `@import "tailwindcss/theme.css" layer(theme);\n${SOURCE}\n@import "tailwindcss/utilities.css" layer(utilities);\n`,
    });
    expect(hasTailwindImport('@import "tailwindcss-animate";\n')).toBe(false);
  });

  it('an @source for the same path, written another way, is already there', () => {
    expect(ensureTailwindCss(`@import "tailwindcss";\n@source '../../../../../libs';\n`, SOURCE)).toEqual({ status: 'already-applied' });
    expect(ensureTailwindCss(`@import "tailwindcss";\n@source "../../../../../libs"\n`, SOURCE)).toEqual({ status: 'already-applied' });
    expect(ensureTailwindCss(`@import "tailwindcss";\n@source not "../../../../../libs";\n`, SOURCE).status).toBe('applied');
  });

  it('keeps @charset first: the import goes right after it', () => {
    expect(ensureTailwindCss('@charset "UTF-8";\nbody {}\n', SOURCE)).toEqual({
      status: 'applied',
      text: `@charset "UTF-8";\n@import "tailwindcss";\n${SOURCE}\nbody {}\n`,
    });
  });

  it('keeps CRLF line endings', () => {
    expect(ensureTailwindCss('body {}\r\n', SOURCE)).toEqual({ status: 'applied', text: `@import "tailwindcss";\r\n${SOURCE}\r\nbody {}\r\n` });
  });
});

describe('layoutStylesheet', () => {
  it('finds the stylesheet the root layout imports', () => {
    expect(layoutStylesheet("import './global.css';\nexport const metadata = {};\n")).toEqual({ status: 'found', spec: './global.css' });
  });

  it('ignores package stylesheets', () => {
    expect(layoutStylesheet("import 'some-lib/dist/style.css';\nimport \"../styles/app.css\";\n")).toEqual({ status: 'found', spec: '../styles/app.css' });
  });

  it('refuses no local stylesheet or several', () => {
    expect(layoutStylesheet("import 'some-lib/dist/style.css';\n")).toEqual({ status: 'unrecognized', reason: 'no-css-import' });
    expect(layoutStylesheet("import './a.css';\nimport './b.css';\n")).toEqual({ status: 'unrecognized', reason: 'several-css-imports' });
  });
});

describe('postcssHasTailwind', () => {
  it('looks for the v4 PostCSS plugin', () => {
    expect(postcssHasTailwind("const config = { plugins: { '@tailwindcss/postcss': {} } };\n")).toBe(true);
    expect(postcssHasTailwind('module.exports = { plugins: { autoprefixer: {} } };\n')).toBe(false);
  });
});

describe('hasTailwindImport / tailwindSourcePaths', () => {
  it('reads what doctor checks', () => {
    expect(hasTailwindImport('@import "tailwindcss" source("../src");\n')).toBe(true);
    expect(hasTailwindImport('@import "./other.css";\n')).toBe(false);
    expect(tailwindSourcePaths('@import "tailwindcss";\n@source "../../libs";\n@source not "../../libs/legacy";\n@source \'../ui\';\n')).toEqual(['../../libs', '../ui']);
  });
});
