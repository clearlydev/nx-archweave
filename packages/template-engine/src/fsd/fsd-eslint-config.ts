import type { FsdEnforcement, ToolkitFrontend, ToolkitLocale } from '@nx-archweave/shared';
import { buildFsdEslintEntry, buildFsdEslintImportLine, buildFsdEslintSnippet, buildFsdLayerGuide, FSD_ESLINT_MODULE, type FsdEslintFrameworkOptions } from '@nx-archweave/templates';
import { maskComments } from '../backend/eslint-boundaries.ts';
import { insertConfigEntries } from '../lib/eslint-config-array.ts';
import { profileById, type FrameworkProfile } from '../frameworks/profiles.ts';

/**
 * The frontend app's eslint.config.mjs is where the FSD rule lives.
 * Same contract as the backend axis' root-config writer: recognition is deliberately
 * narrow, a mixed or hand-edited shape is never written to — the report degrades to the
 * paste-ready snippet instead.
 */

export type FsdEslintClassification = 'applied' | 'absent';

/** Doctor's read-only view: our import line, outside comments, means the rule is wired. */
export function classifyFsdEslintConfig(configText: string): FsdEslintClassification {
  return maskComments(configText).includes(FSD_ESLINT_MODULE) ? 'applied' : 'absent';
}

/** Why a rule already there keeps its severity: a value that is not one a preset writes, no
 * `severity` key (the rule's own default applies), or more than one `fsdBoundaries` entry. */
export type FsdSeverityKeptReason = 'not-a-preset-value' | 'no-severity' | 'several-entries';

export type ApplyFsdEslintResult =
  | { status: 'applied'; text: string }
  | { status: 'already-applied' }
  | { status: 'severity-changed'; from: FsdEnforcement; to: FsdEnforcement; text: string }
  | { status: 'severity-kept'; found: string | null; reason: FsdSeverityKeptReason }
  | { status: 'unrecognized' };

/**
 * Inserts the import after the last import and the spread entry as the last element of the
 * config array. Recognised shapes: Nx's React and Next.js app configs (exactly one
 * `export default [`, the file ends with `];`) and create-next-app's (`const eslintConfig = [...]`
 * or `defineConfig([...])`, then `export default eslintConfig;`) — with none of our import yet.
 *
 * With the import already there, the entry's severity is compared instead: a different preset
 * value (`warn` / `error`) is changed, anything else is kept and reported. An entry still in the
 * shape a fresh write produces is written again as a fresh write would (so a one-line entry that
 * grows past the print width is wrapped); one with options the user added only gets its value
 * replaced. The file's quotes and line endings are kept either way.
 */
export function applyFsdEslintConfig(configText: string, severity: FsdEnforcement, root = 'src', framework: FsdEslintFrameworkOptions = {}): ApplyFsdEslintResult {
  if (classifyFsdEslintConfig(configText) === 'absent') {
    return insertConfigEntries(configText, [buildFsdEslintImportLine()], [buildFsdEslintEntry(severity, root, framework)]);
  }
  const entries = findFsdEntries(configText);
  // The import without an entry is the user's own wiring: nothing to compare.
  if (entries.length === 0) return { status: 'already-applied' };
  if (entries.length > 1) return { status: 'severity-kept', found: null, reason: 'several-entries' };
  const entry = entries[0];
  const value = readSeverity(configText, entry);
  if (value === null) return { status: 'severity-kept', found: null, reason: 'no-severity' };
  if (value.kind === 'other') return { status: 'severity-kept', found: value.text, reason: 'not-a-preset-value' };
  if (value.severity === severity) return { status: 'already-applied' };

  const eol = configText.includes('\r\n') ? '\r\n' : '\n';
  const original = configText.slice(entry.start, entry.end);
  const generated = (level: FsdEnforcement) => buildFsdEslintEntry(level, root, framework);
  const sameShape = normalizeEntry(original) === normalizeEntry(generated(value.severity));
  const replacement = sameShape
    ? withQuote(generated(severity), value.quote).replace(/\n/g, eol).replace(/,$/, original.trimEnd().endsWith(',') ? ',' : '')
    : original.slice(0, value.start - entry.start) + severity + original.slice(value.end - entry.start);
  return { status: 'severity-changed', from: value.severity, to: severity, text: configText.slice(0, entry.start) + replacement + configText.slice(entry.end) };
}

interface FsdEntrySpan {
  /** Where `...fsdBoundaries(` starts. */
  start: number;
  /** Just past the closing `)` and its trailing comma, when there is one. */
  end: number;
}

/** Every live `...fsdBoundaries(...)` spread: comments are masked, strings are skipped while
 * matching the parenthesis. */
function findFsdEntries(text: string): FsdEntrySpan[] {
  const masked = maskComments(text);
  const spans: FsdEntrySpan[] = [];
  for (const match of masked.matchAll(/\.\.\.\s*fsdBoundaries\s*\(/g)) {
    const close = matchingParen(masked, match.index + match[0].length - 1);
    if (close === -1) continue;
    const end = masked[close + 1] === ',' ? close + 2 : close + 1;
    spans.push({ start: match.index, end });
  }
  return spans;
}

/** The index of the `)` closing the `(` at `open`, or -1. */
function matchingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '(' || c === '{' || c === '[') {
      depth++;
    } else if (c === ')' || c === '}' || c === ']') {
      depth--;
      if (depth === 0) return c === ')' ? i : -1;
    }
  }
  return -1;
}

type SeverityValue =
  | { kind: 'preset'; severity: FsdEnforcement; quote: string; start: number; end: number }
  | { kind: 'other'; text: string };

/** The entry's `severity` option: a quoted `warn` / `error` with where its value sits, the raw
 * text of any other value, or null when the entry has no `severity` key. */
function readSeverity(text: string, entry: FsdEntrySpan): SeverityValue | null {
  const body = maskComments(text).slice(entry.start, entry.end);
  const key = /\bseverity\s*:\s*/.exec(body);
  if (key === null) return null;
  const valueStart = key.index + key[0].length;
  const quoted = /^(['"])(warn|error)\1/.exec(body.slice(valueStart));
  if (quoted !== null) {
    const start = entry.start + valueStart + 1;
    return { kind: 'preset', severity: quoted[2] as FsdEnforcement, quote: quoted[1], start, end: start + quoted[2].length };
  }
  const raw = /^[^,}\r\n]*/.exec(body.slice(valueStart))?.[0].trim() ?? '';
  return { kind: 'other', text: raw };
}

/** An entry with quotes, whitespace and trailing commas ignored — the same options in the same order. */
function normalizeEntry(entry: string): string {
  return entry.replace(/"/g, "'").replace(/\s+/g, '').replace(/,(?=[)}\]])/g, '').replace(/,$/, '');
}

function withQuote(entry: string, quote: string): string {
  return quote === "'" ? entry : entry.replace(/'/g, quote);
}

export function buildFsdEslintPasteSnippet(severity: FsdEnforcement, locale: ToolkitLocale, root = 'src', framework: FsdEslintFrameworkOptions = {}): string {
  return buildFsdEslintSnippet({ severity, locale, root, framework });
}

// --- layer guide (what add-fsd-lite prints instead of creating folders) ---

export type FsdLayer = 'app' | 'pages' | 'features' | 'entities' | 'shared';

/** The directory a layer lives in: its own name unless the framework's router owns that name. */
export function fsdLayerDirName(frontend: ToolkitFrontend, layer: FsdLayer): string {
  return profileById(frontend).layerDirs[layer] ?? layer;
}

export function fsdLayersFor(frontend: ToolkitFrontend): FsdLayer[] {
  return [...profileById(frontend).layers];
}

/** The guide for one app. `profile` is the framework as found in that app, which can differ from
 * the id's default (an Expo app without expo-router keeps its app layer in app/). */
export function composeFsdLayerGuide({ profile, sourceRoot, locale, runNx }: { profile: FrameworkProfile; sourceRoot: string; locale: ToolkitLocale; runNx?: string }): string {
  const layers = [...profile.layers];
  return buildFsdLayerGuide({ layers, directories: layers.map((layer) => profile.layerDirs[layer] ?? layer), sourceRoot, locale, runNx });
}
