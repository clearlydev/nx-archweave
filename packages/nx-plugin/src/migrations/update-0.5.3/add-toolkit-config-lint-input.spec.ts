import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import addToolkitConfigLintInput from './add-toolkit-config-lint-input.ts';

const TOOLKIT = '{workspaceRoot}/toolkit.config.json';
const FSD_CONFIG = "import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';\nexport default [...fsdBoundaries({ severity: 'warn', cwd: import.meta.dirname })];\n";

/** A workspace init set up before 0.5.0 (or one where it printed the snippet): the FSD rule wired
 * in apps/web, lint targets inferred by @nx/eslint/plugin, toolkit.config.json not among their inputs. */
/** The parts of nx.json these tests change. */
interface NxJson {
  plugins?: unknown[];
  targetDefaults: Record<string, unknown>;
}

function workspace(nxJson: (config: NxJson) => void = () => undefined): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const config = JSON.parse(tree.read('nx.json', 'utf-8') as string) as NxJson;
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

  describe('next steps: nx migrate prints each as its own bullet, so no sentence is split across two', () => {
    it('says that the other key comes first once, in the snippet, not again in the reason', async () => {
      for (const defaults of [{ 'nx:run-commands': { cache: true } }, { 'l*': { inputs: ['default'] } }]) {
        const tree = workspace((config) => {
          if ('l*' in defaults) delete config.targetDefaults['lint'];
          Object.assign(config.targetDefaults, defaults);
        });
        const steps = (await addToolkitConfigLintInput(tree)).join('\n');
        expect(steps.match(/comes before targetDefaults\.lint/g)).toHaveLength(1);
      }
    });

    it('with an nx:run-commands key: the reason, then the snippet lines, then the check command', async () => {
      const tree = workspace((config) => (config.targetDefaults['nx:run-commands'] = { cache: true }));
      expect(await addToolkitConfigLintInput(tree)).toEqual([
        'toolkit.config.json is not among lint\'s inputs, so Nx can replay a cached lint result after a change to the fsd policy. Not written — targetDefaults["nx:run-commands"] decides the lint targets\' inputs (below).',
        'targetDefaults["nx:run-commands"] in nx.json is the entry Nx applies to the lint target (it comes before targetDefaults.lint, and Nx applies one entry only). Add the input there:',
        '  "inputs": ["...", "{workspaceRoot}/toolkit.config.json"] (Nx 23+)',
        expect.stringMatching(/^Or, after changing the fsd policy, check with: .*lint web --skip-nx-cache$/),
      ]);
    });

    const defaults = (targetDefaults: Record<string, unknown>, drop: string[] = []) => (tree: Tree) => {
      const config = JSON.parse(tree.read('nx.json', 'utf-8') as string);
      for (const key of drop) delete config.targetDefaults[key];
      config.targetDefaults = { ...config.targetDefaults, ...targetDefaults };
      tree.write('nx.json', JSON.stringify(config, null, 2));
    };
    const plugins = (entries: unknown[]) => (tree: Tree) => {
      const config = JSON.parse(tree.read('nx.json', 'utf-8') as string);
      config.plugins = entries;
      tree.write('nx.json', JSON.stringify(config, null, 2));
    };
    const plugin = { plugin: '@nx/eslint/plugin', options: { targetName: 'lint' } };

    // Every reason the migration leaves nx.json alone for (it never sees 'not-first-run').
    // [reason, case, arrange, what the reason line says]
    it.each<[string, string, (tree: Tree) => void, string]>([
      ['no-plugin', '@nx/eslint/plugin not registered', plugins([]), '@nx/eslint/plugin is not registered'],
      ['several-plugins', '@nx/eslint/plugin registered twice', plugins([{ ...plugin, include: ['apps/**'] }, { ...plugin, include: ['libs/**'] }]), 'registered more than once'],
      ['own-targets', 'a project writing its own lint target', (tree) => tree.write('apps/api/project.json', JSON.stringify({ name: 'api', targets: { lint: { executor: '@nx/eslint:lint' } } })), 'write their own lint target'],
      ['run-commands-defaults', 'an nx:run-commands key with inputs', defaults({ 'nx:run-commands': { inputs: ['default'] } }), 'targetDefaults["nx:run-commands"] decides the lint targets\' inputs (below)'],
      ['other-key', 'a glob key that wins', defaults({ 'l*': { inputs: ['default'] } }, ['lint']), 'a glob key in targetDefaults decides the lint targets\' inputs (below)'],
      ['other-key', 'a glob key this reading cannot match', defaults({ '+(lint|test)': { inputs: ['default'] } }, ['lint']), 'a glob key in targetDefaults decides the lint targets\' inputs (below)'],
      ['list-defaults', 'a list of entries for lint', defaults({ lint: [{ filter: { projects: ['web'] }, cache: true }] }), 'is a list of entries'],
      ['list-defaults', 'a list whose filter this reading cannot match', defaults({ lint: [{ filter: { projects: ['@(web|api)'] }, cache: true }] }), 'is a list of entries'],
      ['unreadable-defaults', 'a lint value that is neither an object nor a list', defaults({ lint: 'eslint' }), 'neither an object nor a list'],
      ['existing-inputs', 'lint inputs without the file', defaults({ lint: { inputs: ['default'] } }), 'already gives lint inputs of its own'],
    ])('%s (%s): every sentence ends within its step, and the check command comes last, once', async (_reason, _case, arrange, says) => {
      const tree = workspace();
      arrange(tree);
      const before = tree.read('nx.json', 'utf-8');
      const steps = await addToolkitConfigLintInput(tree);
      expect(tree.read('nx.json', 'utf-8')).toBe(before);
      expect(steps.length).toBeGreaterThan(1);
      expect(steps[0]).toContain('Not written');
      expect(steps[0]).toContain(says);
      const sentences = steps.filter((line) => !line.startsWith(' ') && !line.startsWith('Or, after'));
      for (const step of sentences) expect(step).toMatch(/[.:]$/);
      expect(steps.filter((line) => line.startsWith('Or, after'))).toHaveLength(1);
      expect(steps.at(-1)).toMatch(/^Or, after changing the fsd policy, check with: .*--skip-nx-cache$/);
    });
  });
});
