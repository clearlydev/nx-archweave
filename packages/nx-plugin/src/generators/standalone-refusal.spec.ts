import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { addAgentRulesGenerator } from './add-agent-rules/generator.ts';
import { addBackendGenerator } from './add-backend/generator.ts';
import { addFsdLiteGenerator } from './add-fsd-lite/generator.ts';
import { addGithubTemplatesGenerator, PULL_REQUEST_TEMPLATE_PATH } from './add-github-templates/generator.ts';
import { addOpenApiGenerator } from './add-openapi/generator.ts';
import { addReviewGenerator } from './add-review/generator.ts';
import { addStorybookGenerator } from './add-storybook/generator.ts';
import { addTailwindGenerator } from './add-tailwind/generator.ts';
import { allowBuildsGenerator } from './allow-builds/generator.ts';
import { entityGenerator } from './entity/generator.ts';
import { featureGenerator } from './feature/generator.ts';
import { pageGenerator } from './page/generator.ts';
import { sharedGenerator } from './shared/generator.ts';
import { widgetGenerator } from './widget/generator.ts';

/**
 * A generator run on its own (`nx g …`) that refuses or aborts writes nothing, prints its report,
 * then exits non-zero with one line that points back to the report — the way init does. Its
 * dry run exits the same way. init has its own exit and its tests (init/generator.spec.ts).
 */
const noop = () => undefined;
const withPnpm = (tree: Tree) => {
  tree.write('pnpm-workspace.yaml', 'allowBuilds:\n  sharp: false\n');
  tree.write('pnpm-lock.yaml', "lockfileVersion: '9.0'\n\npackages:\n\n  sharp@0.34.5:\n    resolution: {}\n");
};
const withBrokenConfig = (tree: Tree) => tree.write('toolkit.config.json', '{ broken');

// [generator, run, refused | aborted, a line of its report, setup]; every row has five cells
const REFUSALS: [string, (tree: Tree) => Promise<unknown>, 'refused' | 'aborted', RegExp, (tree: Tree) => void][] = [
  ['page', (tree) => pageGenerator(tree, { name: 'x', project: 'nope' }), 'refused', /pages "x": refused — nothing was written/, noop],
  ['widget', (tree) => widgetGenerator(tree, { name: 'x', project: 'nope' }), 'refused', /widgets "x": refused — nothing was written/, noop],
  ['feature', (tree) => featureGenerator(tree, { name: 'x', project: 'nope' }), 'refused', /features "x": refused — nothing was written/, noop],
  ['entity', (tree) => entityGenerator(tree, { name: 'x', project: 'nope' }), 'refused', /entities "x": refused — nothing was written/, noop],
  ['shared', (tree) => sharedGenerator(tree, { name: 'components' }), 'refused', /shared "components": refused — nothing was written/, noop],
  ['add-openapi', (tree) => addOpenApiGenerator(tree, { project: 'nope' }), 'refused', /add-openapi refused — nothing was written/, noop],
  ['add-tailwind', (tree) => addTailwindGenerator(tree, { project: 'nope' }), 'refused', /add-tailwind refused — nothing was written/, noop],
  ['add-storybook', (tree) => addStorybookGenerator(tree, { project: 'nope' }), 'refused', /add-storybook refused — nothing was written/, noop],
  ['add-backend', (tree) => addBackendGenerator(tree, { backend: 'nest', frontendProject: 'nope' }), 'refused', /Refused: --frontendProject "nope"/, noop],
  ['add-fsd-lite', (tree) => addFsdLiteGenerator(tree, { frontend: 'react-vite', project: 'nope' }), 'aborted', /add-fsd-lite aborted — nothing was written/, noop],
  ['add-review', (tree) => addReviewGenerator(tree, {}), 'aborted', /add-review aborted — nothing was written/, withBrokenConfig],
  ['allow-builds', (tree) => allowBuildsGenerator(tree, { packages: ['not-a-dep'], apply: true }), 'refused', /allow-builds — refused \(nothing written\)/, withPnpm],
];

/** Registered generators with no refusal of their own to exit on: init exits through its own
 * report; add-agent-rules and add-github-templates keep a file the user changed and go on (below);
 * doctor only reads; the integration generators throw on a bad --tool, and install-integration
 * reports a failed install (create runs it as an optional step). A new generator joins REFUSALS
 * or this list, or the guard below fails. */
const NO_STANDALONE_REFUSAL = ['init', 'add-agent-rules', 'add-github-templates', 'doctor', 'add-integration', 'install-integration', 'record-integration'];

describe('a generator run on its own exits non-zero when it refuses or aborts', () => {
  const saved = process.env['NX_DRY_RUN'];
  let tree: Tree;
  let logs: string[];
  let spy: jest.SpyInstance;

  beforeEach(() => {
    delete process.env['NX_DRY_RUN'];
    tree = createTreeWithEmptyWorkspace();
    logs = [];
    spy = jest.spyOn(console, 'log').mockImplementation((msg) => {
      logs.push(String(msg));
    });
  });
  afterEach(() => {
    spy.mockRestore();
    if (saved === undefined) delete process.env['NX_DRY_RUN'];
    else process.env['NX_DRY_RUN'] = saved;
  });

  const expectRefusal = async (name: string, run: (tree: Tree) => Promise<unknown>, outcome: string, report: RegExp) => {
    const before = tree.listChanges().length;
    const error = await run(tree).then(
      () => null,
      (thrown: unknown) => thrown as Error,
    );
    expect(error?.message).toBe(`${name} ${outcome} — nothing was written; see the report above.`);
    // no stack: Nx prints the message alone as the last line, under the report
    expect(error?.stack).toBe('');
    expect(logs.join('\n')).toMatch(report);
    expect(tree.listChanges().length).toBe(before);
  };

  it.each(REFUSALS)('%s: prints the report, writes nothing and throws one line', async (name, run, outcome, report, prepare) => {
    prepare(tree);
    await expectRefusal(name, run, outcome, report);
  });

  it.each(REFUSALS)("%s: the same under Nx's --dry-run", async (name, run, outcome, report, prepare) => {
    process.env['NX_DRY_RUN'] = 'true';
    prepare(tree);
    await expectRefusal(name, run, outcome, report);
  });

  it('add-agent-rules: a block the user edited is kept, and the run still succeeds', async () => {
    await addAgentRulesGenerator(tree, {});
    tree.write('CLAUDE.md', (tree.read('CLAUDE.md', 'utf-8') ?? '').replace('## ', '## Our domain: coffee beans\n\n## '));
    const edited = tree.read('CLAUDE.md', 'utf-8');
    await expect(addAgentRulesGenerator(tree, {})).resolves.toBeUndefined();
    expect(logs.join('\n')).toMatch(/CLAUDE\.md: not written — the nx-archweave block was edited by hand/);
    expect(tree.read('CLAUDE.md', 'utf-8')).toBe(edited);
  });

  it('add-github-templates: a differing file is skipped, and the run still succeeds', async () => {
    tree.write(PULL_REQUEST_TEMPLATE_PATH, 'our own template\n');
    await expect(addGithubTemplatesGenerator(tree, {})).resolves.toBeUndefined();
    expect(tree.read(PULL_REQUEST_TEMPLATE_PATH, 'utf-8')).toBe('our own template\n');
  });

  it('covers every generator registered in generators.json', () => {
    const registered = Object.keys(
      JSON.parse(readFileSync(join(__dirname, '../../generators.json'), 'utf-8')).generators as Record<string, unknown>,
    );
    const expected = registered.filter((name) => !NO_STANDALONE_REFUSAL.includes(name)).sort();
    expect(REFUSALS.map(([name]) => name).sort()).toEqual(expected);
    for (const name of NO_STANDALONE_REFUSAL) expect(registered).toContain(name);
  });
});
