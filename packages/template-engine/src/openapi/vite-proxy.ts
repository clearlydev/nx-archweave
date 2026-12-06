import { maskComments } from '../backend/eslint-boundaries.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

const SERVER_BLOCK = /(?<![\w$.])server\s*:\s*\{/g;

/**
 * Adds the `/api` dev proxy line to the `server` block of the Vite config Nx writes: one `server: {`
 * whose last option ends with a comma and whose closing brace has its own line, with no `proxy`
 * yet. already-applied: the block's proxy already has an `/api` entry. Any other shape is reported
 * (unrecognized), never written.
 */
export function addViteApiProxy(text: string, line: string): EditResult {
  const masked = maskComments(text);
  const opens = [...masked.matchAll(SERVER_BLOCK)].map((match) => (match.index ?? 0) + match[0].length - 1);
  if (opens.length === 0) return { status: 'unrecognized', reason: 'no-server-block' };
  if (opens.length > 1) return { status: 'unrecognized', reason: 'several-server-blocks' };
  const open = opens[0];
  const close = closingBrace(masked, open);
  if (close === -1) return { status: 'unrecognized', reason: 'server-shape' };
  const block = masked.slice(open, close);
  if (/(?<![\w$])proxy\s*:/.test(block)) {
    return /['"]\/api['"]\s*:/.test(block) ? { status: 'already-applied' } : { status: 'unrecognized', reason: 'proxy-already-set' };
  }
  const closeLineStart = masked.lastIndexOf('\n', close) + 1;
  const before = masked.slice(open + 1, closeLineStart);
  if (masked.slice(closeLineStart, close).trim() !== '' || !/,\s*$/.test(before)) return { status: 'unrecognized', reason: 'server-shape' };
  const firstOption = /\n([ \t]+)\S/.exec(masked.slice(open));
  if (firstOption === null) return { status: 'unrecognized', reason: 'server-shape' };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return { status: 'applied', text: `${text.slice(0, closeLineStart)}${firstOption[1]}${line}${eol}${text.slice(closeLineStart)}` };
}

/** The index of the brace that closes the one at `open`, in comment-masked text (strings skipped). */
function closingBrace(masked: string, open: number): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < masked.length; i++) {
    const c = masked[i];
    if (quote !== '') {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}
