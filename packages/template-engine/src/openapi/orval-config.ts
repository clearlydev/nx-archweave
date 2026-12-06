import { maskComments } from '../backend/eslint-boundaries.ts';

/** The config files orval looks for in the workspace root. */
export const ORVAL_CONFIG_FILES = ['orval.config.ts', 'orval.config.js', 'orval.config.mjs', 'orval.config.mts'] as const;

export type OrvalAppendResult =
  | { status: 'applied'; text: string }
  | { status: 'already-applied' }
  /** An entry with this name holds something else. */
  | { status: 'name-taken' }
  /** `no-default-object`: the default export isn't an object literal (defineConfig, a function, a
   * Promise, a variable, CommonJS); `spread` / `computed-key`: the entry names can't be read. */
  | { status: 'unrecognized'; reason: 'no-default-object' | 'spread' | 'computed-key' };

/** Blanks the inside of string and template literals (comments are already blanked), keeping
 * every index, so brackets and words in strings never count as code. */
function maskStrings(text: string): string {
  const out = text.split('');
  let quote = '';
  for (let index = 0; index < text.length; index++) {
    const c = text[index];
    if (quote === '') {
      if (c === "'" || c === '"' || c === '`') quote = c;
    } else if (c === '\\') {
      out[index] = ' ';
      if (index + 1 < text.length && text[index + 1] !== '\n') out[index + 1] = ' ';
      index++;
    } else if (c === quote) {
      quote = '';
    } else if (c !== '\n') {
      out[index] = ' ';
    }
  }
  return out.join('');
}

/** The index just past the bracket that closes the one opened at `open`, in masked code. */
function closingIndex(code: string, open: number): number {
  let depth = 0;
  for (let index = open; index < code.length; index++) {
    if ('{[('.includes(code[index])) depth++;
    else if ('}])'.includes(code[index]) && --depth === 0) return index + 1;
  }
  return -1;
}

/** The top-level members of the object whose braces are at `open` and `close - 1`, as
 * [start, end) ranges between its commas. */
function topLevelMembers(code: string, open: number, close: number): [number, number][] {
  const members: [number, number][] = [];
  let depth = 0;
  let start = open + 1;
  for (let index = open + 1; index < close - 1; index++) {
    const c = code[index];
    if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) depth--;
    else if (c === ',' && depth === 0) {
      members.push([start, index]);
      start = index + 1;
    }
  }
  members.push([start, close - 1]);
  return members.filter(([from, to]) => code.slice(from, to).trim() !== '');
}

const QUOTED_KEY = /^(['"])((?:\\.|(?!\1)[^\\])*)\1\s*:/;
const IDENTIFIER_KEY = /^([A-Za-z_$][\w$]*)\s*(?::|\(|$)/;

/**
 * Adds one app's entry (rendered by the templates' orvalAppEntry, named `name`) to an existing
 * orval config. Only a default-exported object literal is edited; its entry names must all be
 * readable. The same entry already there is a no-op; another entry under the name is refused.
 */
export function appendOrvalEntry(text: string, name: string, entry: string): OrvalAppendResult {
  const comments = maskComments(text);
  const code = maskStrings(comments);
  const exports = [...code.matchAll(/\bexport\s+default\s+/g)];
  if (exports.length !== 1) return { status: 'unrecognized', reason: 'no-default-object' };
  const open = exports[0].index + exports[0][0].length;
  if (code[open] !== '{') return { status: 'unrecognized', reason: 'no-default-object' };
  const close = closingIndex(code, open);
  if (close === -1) return { status: 'unrecognized', reason: 'no-default-object' };

  const names: string[] = [];
  for (const [from, to] of topLevelMembers(code, open, close)) {
    const member = comments.slice(from, to).trim();
    if (member.startsWith('...')) return { status: 'unrecognized', reason: 'spread' };
    if (member.startsWith('[')) return { status: 'unrecognized', reason: 'computed-key' };
    const key = QUOTED_KEY.exec(member)?.[2] ?? IDENTIFIER_KEY.exec(member)?.[1];
    if (key === undefined) return { status: 'unrecognized', reason: 'no-default-object' };
    names.push(key);
  }

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = entry.replace(/\r?\n/g, eol);
  if (names.includes(name)) return text.includes(lines) ? { status: 'already-applied' } : { status: 'name-taken' };

  let last = close - 2;
  while (last > open && /\s/.test(code[last])) last--;
  const closingLine = text.lastIndexOf('\n', close - 1) + 1;
  const ownLine = code.slice(closingLine, close - 1).trim() === '';
  // the entry goes before the closing brace — on the brace's own line when it has one
  let result = ownLine ? text.slice(0, closingLine) + lines + text.slice(closingLine) : text.slice(0, close - 1) + eol + lines + text.slice(close - 1);
  if (last > open && code[last] !== ',') result = result.slice(0, last + 1) + ',' + result.slice(last + 1);
  return { status: 'applied', text: result };
}
