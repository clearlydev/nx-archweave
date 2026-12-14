import type { Tree } from '@nx/devkit';
import { sliceGenerator } from '../slice/standalone.ts';
import type { EntityGeneratorSchema } from './schema.d.ts';

/** Thin wrapper — all behavior lives in the shared `slice/core.ts`,
 * fixed here to the `entities` layer. */
export async function entityGenerator(tree: Tree, options: EntityGeneratorSchema): Promise<void> {
  await sliceGenerator(tree, 'entities', options);
}

export default entityGenerator;
