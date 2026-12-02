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

export type ApplyFsdEslintResult =
  | { status: 'applied'; text: string }
  | { status: 'already-applied' }
  | { status: 'unrecognized' };

/**
 * Inserts the import after the last import and the spread entry as the last element of the
 * config array. Recognised shapes: Nx's React and Next.js app configs (exactly one
 * `export default [`, the file ends with `];`) and create-next-app's (`const eslintConfig = [...]`
 * or `defineConfig([...])`, then `export default eslintConfig;`) — with none of our import yet.
 */
export function applyFsdEslintConfig(configText: string, severity: FsdEnforcement, root = 'src', framework: FsdEslintFrameworkOptions = {}): ApplyFsdEslintResult {
  if (classifyFsdEslintConfig(configText) === 'applied') return { status: 'already-applied' };
  return insertConfigEntries(configText, [buildFsdEslintImportLine()], [buildFsdEslintEntry(severity, root, framework)]);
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
