import { maskComments } from '../backend/eslint-boundaries.ts';

const EXPORT_DEFAULT_ARRAY = /export\s+default\s+\[/g;
/** A top-level static import, single- or multi-line, ending in `from '...';`. */
const IMPORT_STATEMENT = /^import\b[^;]*?\bfrom\s+['"][^'"]+['"]\s*;?[ \t]*$/gm;
/** The config's closing `]` (optionally `;`), with nothing but whitespace after it. */
const CLOSING_BRACKET = /\]\s*;?\s*$/;

/** The `]` that closes the array opening at `open` (a `[`), skipping strings; -1 when unbalanced. */
function closingBracketOf(masked: string, open: number): number {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    const ch = masked[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      for (i++; i < masked.length && masked[i] !== ch; i++) if (masked[i] === '\\') i++;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']' && --depth === 0) return i;
  }
  return -1;
}

/** create-next-app's shape: `const eslintConfig = [...]` (or `= defineConfig([...])`) and
 * `export default eslintConfig;` — the index of the array's closing `]`, or -1. */
function namedConfigArrayEnd(masked: string): number {
  const exported = [...masked.matchAll(/export\s+default\s+([A-Za-z_$][\w$]*)\s*;?/g)];
  if (exported.length !== 1) return -1;
  const declaration = new RegExp(`(?:const|let|var)\\s+${exported[0][1].replace(/\$/g, '\\$')}\\s*=\\s*(?:defineConfig\\s*\\(\\s*)?\\[`).exec(masked);
  if (declaration === null) return -1;
  return closingBracketOf(masked, declaration.index + declaration[0].length - 1);
}

/**
 * Adds `entries` (each a whole element, with its trailing comma) as the last elements of a flat
 * ESLint config's array and `imports` after its last top-level import (else at the top).
 * Recognised shapes: exactly one `export default [` with the file ending in `];` (Nx's app
 * configs), and `const x = [...]` or `defineConfig([...])` exported as `export default x;`
 * (create-next-app's). Anything else is left to the caller to report.
 */
export function insertConfigEntries(configText: string, imports: string[], entries: string[]): { status: 'applied'; text: string } | { status: 'unrecognized' } {
  const masked = maskComments(configText);
  EXPORT_DEFAULT_ARRAY.lastIndex = 0;
  const exportMatches = masked.match(EXPORT_DEFAULT_ARRAY) ?? [];
  const closing = CLOSING_BRACKET.exec(masked);
  const closingIndex = exportMatches.length === 1 && closing !== null ? closing.index : namedConfigArrayEnd(masked);
  if (closingIndex === -1) return { status: 'unrecognized' };

  const eol = configText.includes('\r\n') ? '\r\n' : '\n';

  // entries: before the closing bracket, indented like the config's elements (two spaces by
  // Nx convention; the element before decides whether a separating comma is needed)
  const before = configText.slice(0, closingIndex);
  const lastNonSpace = before.replace(/\s+$/, '');
  const needsComma = entries.length > 0 && !lastNonSpace.endsWith(',') && !lastNonSpace.endsWith('[');
  const entryText = entries.length === 0 ? before.slice(lastNonSpace.length) : `${needsComma ? ',' : ''}${entries.map((entry) => `${eol}  ${entry.replace(/\n/g, eol)}`).join('')}${eol}`;
  const withEntries = `${lastNonSpace}${entryText}${configText.slice(closingIndex)}`;
  if (imports.length === 0) return { status: 'applied', text: withEntries };

  // imports: after the last top-level import, else at the very top
  IMPORT_STATEMENT.lastIndex = 0;
  let lastImportEnd = -1;
  const maskedWithEntries = maskComments(withEntries);
  for (let m = IMPORT_STATEMENT.exec(maskedWithEntries); m !== null; m = IMPORT_STATEMENT.exec(maskedWithEntries)) {
    lastImportEnd = m.index + m[0].length;
  }
  const importText = imports.join(eol);
  const text =
    lastImportEnd === -1
      ? `${importText}${eol}${eol}${withEntries}`
      : `${withEntries.slice(0, lastImportEnd)}${eol}${importText}${withEntries.slice(lastImportEnd)}`;
  return { status: 'applied', text };
}
