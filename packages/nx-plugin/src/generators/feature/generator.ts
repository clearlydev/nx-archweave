import type { Tree } from '@nx/devkit';
import { sliceGenerator } from '../slice/standalone.ts';
import type { FeatureGeneratorSchema } from './schema.d.ts';

/** Thin wrapper — all behavior lives in the shared `slice/core.ts`,
 * fixed here to the `features` layer. */
export async function featureGenerator(tree: Tree, options: FeatureGeneratorSchema): Promise<void> {
  await sliceGenerator(tree, 'features', options);
}

export default featureGenerator;
