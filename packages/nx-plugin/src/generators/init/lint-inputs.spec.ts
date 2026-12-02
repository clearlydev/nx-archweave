import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import type { Tree } from '@nx/devkit';
import { initGenerator, runInit, type InitDeps } from './generator.ts';
import { renderInitReport } from './render.ts';
import { leftForYou } from './left-for-you.ts';

const CLEAN: InitDeps = { workingTreeChanges: () => [] };
const TOOLKIT = '{workspaceRoot}/toolkit.config.json';

/** A workspace whose lint targets @nx/eslint/plugin infers, with one frontend app. */
function inferredTree(targetName = 'lint'): Tree {
  const tree = createTreeWithEmptyWorkspace();
  const nxJson = JSON.parse(tree.read('nx.json', 'utf-8') as string);
  nxJson.plugins = [{ plugin: '@nx/eslint/plugin', options: { targetName } }];
  tree.write('nx.json', JSON.stringify(nxJson, null, 2));
  tree.write('apps/web/package.json', JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application' } }, null, 2));
  return tree;
}

const nxJson = (tree: Tree) => JSON.parse(tree.read('nx.json', 'utf-8') as string);

describe('runInit — lint inputs in nx.json on a workspace init sets up for the first time', () => {
  it('adds toolkit.config.json after "..." and keeps the other targetDefaults', () => {
    const tree = inferredTree();
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'added', target: 'lint' });
    expect(nxJson(tree).targetDefaults).toEqual({ build: { cache: true }, lint: { cache: true, inputs: ['...', TOOLKIT] } });
    expect(report.written?.modified).toContain('nx.json');
  });

  it("follows @nx/eslint/plugin's targetName", () => {
    const tree = inferredTree('eslint');
    runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(nxJson(tree).targetDefaults.eslint).toEqual({ inputs: ['...', TOOLKIT] });
  });

  it('keeps comments in nx.json', () => {
    const tree = inferredTree();
    tree.write('nx.json', tree.read('nx.json', 'utf-8')!.replace('{', '{\n  // the team\'s settings'));
    runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(tree.read('nx.json', 'utf-8')).toContain("// the team's settings");
  });

  it('a dry run reports it and writes nothing', () => {
    const tree = inferredTree();
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', dryRun: true }, CLEAN);
    expect(report.lintInputs?.action).toBe('added');
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    expect(renderInitReport(report)).toContain('would add');
  });

  it('a rerun finds it there and changes nothing', () => {
    const tree = inferredTree();
    runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    const after = tree.read('nx.json', 'utf-8');
    const rerun = runInit(tree, {}, CLEAN);
    expect(rerun.lintInputs?.action).toBe('present');
    expect(tree.read('nx.json', 'utf-8')).toBe(after);
  });
});

describe('runInit — lint inputs: only the snippet, with the reason', () => {
  it('on a workspace init set up before (toolkit.config.json already there)', () => {
    const tree = inferredTree();
    tree.write('toolkit.config.json', JSON.stringify({ preset: 'solo', frontend: 'react-vite' }));
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, {}, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'not-first-run' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    const output = renderInitReport(report);
    expect(output).toContain('"targetDefaults": { "lint": { "inputs": ["...", "{workspaceRoot}/toolkit.config.json"] } }');
    expect(output).toMatch(/Keep "\.\.\."/);
  });

  it('when @nx/eslint/plugin is not registered', () => {
    const tree = createTreeWithEmptyWorkspace();
    tree.write('apps/web/package.json', JSON.stringify({ name: 'web', nx: { projectType: 'application' } }));
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'no-plugin' });
    expect(nxJson(tree).targetDefaults.lint.inputs).toBeUndefined();
    // targetDefaults would leave lint targets without the plugin with toolkit.config.json alone
    expect(renderInitReport(report)).not.toContain('"targetDefaults": {');
  });

  it.each([
    ['project.json', 'apps/api/project.json', JSON.stringify({ name: 'api', targets: { lint: { executor: '@nx/eslint:lint' } } })],
    ['package.json nx.targets', 'libs/shared/package.json', JSON.stringify({ name: 'shared', nx: { targets: { lint: { executor: '@nx/eslint:lint' } } } })],
    ['a package.json lint script', 'libs/shared/package.json', JSON.stringify({ name: 'shared', scripts: { lint: 'eslint .' }, nx: {} })],
  ])('when any project writes its own lint target, even a backend or a lib (%s)', (_where, file, content) => {
    const tree = inferredTree();
    tree.write(file, content);
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'own-targets' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    const output = renderInitReport(report);
    expect(output).not.toContain('"targetDefaults": {');
    expect(output).toContain('apps/web/package.json');
    expect(output).toContain('"default", "^default"');
    expect(output).toContain('--skip-nx-cache');
  });

  it('when targetDefaults.lint already has inputs', () => {
    const tree = inferredTree();
    const config = nxJson(tree);
    config.targetDefaults.lint = { inputs: ['default', '^default'] };
    tree.write('nx.json', JSON.stringify(config, null, 2));
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'existing-inputs' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('the snippet is a note, not something left for you: --strict still passes', async () => {
    const tree = inferredTree();
    tree.write('apps/api/project.json', JSON.stringify({ name: 'api', targets: { lint: { executor: '@nx/eslint:lint' } } }));
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const callback = await initGenerator(tree, { preset: 'solo', frontend: 'react-vite', strict: true }, CLEAN);
    log.mockRestore();
    expect(() => (callback as () => void)()).not.toThrow();
  });
});

/** targetDefaults.lint as a list of filtered entries, which Nx accepts next to the object form. */
function listTree(entries: unknown[] = [{ projects: ['web'], cache: true }]): Tree {
  const tree = inferredTree();
  const config = nxJson(tree);
  config.targetDefaults.lint = entries;
  tree.write('nx.json', JSON.stringify(config, null, 2));
  return tree;
}

describe('runInit — lint inputs when targetDefaults.lint is a list of entries', () => {
  it('leaves nx.json as it is and reports what to add, instead of throwing', () => {
    const tree = listTree();
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', target: 'lint', reason: 'list-defaults' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('a dry run reports the same outcome as the real run', () => {
    const dry = runInit(listTree(), { preset: 'solo', frontend: 'react-vite', dryRun: true }, CLEAN);
    expect(dry.lintInputs?.action).toBe('snippet');
    const real = runInit(listTree(), { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(dry.lintInputs).toEqual(real.lintInputs);
  });

  it("keeps the run's other changes: nx g writes the tree only when the generator returns", async () => {
    const tree = listTree();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await expect(initGenerator(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN)).resolves.not.toThrow();
    } finally {
      log.mockRestore();
    }
    expect(tree.listChanges().map((change) => change.path)).toContain('toolkit.config.json');
  });

  it('says which entries to add the input to, and when "..." keeps nothing', () => {
    const output = renderInitReport(runInit(listTree(), { preset: 'solo', frontend: 'react-vite' }, CLEAN));
    expect(output).toContain('targetDefaults.lint in nx.json is a list of entries');
    expect(output).toContain(TOOLKIT);
    expect(output).toMatch(/Keep "\.\.\."/);
    expect(output).not.toContain('"targetDefaults": { "lint": {');
  });

  it('finds the input when every entry already lists it', () => {
    const tree = listTree([
      { projects: ['web'], inputs: ['...', TOOLKIT] },
      { projects: 'tag:scope:shared', inputs: ['default', TOOLKIT] },
    ]);
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'present', target: 'lint' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('a project writing its own lint target still gets the per-project snippet', () => {
    const tree = listTree();
    tree.write('apps/api/project.json', JSON.stringify({ name: 'api', targets: { lint: { executor: '@nx/eslint:lint' } } }));
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'own-targets' });
    expect(renderInitReport(report)).toContain('"default", "^default"');
  });

  it('leaves a value that is neither an object nor a list alone, and says so', () => {
    const tree = inferredTree();
    const config = nxJson(tree);
    config.targetDefaults.lint = 'eslint';
    tree.write('nx.json', JSON.stringify(config, null, 2));
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'unreadable-defaults' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    expect(renderInitReport(report)).toContain('Replace targetDefaults["lint"] in nx.json with an object');
  });

  it('on a rerun, the snippet describes the list too', () => {
    const tree = listTree();
    tree.write('toolkit.config.json', JSON.stringify({ preset: 'solo', frontend: 'react-vite' }));
    const report = runInit(tree, {}, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'not-first-run' });
    expect(renderInitReport(report)).toContain('targetDefaults.lint in nx.json is a list of entries');
  });
});

describe('runInit — lint inputs only follow the FSD section', () => {
  it('nothing when FSD is off', () => {
    const tree = inferredTree();
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite', fsd: false }, CLEAN);
    expect(report.lintInputs).toBeUndefined();
    expect(nxJson(tree).targetDefaults.lint.inputs).toBeUndefined();
  });

  it('nothing when the FSD section aborted', () => {
    const tree = inferredTree();
    tree.write('apps/admin/package.json', JSON.stringify({ name: 'admin', nx: { projectType: 'application' } }));
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toBeUndefined();
    expect(nxJson(tree).targetDefaults.lint.inputs).toBeUndefined();
  });

  it('nothing in a backend-only workspace', () => {
    const tree = inferredTree();
    tree.delete('apps/web/package.json');
    tree.write('apps/api/package.json', JSON.stringify({ name: 'api', nx: { projectType: 'application' } }));
    const report = runInit(tree, { preset: 'solo', frontend: 'none', backend: 'express' }, CLEAN);
    expect(report.lintInputs).toBeUndefined();
  });

  it('never lists it among what init left for you', () => {
    const tree = inferredTree();
    tree.write('toolkit.config.json', JSON.stringify({ preset: 'solo', frontend: 'react-vite' }));
    const report = runInit(tree, {}, CLEAN);
    expect(leftForYou(report)).toEqual({ kept: [], manual: [] });
  });
});

describe('runInit — lint inputs follow the targetDefaults key Nx applies to the inferred lint target', () => {
  /** The empty workspace's targetDefaults has lint: { cache: true }, which comes before any glob key. */
  function withDefaults(targetDefaults: Record<string, unknown>, plugins?: unknown[], keepLint = true): Tree {
    const tree = inferredTree();
    const config = nxJson(tree);
    const { lint, ...rest } = config.targetDefaults;
    config.targetDefaults = { ...rest, ...(keepLint ? { lint } : {}), ...targetDefaults };
    if (plugins !== undefined) config.plugins = plugins;
    tree.write('nx.json', JSON.stringify(config, null, 2));
    return tree;
  }

  it('a @nx/eslint:lint key does not reach an inferred target (it runs with nx:run-commands): init adds the input', () => {
    const tree = withDefaults({ '@nx/eslint:lint': { inputs: ['...', TOOLKIT] } });
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'added' });
    expect(nxJson(tree).targetDefaults.lint.inputs).toEqual(['...', TOOLKIT]);
  });

  it('a nx:run-commands key comes before targetDefaults.lint: only the snippet, for that key', () => {
    const tree = withDefaults({ 'nx:run-commands': { cache: true } });
    const before = tree.read('nx.json', 'utf-8');
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'run-commands-defaults', key: 'nx:run-commands' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
    expect(renderInitReport(report)).toContain('targetDefaults["nx:run-commands"]');
  });

  it('the report says the other key comes first once: the reason line no longer repeats the snippet', () => {
    const runCommands = renderInitReport(runInit(withDefaults({ 'nx:run-commands': { parallelism: true } }), { preset: 'solo', frontend: 'react-vite' }, CLEAN));
    expect(runCommands).toContain('Not written — targetDefaults["nx:run-commands"] decides the lint targets\' inputs (below).');
    expect(runCommands.match(/comes before targetDefaults\.lint/g)).toHaveLength(1);
    const glob = renderInitReport(runInit(withDefaults({ 'l*': { inputs: ['default'] } }, undefined, false), { preset: 'solo', frontend: 'react-vite' }, CLEAN));
    expect(glob).toContain('Not written — a glob key in targetDefaults decides the lint targets\' inputs (below).');
    expect(glob.match(/comes before targetDefaults\.lint/g)).toHaveLength(1);
  });

  it('a nx:run-commands key whose entries pick no lint target still keeps init from writing', () => {
    const tree = withDefaults({ 'nx:run-commands': [{ filter: { projects: ['api'] }, cache: true }] });
    const before = tree.read('nx.json', 'utf-8');
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ reason: 'run-commands-defaults' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('a nx:run-commands key that lists the input is found', () => {
    const tree = withDefaults({ 'nx:run-commands': { inputs: ['...', TOOLKIT] } });
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'present' });
  });

  it('a glob key Nx applies to lint: only the snippet, for that key; one that lists the input is found', () => {
    const tree = withDefaults({ 'l*': { inputs: ['default'] } }, undefined, false);
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'other-key', key: 'l*' });
    expect(renderInitReport(report)).toContain('targetDefaults["l*"]');
    const listed = withDefaults({ 'l*': { inputs: ['...', TOOLKIT] } }, undefined, false);
    expect(runInit(withDefaults({ 'l*': { inputs: ['...', TOOLKIT] } }), { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'added' });
    expect(runInit(listed, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'present' });
  });

  it('a list entry whose filter picks the FSD project and lists the input is found', () => {
    const tree = withDefaults({ lint: [{ filter: { projects: ['web'] }, inputs: ['...', TOOLKIT] }, { filter: { projects: ['api'] }, inputs: ['default'] }] });
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'present' });
  });

  it('@nx/eslint/plugin registered more than once: only the snippet', () => {
    const plugin = { plugin: '@nx/eslint/plugin', options: { targetName: 'lint' } };
    const tree = withDefaults({}, [{ ...plugin, include: ['apps/**'] }, { ...plugin, include: ['libs/**'] }]);
    const before = tree.read('nx.json', 'utf-8');
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'snippet', reason: 'several-plugins' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });

  it('the "..." snippet says it needs Nx 23 or later', () => {
    const tree = inferredTree();
    tree.write('toolkit.config.json', JSON.stringify({ preset: 'solo', frontend: 'react-vite' }));
    expect(renderInitReport(runInit(tree, {}, CLEAN))).toContain('Add to nx.json (Nx 23+):');
  });
});

describe('runInit — lint inputs: what a project writes itself, and a list that picks no project', () => {
  it("the FSD project's own lint target lists the input: found, no snippet", () => {
    const tree = inferredTree();
    tree.write(
      'apps/web/package.json',
      JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application', targets: { lint: { executor: '@nx/eslint:lint', inputs: ['default', TOOLKIT] } } } }, null, 2),
    );
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'present' });
  });

  it("the FSD project's own lint target without the input: still the per-project snippet", () => {
    const tree = inferredTree();
    tree.write(
      'apps/web/package.json',
      JSON.stringify({ name: 'web', private: true, nx: { projectType: 'application', targets: { lint: { executor: '@nx/eslint:lint', inputs: ['default'] } } } }, null, 2),
    );
    const report = runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN);
    expect(report.lintInputs).toMatchObject({ action: 'snippet', reason: 'own-targets' });
    expect(renderInitReport(report)).toContain('to the inputs of the lint target in apps/web/package.json');
  });

  it('targetDefaults.lint as a list whose entries pick no FSD project: nothing written (an object would replace the list)', () => {
    const tree = listTree([{ filter: { projects: ['api'] }, inputs: ['default'] }]);
    const before = tree.read('nx.json', 'utf-8');
    expect(runInit(tree, { preset: 'solo', frontend: 'react-vite' }, CLEAN).lintInputs).toMatchObject({ action: 'snippet', reason: 'list-defaults' });
    expect(tree.read('nx.json', 'utf-8')).toBe(before);
  });
});
