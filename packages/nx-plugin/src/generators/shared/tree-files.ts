import type { Tree } from '@nx/devkit';
import type { StylesheetFiles } from '@nx-archweave/template-engine';

/** The Nx Tree, read the way the shared stylesheet lookup reads files (doctor reads disk). */
export const treeFiles = (tree: Tree): StylesheetFiles => ({
  read: (path) => tree.read(path, 'utf-8'),
  children: (dir) => tree.children(dir),
  isFile: (path) => tree.isFile(path),
});
