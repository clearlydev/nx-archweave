import type { Tree } from '@nx/devkit';
import { sliceGenerator } from '../slice/standalone.ts';
import type { SharedGeneratorSchema } from './schema.d.ts';

/** Thin wrapper — all behavior lives in the shared `slice/core.ts`,
 * fixed here to the `shared` layer. */
export async function sharedGenerator(tree: Tree, options: SharedGeneratorSchema): Promise<void> {
  await sliceGenerator(tree, 'shared', options);
}

export default sharedGenerator;
