import { stylesheetImportLine, TAILWIND_CSS_IMPORT, TAILWIND_VITE_IMPORT } from '@nx-archweave/templates';
import { maskComments } from '../backend/eslint-boundaries.ts';

export {
  stylesheetImportLine,
  TAILWIND_CSS_IMPORT,
  TAILWIND_DEPENDENCIES,
  TAILWIND_VITE_IMPORT,
  TAILWIND_VITE_PLUGIN,
  tailwindSourceLine,
} from '@nx-archweave/templates';

/** The outcome of one edit: the new text, nothing to do, or a shape the edit doesn't touch
 * (the caller then reports the lines to add instead of guessing). */
export type EditResult = { status: 'applied'; text: string } | { status: 'already-applied' } | { status: 'unrecognized'; reason: string };

const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

/** The index just past the bracket that closes the one opened at `open`. Strings and comments
 * inside are not special-cased: Nx's Vite config has no brackets in them. */
function closingIndex(text: string, open: number, opener: string, closer: string): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === opener) depth++;
    else if (text[index] === closer && --depth === 0) return index + 1;
  }
  return -1;
}

/** `plugins: [` openings outside line comments. */
function pluginArrays(text: string): number[] {
  const openings: number[] = [];
  for (const match of text.matchAll(/\bplugins\s*:\s*\[/g)) {
    const lineStart = text.lastIndexOf('\n', match.index) + 1;
    if (text.slice(lineStart, match.index).trim().startsWith('//')) continue;
    openings.push(match.index + match[0].length - 1);
  }
  return openings;
}

const TAILWIND_VITE_IMPORT_NAME = /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]@tailwindcss\/vite['"]/m;
const callOf = (name: string): RegExp => new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\s*\\(`);

/** Whether a Vite config (or a Storybook main) imports `@tailwindcss/vite` and calls the plugin,
 * outside comments. */
export function loadsTailwindVitePlugin(configText: string): boolean {
  const masked = maskComments(configText);
  const name = TAILWIND_VITE_IMPORT_NAME.exec(masked)?.[1];
  return name !== undefined && callOf(name).test(masked);
}

/**
 * Adds `tailwindcss()` right after the React plugin in the config's `plugins` array, and its
 * import right after the React plugin's. Knows Nx's two shapes — `[react(), nxReadySignal()]`
 * (24) and `[react()]` (23) — and anything with one `plugins` array that calls the imported
 * React plugin. The import and the call are checked apart, so a config missing one of them
 * gets only that one; a commented-out import or call doesn't count. Only a call inside the
 * `plugins` array counts, and one outside it is refused: adding the import or the call then
 * could declare the name twice or load the plugin twice.
 */
export function wireTailwindVitePlugin(configText: string): EditResult {
  const masked = maskComments(configText);
  const imported = TAILWIND_VITE_IMPORT_NAME.exec(masked)?.[1];
  if (imported === undefined && masked.includes('@tailwindcss/vite')) return { status: 'unrecognized', reason: 'tailwind-import-shape' };
  const name = imported ?? 'tailwindcss';
  const arrays = pluginArrays(configText);
  const open = arrays.length === 1 ? arrays[0] : -1;
  const close = open === -1 ? -1 : closingIndex(configText, open, '[', ']');
  const calledAnywhere = callOf(name).test(masked);
  // with no single array to look in, a call anywhere counts, as it always has
  const called = close === -1 ? calledAnywhere : callOf(name).test(masked.slice(open, close));
  if (imported !== undefined && called) return { status: 'already-applied' };
  if (arrays.length === 0) return { status: 'unrecognized', reason: 'no-plugins-array' };
  if (arrays.length > 1) return { status: 'unrecognized', reason: 'several-plugins-arrays' };
  if (calledAnywhere && !called) return { status: 'unrecognized', reason: 'tailwind-call-outside-plugins' };
  const reactImport = /^import\s+(\w+)\s+from\s+['"]@vitejs\/plugin-react(?:-swc)?['"];?[ \t]*\r?$/m.exec(configText);
  if (reactImport === null) return { status: 'unrecognized', reason: 'no-react-plugin' };
  const call = new RegExp(`\\b${reactImport[1]}\\s*\\(`).exec(configText.slice(open, close));
  if (close === -1 || call === null) return { status: 'unrecognized', reason: 'no-react-plugin' };
  const callOpen = open + call.index + call[0].length - 1;
  const callEnd = closingIndex(configText, callOpen, '(', ')');
  if (callEnd === -1) return { status: 'unrecognized', reason: 'no-react-plugin' };
  const eol = eolOf(configText);
  const importEnd = reactImport.index + reactImport[0].replace(/\r$/, '').length;
  const withPlugin = called ? configText : `${configText.slice(0, callEnd)}, ${name}()${configText.slice(callEnd)}`;
  const text = imported !== undefined ? withPlugin : `${withPlugin.slice(0, importEnd)}${eol}${TAILWIND_VITE_IMPORT}${withPlugin.slice(importEnd)}`;
  return { status: 'applied', text };
}

/** Puts `import '<spec>';` on the module's first line. A module with no import statement is a
 * shape the edit doesn't guess at; one that already imports `spec` is left alone. */
export function prependStylesheetImport(moduleText: string, spec: string): EditResult {
  const escaped = spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`^\\s*import\\s+['"]${escaped}['"]`, 'm').test(moduleText)) return { status: 'already-applied' };
  if (!/^\s*import\s/m.test(moduleText)) return { status: 'unrecognized', reason: 'no-imports' };
  return { status: 'applied', text: `${stylesheetImportLine(spec)}${eolOf(moduleText)}${moduleText}` };
}

/** `@import "tailwindcss"` with either quote and any trailing arguments (`source(…)`, `prefix(…)`). */
/** `@import "tailwindcss"`, or one of its parts (`tailwindcss/utilities.css` …), which is how an
 * app leaves Preflight out. */
const TAILWIND_IMPORT = /^@import\s+['"]tailwindcss(?:\/[^'"]+)?['"][^;\r\n]*;?[ \t]*\r?$/m;

/**
 * Makes the stylesheet load Tailwind and scan `sourceLine`'s path: the import goes first (after
 * a leading `@charset`), the `@source` line right after it. Only what is missing is added;
 * existing rules stay below.
 */
export function ensureTailwindCss(cssText: string, sourceLine: string): EditResult {
  const eol = eolOf(cssText);
  const wanted = tailwindSourcePaths(sourceLine)[0];
  const hasSource = tailwindSourcePaths(cssText).includes(wanted);
  const existing = TAILWIND_IMPORT.exec(cssText);
  if (existing !== null && hasSource) return { status: 'already-applied' };
  if (existing !== null) {
    const end = existing.index + existing[0].replace(/\r$/, '').length;
    const rest = cssText.slice(end);
    // the @source line takes the import's line break; an import on the last line gets one
    const tail = rest.startsWith(eol) ? rest : `${eol}${rest}`;
    return { status: 'applied', text: `${cssText.slice(0, end)}${eol}${sourceLine}${tail}` };
  }
  const head = hasSource ? `${TAILWIND_CSS_IMPORT}${eol}` : `${TAILWIND_CSS_IMPORT}${eol}${sourceLine}${eol}`;
  // CSS allows nothing before @charset, so the import goes right after it.
  const charset = /^@charset\s[^\r\n]*\r?\n/.exec(cssText);
  const at = charset === null ? 0 : charset[0].length;
  return { status: 'applied', text: `${cssText.slice(0, at)}${head}${cssText.slice(at)}` };
}

/** The local stylesheet a Next.js root layout imports (`import './global.css'` in Nx's
 * template). Package stylesheets don't count; none or several is a shape left to the user. */
export function layoutStylesheet(layoutText: string): { status: 'found'; spec: string } | { status: 'unrecognized'; reason: 'no-css-import' | 'several-css-imports' } {
  const specs = [...layoutText.matchAll(/^\s*import\s+['"](\.\.?\/[^'"]+\.css)['"]/gm)].map((match) => match[1]);
  if (specs.length === 0) return { status: 'unrecognized', reason: 'no-css-import' };
  if (specs.length > 1) return { status: 'unrecognized', reason: 'several-css-imports' };
  return { status: 'found', spec: specs[0] };
}

/** Whether a PostCSS config already loads Tailwind v4's plugin. */
export function postcssHasTailwind(text: string): boolean {
  return text.includes('@tailwindcss/postcss');
}

/** Whether the stylesheet loads Tailwind (`@import "tailwindcss"`, any quotes or arguments). */
export function hasTailwindImport(cssText: string): boolean {
  return TAILWIND_IMPORT.test(cssText);
}

/** The paths `@source` lines add to Tailwind's scan, as written (relative to the stylesheet).
 * `@source not …` lines exclude paths and don't count. */
export function tailwindSourcePaths(cssText: string): string[] {
  return [...cssText.matchAll(/^[ \t]*@source\s+['"]([^'"]+)['"]/gm)].map((match) => match[1]);
}
