import type { Tree } from '@nx/devkit';
import { sliceGenerator } from '../slice/standalone.ts';
import type { PageGeneratorSchema } from './schema.d.ts';

/** Thin wrapper — all behavior lives in the shared `slice/core.ts`,
 * fixed here to the `pages` layer. */
export async function pageGenerator(tree: Tree, options: PageGeneratorSchema): Promise<void> {
  await sliceGenerator(tree, 'pages', options);
}

export default pageGenerator;
