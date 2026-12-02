import { posix } from 'node:path';
import { STORYBOOK_ESLINT_IGNORE, STORYBOOK_ESLINT_IMPORT, STORYBOOK_ESLINT_SPREAD, stylesheetImportLine } from '@nx-archweave/templates';
import { maskComments } from '../backend/eslint-boundaries.ts';
import { insertConfigEntries } from '../lib/eslint-config-array.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

export { STORYBOOK_ESLINT_IGNORE, STORYBOOK_ESLINT_IMPORT, STORYBOOK_ESLINT_PLUGIN, STORYBOOK_ESLINT_SPREAD, STORYBOOK_IGNORE_REASON } from '@nx-archweave/templates';

/** A stories glob that starts at the source root or above it: `'../src/**…'` or `'../**…'`. */
const COVERING_GLOB = /['"]\.\.\/(?:src\/)?\*\*\//;
/** The one Nx writes for a React + Vite app: only the app layer. */
const NX_APP_LAYER_GLOB = /(['"])\.\.\/src\/app\/\*\*\//g;

/** Whether `.storybook/main`'s stories reach every story under the source root. */
export function storiesCoverSource(mainText: string): boolean {
  return COVERING_GLOB.test(maskComments(mainText));
}

/** Nx's React + Vite `'../src/app/**…'` becomes `'../src/**…'`, so stories next to
 * shared/ui and the other layers are found too. */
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
const SPREAD = /\.\.\.\s*storybook\.configs\s*\[/;
const IGNORE = /ignores\s*:\s*\[[^\]]*['"]storybook-static/;

/** Doctor's view: the plugin (its import and its recommended configs) and the
 * `storybook-static` ignore, outside comments. */
export function storybookEslintStatus(configText: string): { plugin: boolean; ignore: boolean } {
  const masked = maskComments(configText);
  return { plugin: PLUGIN_IMPORT.test(masked) && SPREAD.test(masked), ignore: IGNORE.test(masked) };
}

/** Adds what is missing of the three Storybook lines: the import after the last import, the
 * ignore and the recommended configs at the end of the config array. */
export function applyStorybookEslintConfig(configText: string): EditResult {
  const masked = maskComments(configText);
  const imported = PLUGIN_IMPORT.exec(masked);
  if (imported !== null && imported[1] !== 'storybook' && !SPREAD.test(masked)) {
    return { status: 'unrecognized', reason: 'storybook-imported-under-another-name' };
  }
  const imports = imported === null ? [STORYBOOK_ESLINT_IMPORT] : [];
  const entries = [...(IGNORE.test(masked) ? [] : [STORYBOOK_ESLINT_IGNORE]), ...(SPREAD.test(masked) ? [] : [STORYBOOK_ESLINT_SPREAD])];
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
