import { maskComments } from '../backend/eslint-boundaries.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

/** The rule add-openapi adds to the api's ESLint config: the import it restricts and its config object. */
export interface ApiLintRuleLines {
  importName: string;
  lines: readonly string[];
}

/** The app ESLint config Nx writes: the root config imported as baseConfig, spread into an array
 * that is exported, with single or double quotes (Nx writes double ones where nothing reformats
 * them). Comments are masked first; whitespace is free, nothing else is. Group 1 is the import's
 * quote, group 2 the array. */
const NX_APP_CONFIG =
  /^\s*import baseConfig from (['"])[^'"]+\1;\s*const eslintConfig = (\[\s*\.\.\.baseConfig\s*\]);\s*export default eslintConfig;\s*$/;

export type Quote = "'" | '"';

/**
 * Adds the api's `no-restricted-imports` object after `...baseConfig` in the config Nx writes, in
 * that config's own style: `rule` renders it in the import line's quote, and it is indented like
 * the `...baseConfig` line (two spaces when the array is on one line). already-applied: the
 * restricted import is already named outside a comment. unrecognized: any other shape — never
 * written; the caller reports the lines instead.
 */
export function addApiLintRule(text: string, rule: (quote: Quote) => ApiLintRuleLines): EditResult {
  const masked = maskComments(text);
  const { importName } = rule("'");
  if (masked.includes(`'${importName}'`) || masked.includes(`"${importName}"`)) return { status: 'already-applied' };
  const match = NX_APP_CONFIG.exec(masked);
  if (match === null) return { status: 'unrecognized', reason: 'not-nx-app-config' };
  const [, quote, arrayText] = match;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const step = /\n([ \t]+)\.\.\.baseConfig/.exec(arrayText)?.[1] ?? '  ';
  // the rule's lines are indented in steps of two spaces; each step becomes the config's own
  const indent = (line: string): string => line.replace(/^((?: {2})*)/, (lead) => step.repeat(lead.length / 2));
  const { lines } = rule(quote as Quote);
  const start = match.index + match[0].indexOf(arrayText);
  const array = ['[', `${step}...baseConfig,`, ...lines.map((line, i) => `${step}${indent(line)}${i === lines.length - 1 ? ',' : ''}`), ']'].join(eol);
  return { status: 'applied', text: text.slice(0, start) + array + text.slice(start + arrayText.length) };
}
