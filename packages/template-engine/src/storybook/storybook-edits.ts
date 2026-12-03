import { posix } from 'node:path';
import { STORYBOOK_ESLINT_IGNORE, STORYBOOK_ESLINT_IMPORT, STORYBOOK_ESLINT_SPREAD, stylesheetImportLine } from '@nx-archweave/templates';
import { maskComments } from '../backend/eslint-boundaries.ts';
import { insertConfigEntries } from '../lib/eslint-config-array.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

export {
  STORYBOOK_ESLINT_IGNORE,
  STORYBOOK_ESLINT_IMPORT,
  STORYBOOK_ESLINT_PLUGIN,
  STORYBOOK_ESLINT_SPREAD,
  STORYBOOK_IGNORE_REASON,
  STORYBOOK_PLUGIN_REACT,
  STORYBOOK_PLUGIN_REACT_RANGE,
  STORYBOOK_TAILWIND_CSS,
  STORYBOOK_UNKNOWN_VITE_TARGET,
  STORYBOOK_VITE_CONFIG_PLUGIN_TARGET,
  STORYBOOK_VITE_PLUGIN_TARGET,
} from '@nx-archweave/templates';

/** A stories glob that starts at the source root or above it: `'../src/**…'` or `'../**…'`. */
const COVERING_GLOB = /['"]\.\.\/(?:src\/)?\*\*\//;
/** The ones Nx writes for a React + Vite app (only the app layer) and a library (src/lib). */
const NX_APP_LAYER_GLOB = /(['"])\.\.\/src\/(?:app|lib)\/\*\*\//g;

/** Whether `.storybook/main`'s stories reach every story under the source root. */
export function storiesCoverSource(mainText: string): boolean {
  return COVERING_GLOB.test(maskComments(mainText));
}

/** Nx's React + Vite `'../src/app/**…'` (a library's `'../src/lib/**…'`) becomes
 * `'../src/**…'`, so stories next to shared/ui and the other layers are found too. */
export function widenStoriesGlob(mainText: string): EditResult {
  if (storiesCoverSource(mainText)) return { status: 'already-applied' };
  const masked = maskComments(mainText);
  if (!/\bstories\s*:/.test(masked)) return { status: 'unrecognized', reason: 'no-stories-glob' };
  const matches = [...masked.matchAll(NX_APP_LAYER_GLOB)];
  if (matches.length === 0) return { status: 'unrecognized', reason: 'narrow-stories-glob' };
  let text = mainText;
  for (const match of matches.reverse()) {
    text = `${text.slice(0, match.index)}${match[1]}../src/**/${text.slice(match.index + match[0].length)}`;
  }
  return { status: 'applied', text };
}

const PLUGIN_IMPORT = /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]eslint-plugin-storybook['"]/m;
// `storybook-static` in an `ignores` list, also written `**/storybook-static` or `storybook-static/**`.
const IGNORE = /ignores\s*:\s*\[[^\]]*['"](?:\*\*\/)?storybook-static(?:\/\*\*)?['"]/;
/** The plugin's recommended configs spread in, under the name the plugin was imported as. */
const spreadOf = (name: string): RegExp => new RegExp(`\\.\\.\\.\\s*${name.replace(/\$/g, '\\$')}\\.configs\\s*\\[`);

/** Doctor's view: the plugin (its import and its recommended configs) and the
 * `storybook-static` ignore, outside comments. The ignore may also sit in the root config,
 * which an Nx app's config spreads in. */
export function storybookEslintStatus(configText: string, rootConfigText = ''): { plugin: boolean; ignore: boolean } {
  const masked = maskComments(configText);
  const imported = PLUGIN_IMPORT.exec(masked);
  return { plugin: imported !== null && spreadOf(imported[1]).test(masked), ignore: IGNORE.test(masked) || IGNORE.test(maskComments(rootConfigText)) };
}

/** Adds what is missing of the three Storybook lines: the import after the last import, the
 * ignore (unless the root config has it) and the recommended configs — under the name the
 * plugin is already imported as — at the end of the config array. */
export function applyStorybookEslintConfig(configText: string, rootConfigText = ''): EditResult {
  const masked = maskComments(configText);
  const imported = PLUGIN_IMPORT.exec(masked);
  const name = imported?.[1] ?? 'storybook';
  const imports = imported === null ? [STORYBOOK_ESLINT_IMPORT] : [];
  const ignored = IGNORE.test(masked) || IGNORE.test(maskComments(rootConfigText));
  const spread = name === 'storybook' ? STORYBOOK_ESLINT_SPREAD : STORYBOOK_ESLINT_SPREAD.replace('storybook.', `${name}.`);
  const entries = [...(ignored ? [] : [STORYBOOK_ESLINT_IGNORE]), ...(spreadOf(name).test(masked) ? [] : [spread])];
  if (imports.length === 0 && entries.length === 0) return { status: 'already-applied' };
  const result = insertConfigEntries(configText, imports, entries);
  return result.status === 'applied' ? result : { status: 'unrecognized', reason: 'unknown-eslint-config' };
}

/** The specifier of every top-level import, side-effect or not. */
const IMPORT_SPEC = /^[ \t]*import\b(?:[^;'"]*?\bfrom\s*)?\s*['"]([^'"]+)['"]/gm;

/**
 * Storybook's preview imports `spec` (the app's Tailwind stylesheet) as its very first import —
 * above any other stylesheet, so Tailwind's Preflight can't override the styles those set. A
 * preview with code gets it too (Storybook's own preview has a `Preview` object). One that
 * already imports the same file, however the path is written, is left as it is.
 */
export function ensurePreviewImport(previewText: string, spec: string): EditResult {
  const masked = maskComments(previewText);
  const imports = [...masked.matchAll(IMPORT_SPEC)];
  if (imports.some((match) => posix.normalize(match[1]) === posix.normalize(spec))) return { status: 'already-applied' };
  const eol = previewText.includes('\r\n') ? '\r\n' : '\n';
  const line = `${stylesheetImportLine(spec)}${eol}`;
  const first = imports[0]?.index ?? 0;
  return { status: 'applied', text: `${previewText.slice(0, first)}${line}${previewText.slice(first)}` };
}

/** `framework: '…'`, `framework: getAbsolutePath('…')`, or the object form's opening brace. */
const FRAMEWORK = /\bframework\s*:\s*(?:(\{)|[^'"\n,}]*?['"]([^'"]+)['"])/;
/** `name: '…'`, also wrapped in getAbsolutePath(…) as Nx writes it. */
const FRAMEWORK_NAME = /\bname\s*:\s*[^'"\n,}]*?['"]([^'"]+)['"]/;

/** The Storybook framework `.storybook/main` names (`@storybook/react-vite`, `@storybook/nextjs`
 * …), or null when it names none outside comments. In the object form only the object's own
 * `name` counts — not a string in its `options`, whichever comes first. */
export function storybookMainFramework(mainText: string): string | null {
  const masked = maskComments(mainText);
  const match = FRAMEWORK.exec(masked);
  if (match === null) return null;
  if (match[1] === undefined) return match[2];
  let depth = 0;
  let own = '';
  for (let index = match.index + match[0].length - 1; index < masked.length; index++) {
    const char = masked[index];
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) break;
    // the object's own text, with its nested objects left out
    else if (depth === 1) own += char;
  }
  return FRAMEWORK_NAME.exec(own)?.[1] ?? null;
}

/** Where a library's Storybook takes its Vite plugins from: its own `viteFinal` (Nx's setup for
 * a library without a bundler), the Vite config `viteConfigPath` names, relative to the project
 * root (Nx's setup for a library built with Vite), or neither. Comments don't count. */
export type StorybookViteTarget = { kind: 'viteFinal' } | { kind: 'viteConfigPath'; path: string } | { kind: 'none' };

export function storybookViteTarget(mainText: string): StorybookViteTarget {
  const masked = maskComments(mainText);
  if (/\bviteFinal\s*[:(]/.test(masked)) return { kind: 'viteFinal' };
  const path = /\bviteConfigPath\s*:\s*['"]([^'"]+)['"]/.exec(masked)?.[1];
  return path === undefined ? { kind: 'none' } : { kind: 'viteConfigPath', path };
}

/** The names Vite looks for a config under. */
const VITE_CONFIG_NAMES = ['vite.config.js', 'vite.config.mjs', 'vite.config.ts', 'vite.config.cjs', 'vite.config.mts', 'vite.config.cts'];

/** The Vite config a Storybook whose main names neither `viteFinal` nor `viteConfigPath` loads:
 * Storybook's Vite builder takes the one in the project root (the folder `.storybook/` is in).
 * Null when there is none, or several — which one Vite picks then isn't guessed at. */
export function storybookDefaultViteConfig(root: string, exists: (path: string) => boolean): string | null {
  const found = VITE_CONFIG_NAMES.map((name) => posix.join(root, name)).filter(exists);
  return found.length === 1 ? found[0] : null;
}

