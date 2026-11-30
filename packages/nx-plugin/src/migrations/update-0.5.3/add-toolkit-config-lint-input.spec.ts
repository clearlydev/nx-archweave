import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import addToolkitConfigLintInput from './add-toolkit-config-lint-input.ts';

const TOOLKIT = '{workspaceRoot}/toolkit.config.json';
const FSD_CONFIG = "import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\nexport default [...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname })];\n";

/** A workspace init set up before 0.5.0 (or one where it printed the snippet): the FSD rule wired
 * in apps/web, lint targets inferred by @nx/eslint/plugin, toolkit.config.json not among their inputs. */
function workspace(nxJson: (config: Record<string, any>) => void = () => undefined): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const config = JSON.parse(tree.read('nx.json', 'utf-8') as string);
  config.plugins = [{ plugin: '@nx/eslint/plugin', options: { targetName: 'lint' } }];
  nxJson(config);
  tree.write('nx.json', JSON.stringify(config, null, 2));
  tree.write('toolkit.config.json', JSON.stringify({ preset: 'solo', frontend: 'react-vite' }, null, 2));
  tree.write('apps/web/package.json', JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application' } }, null, 2));
  tree.write('apps/web/eslint.config.mjs', FSD_CONFIG);
  return tree;
}
const lintDefaults = (tree: Tree) => JSON.parse(tree.read('nx.json', 'utf-8') as string).targetDefaults;

describe('0.5.3 migration — toolkit.config.json among the inputs of the lint targets @nx/eslint/plugin infers', () => {
  it('adds it after "..." and keeps the rest of nx.json', async () => {
    const tree = workspace();
    expect(await addToolkitConfigLintInput(tree)).toEqual([]);
    expect(lintDefaults(tree)).toEqual({ build: { cache: true }, lint: { cache: true, inputs: ['...', TOOLKIT] } });
  });

  it("follows @nx/eslint/plugin's targetName", async () => {
    const tree = workspace((config) => (config.plugins = [{ plugin: '@nx/eslint/plugin', options: { targetName: 'eslint' } }]));
    await addToolkitConfigLintInput(tree);
    expect(lintDefaults(tree).eslint).toEqual({ inputs: ['...', TOOLKIT] });
  });

  it('leaves a workspace that already has it untouched, run after run', async () => {
    const tree = workspace();
    await addToolkitConfigLintInput(tree);
    const after = tree.read('nx.json', 'utf-8');
    expect(await addToolkitConfigLintInput(tree)).toEqual([]);
    expect(tree.read('nx.json', 'utf-8')).toBe(after);
  });

  it('a nx:run-commands key comes first for the inferred targets: nothing written, the next step names that key', async () => {
    const tree = workspace((config) => (config.targetDefaults['nx:run-commands'] = { cache: true }));
    const before = tree.read('nx.json', 'utf-8');
    const steps = await addToolkitConfigLintInput(tree);
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    expect(steps.join('\n')).toContain('targetDefaults["nx:run-commands"]');
  });

  it('a project writing its own lint target: nothing written, the per-project snippet as the next step', async () => {
    const tree = workspace();
    tree.write('apps/api/project.json', JSON.stringify({ name: 'api', targets: { lint: { executor: '@nx/eslint:lint' } } }));
    const before = tree.read('nx.json', 'utf-8');
    const steps = await addToolkitConfigLintInput(tree);
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    expect(steps.join('\n')).toContain('apps/web/package.json');
    expect(steps.join('\n')).toContain('--skip-nx-cache');
  });

  it('a list of entries for lint: nothing written, the list snippet as the next step', async () => {
    const tree = workspace((config) => (config.targetDefaults.lint = [{ filter: { projects: ['web'] }, cache: true }]));
    const before = tree.read('nx.json', 'utf-8');
    expect((await addToolkitConfigLintInput(tree)).join('\n')).toContain('is a list of entries');
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('nothing to do without toolkit.config.json or without a project wiring the FSD rule', async () => {
    const noToolkit = workspace();
    noToolkit.delete('toolkit.config.json');
    const noFsd = workspace();
    noFsd.write('apps/web/eslint.config.mjs', 'export default [];\n');
    for (const tree of [noToolkit, noFsd]) {
      const before = tree.read('nx.json', 'utf-8');
      expect(await addToolkitConfigLintInput(tree)).toEqual([]);
      expect(tree.read('nx.json', 'utf-8')).toBe(before);
    }
  });
});
