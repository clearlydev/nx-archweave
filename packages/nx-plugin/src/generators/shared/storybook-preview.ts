import { posix } from 'node:path';
import type { Tree } from '@nx/devkit';
import { ensurePreviewImport, stylesheetImportLine, tailwindEntryStylesheet } from '@nx-archweave/template-engine';
import { treeFiles } from './tree-files.ts';

const STORYBOOK_PREVIEWS = ['preview.ts', 'preview.tsx', 'preview.mts', 'preview.js', 'preview.jsx'];

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

/** One edit of the app's `.storybook/preview`, in the shape both generators report. */
export interface PreviewStep {
  file: string;
  outcome: 'applied' | 'already-applied' | 'not-wired';
  reason?: string;
  lines?: string[];
}

/**
 * Storybook's preview loads the stylesheet the app loads Tailwind from, as its first import.
 * add-storybook runs it for an app add-tailwind recorded, and add-tailwind for an app
 * add-storybook recorded, so whichever runs second adds the line, once. add-storybook asks for
 * the stylesheet to exist (an import of a missing file breaks build-storybook); add-tailwind
 * writes it in the same run, so in its dry run it isn't there yet.
 */
export function storybookPreviewStep(
  tree: Tree,
  app: { root: string; sourceRoot: string; framework: 'react-vite' | 'next' },
  write: boolean,
  options: { stylesheetMustExist?: boolean } = {},
): PreviewStep {
  const storybookDir = `${prefixOf(app.root)}.storybook`;
  const preview = STORYBOOK_PREVIEWS.map((name) => `${storybookDir}/${name}`).find((path) => tree.exists(path)) ?? `${storybookDir}/preview.ts`;
  const stylesheet = tailwindEntryStylesheet(app, treeFiles(tree));
  if (stylesheet === null || (options.stylesheetMustExist && !tree.exists(stylesheet))) return { file: preview, outcome: 'not-wired', reason: 'no-tailwind-stylesheet', lines: [] };
  const relative = posix.relative(storybookDir, stylesheet);
  const spec = relative.startsWith('.') ? relative : `./${relative}`;
  const text = tree.read(preview, 'utf-8');
  if (text === null) return { file: preview, outcome: 'not-wired', reason: 'no-preview', lines: [stylesheetImportLine(spec)] };
  const result = ensurePreviewImport(text, spec);
  if (result.status === 'applied' && write) tree.write(preview, result.text);
  return result.status === 'unrecognized' ? { file: preview, outcome: 'not-wired', reason: result.reason, lines: [stylesheetImportLine(spec)] } : { file: preview, outcome: result.status };
}
