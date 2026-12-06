import { maskComments } from '../backend/eslint-boundaries.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

/** The rule add-openapi adds to the api's ESLint config: the import it restricts and its config object. */
export interface ApiLintRuleLines {
  importName: string;
  lines: readonly string[];
}

/** The app ESLint config Nx writes: the root config imported as baseConfig, spread into an array
 * that is exported. Comments are masked first; whitespace is free, nothing else is. */
const NX_APP_CONFIG =
  /^\s*import baseConfig from '[^']+';\s*const eslintConfig = (\[\s*\.\.\.baseConfig\s*\]);\s*export default eslintConfig;\s*$/;

/**
 * Adds the api's `no-restricted-imports` object after `...baseConfig` in the config Nx writes.
 * already-applied: the restricted import is already named outside a comment. unrecognized: any
 * other shape — never written; the caller reports the lines instead.
 */
export function addApiLintRule(text: string, rule: ApiLintRuleLines): EditResult {
  const masked = maskComments(text);
  if (masked.includes(`'${rule.importName}'`) || masked.includes(`"${rule.importName}"`)) return { status: 'already-applied' };
  const match = NX_APP_CONFIG.exec(masked);
  if (match === null) return { status: 'unrecognized', reason: 'not-nx-app-config' };
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const start = match.index + match[0].indexOf(match[1]);
  const array = ['[', '  ...baseConfig,', ...rule.lines.map((line, i) => `  ${line}${i === rule.lines.length - 1 ? ',' : ''}`), ']'].join(eol);
  return { status: 'applied', text: text.slice(0, start) + array + text.slice(start + match[1].length) };
}
