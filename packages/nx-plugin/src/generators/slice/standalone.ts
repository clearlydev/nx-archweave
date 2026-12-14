import type { Tree } from '@nx/devkit';
import type { FsdSliceLayer } from '@nx-archweave/template-engine';
import { resolveDryRun } from '../shared/dry-run.ts';
import { refusalFailure } from '../shared/refusal-exit.ts';
import { runFsdSlice, type SliceGeneratorSchema } from './core.ts';
import { renderSliceReport } from './render.ts';

const GENERATOR_FOR_LAYER: Record<FsdSliceLayer, string> = {
  pages: 'page',
  widgets: 'widget',
  features: 'feature',
  entities: 'entity',
  shared: 'shared',
};

/** The `nx g` entry point of the `page` / `widget` / `feature` / `entity` / `shared` generators:
 * prints the report, and a refused run exits non-zero. */
export async function sliceGenerator(tree: Tree, layer: FsdSliceLayer, options: SliceGeneratorSchema): Promise<void> {
  const report = runFsdSlice(tree, layer, { ...options, dryRun: resolveDryRun(options) });
  console.log(renderSliceReport(report));
  const failure = refusalFailure(GENERATOR_FOR_LAYER[layer], report.refused ? 'refused' : null);
  if (failure !== null) throw failure;
}
