import { readTargetDefaults, resolveTargetDefaults, type TargetDefaultsContext } from './lint-target-defaults.ts';

describe('readTargetDefaults', () => {
  it('an object, with or without inputs', () => {
    expect(readTargetDefaults({ lint: { cache: true, inputs: ['...'] } }, 'lint')).toEqual({ shape: 'object', inputs: ['...'] });
    expect(readTargetDefaults({ lint: { cache: true } }, 'lint')).toEqual({ shape: 'object', inputs: undefined });
  });

  it('a list of entries, each with its own inputs or none', () => {
    expect(readTargetDefaults({ lint: [{ projects: ['web'], inputs: ['default'] }, { cache: true }, 'stray'] }, 'lint')).toEqual({
      shape: 'list',
      entries: [{ inputs: ['default'] }, { inputs: undefined }, { inputs: undefined }],
    });
  });

  it('nothing for the key, or no targetDefaults at all', () => {
    expect(readTargetDefaults({ build: { cache: true } }, 'lint')).toEqual({ shape: 'absent' });
    expect(readTargetDefaults(undefined, 'lint')).toEqual({ shape: 'absent' });
    expect(readTargetDefaults([], 'lint')).toEqual({ shape: 'absent' });
  });

  it('anything else', () => {
    expect(readTargetDefaults({ lint: 'eslint' }, 'lint')).toEqual({ shape: 'other' });
    expect(readTargetDefaults({ lint: null }, 'lint')).toEqual({ shape: 'other' });
  });
});

describe('resolveTargetDefaults — the one targetDefaults key Nx applies to a target', () => {
  const MARK = (name: string) => `{workspaceRoot}/MARK-${name}`;
  const web = { name: 'web', root: 'apps/web', tags: ['scope:web'] };
  /** A lint target @nx/eslint/plugin infers: Nx runs it with nx:run-commands. */
  const inferred: TargetDefaultsContext = { executor: 'nx:run-commands', plugin: '@nx/eslint/plugin', project: web };
  /** A lint target a project.json writes with the ESLint executor. */
  const own: TargetDefaultsContext = { executor: '@nx/eslint:lint', plugin: undefined, project: { name: 'api', root: 'apps/api', tags: [] } };
  const keyOf = (targetDefaults: unknown, ctx = inferred) => {
    const resolved = resolveTargetDefaults(targetDefaults, 'lint', ctx);
    return resolved.kind === 'found' ? resolved.key : resolved.kind;
  };

  it('nothing when no key applies', () => {
    expect(resolveTargetDefaults({}, 'lint', inferred)).toEqual({ kind: 'none' });
    expect(resolveTargetDefaults(undefined, 'lint', inferred)).toEqual({ kind: 'none' });
    expect(keyOf({ build: { inputs: [MARK('build')] } })).toBe('none');
  });

  it('the exact target name, with its inputs', () => {
    expect(resolveTargetDefaults({ lint: { inputs: ['...', MARK('lint')] } }, 'lint', inferred)).toEqual({
      kind: 'found',
      key: 'lint',
      inputs: ['...', MARK('lint')],
    });
  });

  it('the executor key comes first: nx:run-commands for an inferred target, ahead of the target name', () => {
    expect(keyOf({ lint: { inputs: [MARK('lint')] }, 'nx:run-commands': { inputs: [MARK('rc')] } })).toBe('nx:run-commands');
    expect(keyOf({ lint: { inputs: [MARK('lint')] }, 'nx:run-commands': { inputs: [MARK('rc')] } }, own)).toBe('lint');
  });

  it('the @nx/eslint:lint key never reaches an inferred target, only one written with that executor', () => {
    expect(keyOf({ '@nx/eslint:lint': { inputs: [MARK('eslint')] } })).toBe('none');
    expect(keyOf({ '@nx/eslint:lint': { inputs: [MARK('eslint')] }, lint: { inputs: [MARK('lint')] } })).toBe('lint');
    expect(keyOf({ '@nx/eslint:lint': { inputs: [MARK('eslint')] }, lint: { inputs: [MARK('lint')] } }, own)).toBe('@nx/eslint:lint');
  });

  it('glob keys come last, the longest first whatever their order in nx.json', () => {
    expect(keyOf({ 'l*': { inputs: [] }, 'li*': { inputs: [] } })).toBe('li*');
    expect(keyOf({ 'li*': { inputs: [] }, 'l*': { inputs: [] } })).toBe('li*');
    expect(keyOf({ 'l*': { inputs: [] }, lint: { inputs: [] } })).toBe('lint');
    expect(keyOf({ 'l*': { inputs: [] }, 'nx:run-commands': { inputs: [] } })).toBe('nx:run-commands');
    expect(keyOf({ 'l*': { inputs: [] }, 'nx:run-commands': { inputs: [] } }, own)).toBe('l*');
    expect(keyOf({ 'b*': { inputs: [] }, '{lint,test}': { inputs: [] } })).toBe('{lint,test}');
  });

  it('one key only: the first that applies wins even without inputs, and the keys after it add nothing', () => {
    expect(resolveTargetDefaults({ lint: { cache: true }, 'l*': { inputs: [MARK('glob')] } }, 'lint', inferred)).toEqual({
      kind: 'found',
      key: 'lint',
      inputs: undefined,
    });
  });

  describe('a list of entries', () => {
    const list = (filter: unknown, name = 'entry') => ({ lint: [{ filter, inputs: ['...', MARK(name)] }], 'l*': { inputs: [MARK('glob')] } });

    it('an entry whose filter picks the project applies', () => {
      expect(resolveTargetDefaults(list({ projects: ['web'] }), 'lint', inferred)).toEqual({ kind: 'found', key: 'lint', inputs: ['...', MARK('entry')] });
      expect(keyOf(list({ projects: ['tag:scope:web'] }))).toBe('lint');
      expect(keyOf(list({ projects: ['apps/*'] }))).toBe('lint');
      expect(keyOf(list({ projects: ['w*'] }))).toBe('lint');
      expect(keyOf(list({ plugin: '@nx/eslint/plugin' }))).toBe('lint');
      expect(keyOf(list({ executor: 'nx:run-commands' }))).toBe('lint');
      expect(keyOf(list(undefined))).toBe('lint');
    });

    it('when no entry picks the project, the next key applies', () => {
      expect(keyOf(list({ projects: ['api'] }))).toBe('l*');
      expect(keyOf(list({ projects: ['!web'] }))).toBe('l*');
      expect(keyOf(list({ projects: ['tag:scope:api'] }))).toBe('l*');
      expect(keyOf(list({ plugin: '@nx/vite/plugin' }))).toBe('l*');
      expect(keyOf(list({ executor: '@nx/eslint:lint' }))).toBe('l*');
      expect(keyOf(list({ executor: '@nx/eslint:lint' }), own)).toBe('lint');
      expect(keyOf(list({ executor: 'nx:run-commands' }), own)).toBe('l*');
      expect(keyOf(list({ projects: ['web'], executor: '@nx/eslint:lint' }))).toBe('l*');
      expect(keyOf({ lint: [{ filter: { projects: ['api'] }, inputs: [] }] })).toBe('none');
    });

    it('a filter on the plugin is unknown for a target no plugin infers', () => {
      expect(keyOf(list({ plugin: '@nx/eslint/plugin' }), own)).toBe('unknown');
    });

    it('the entries that apply merge in order: later inputs replace earlier ones, "..." keeps them', () => {
      const entries = (second: unknown[]) => ({ lint: [{ inputs: [MARK('first')] }, { filter: { projects: ['web'] }, inputs: second }] });
      expect(resolveTargetDefaults(entries([MARK('second')]), 'lint', inferred)).toMatchObject({ inputs: [MARK('second')] });
      expect(resolveTargetDefaults(entries(['...', MARK('second')]), 'lint', inferred)).toMatchObject({ inputs: [MARK('first'), MARK('second')] });
      expect(resolveTargetDefaults({ lint: [{ inputs: [MARK('first')] }, { cache: true }] }, 'lint', inferred)).toMatchObject({ inputs: [MARK('first')] });
      // A "..." in the first entry stays: Nx spreads it into the inferred inputs afterwards.
      const chained = { lint: [{ inputs: ['...', MARK('first')] }, { filter: { projects: ['web'] }, inputs: ['...', MARK('second')] }] };
      expect(resolveTargetDefaults(chained, 'lint', inferred)).toMatchObject({ inputs: ['...', MARK('first'), MARK('second')] });
    });
  });

  it('a value that is neither an object nor a list is unknown, not skipped', () => {
    expect(resolveTargetDefaults({ lint: 'eslint' }, 'lint', inferred)).toEqual({ kind: 'unknown', key: 'lint' });
  });
});
