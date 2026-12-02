import { posix } from 'node:path';
import { hasTailwindImport } from './tailwind-edits.ts';

/** How a caller reads workspace files, by workspace-relative path: add-tailwind through the Nx
 * Tree, doctor from disk. */
export interface StylesheetFiles {
  read(path: string): string | null;
  /** Entry names in a directory; empty when it doesn't exist. */
  children(dir: string): string[];
  isFile(path: string): boolean;
}

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?)$/;
/** Enough files to find the import, few enough to stay quick on a large app. */
const SCAN_LIMIT = 2000;

const prefixOf = (root: string): string => (root === '' || root === '.' ? '' : `${root}/`);

/** Where a React + Vite app's app-layer stylesheet lives, from the workspace root. */
export const viteAppLayerStylesheet = (sourceRoot: string): string => `${prefixOf(sourceRoot)}app/styles/index.css`;

function sourceFiles(files: StylesheetFiles, dir: string, out: string[] = []): string[] {
  for (const name of files.children(dir)) {
    if (out.length >= SCAN_LIMIT) break;
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const path = `${prefixOf(dir)}${name}`;
    if (!files.isFile(path)) sourceFiles(files, path, out);
    else if (SOURCE_FILE.test(name)) out.push(path);
  }
  return out;
}

/**
 * The local stylesheets a React + Vite app loads, workspace-relative: the ones a module under
 * the source root imports and the ones index.html links (`/src/x.css` is from the app root,
 * Vite's root in an Nx app). CSS modules don't count.
 */
export function loadedViteStylesheets(app: { root: string; sourceRoot: string }, files: StylesheetFiles): string[] {
  const appDir = prefixOf(app.root);
  const sheets = new Set<string>();
  for (const file of sourceFiles(files, app.sourceRoot)) {
    for (const match of (files.read(file) ?? '').matchAll(/^\s*import\s+['"](\.\.?\/[^'"]+\.css)['"]/gm)) {
      sheets.add(posix.normalize(posix.join(posix.dirname(file), match[1])));
    }
  }
  for (const match of (files.read(`${appDir}index.html`) ?? '').matchAll(/<link\b[^>]*\bhref=["']([^"':]+\.css)["'][^>]*>/gi)) {
    const href = match[1];
    sheets.add(posix.normalize(href.startsWith('/') ? `${appDir}${href.slice(1)}` : `${appDir}${href}`));
  }
  return [...sheets];
}

/**
 * The stylesheet a React + Vite app loads Tailwind from: the app-layer one when it is loaded and
 * imports Tailwind, otherwise the first loaded one that does; null when none does.
 */
export function viteTailwindEntry(app: { root: string; sourceRoot: string }, files: StylesheetFiles, loaded = loadedViteStylesheets(app, files)): string | null {
  const wired = loaded.filter((path) => hasTailwindImport(files.read(path) ?? ''));
  const appLayer = viteAppLayerStylesheet(app.sourceRoot);
  return wired.includes(appLayer) ? appLayer : (wired[0] ?? null);
}
