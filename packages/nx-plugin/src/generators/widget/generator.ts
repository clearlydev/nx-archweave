import type { Tree } from '@nx/devkit';
import { sliceGenerator } from '../slice/standalone.ts';
import type { WidgetGeneratorSchema } from './schema.d.ts';

/** Thin wrapper — all behavior lives in the shared `slice/core.ts`,
 * fixed here to the `widgets` layer. */
export async function widgetGenerator(tree: Tree, options: WidgetGeneratorSchema): Promise<void> {
  await sliceGenerator(tree, 'widgets', options);
}

export default widgetGenerator;
