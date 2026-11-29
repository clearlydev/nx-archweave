import { readTargetDefaults } from './lint-target-defaults.ts';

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
