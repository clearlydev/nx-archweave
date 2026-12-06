import { globToRegExp, resolveFsdPolicy } from './fsd-policy.ts';

describe('globToRegExp', () => {
  it('matches the usual test-file globs', () => {
    expect(globToRegExp('**/*.{spec,test}.*').test('features/a/model/a.spec.ts')).toBe(true);
    expect(globToRegExp('**/__tests__/**').test('features/a/__tests__/a.ts')).toBe(true);
    expect(globToRegExp('**/*.{spec,test}.*').test('features/a/model/a.ts')).toBe(false);
  });

  it('an unclosed brace is a literal, never a hang', () => {
    const regex = globToRegExp('*.{spec,test.ts');
    expect(regex.test('a.{spec,test.ts')).toBe(true);
    expect(regex.test('a.spec.ts')).toBe(false);
  });

  it('a star inside braces is a wildcard too', () => {
    expect(globToRegExp('{a*,b}.ts').test('abc.ts')).toBe(true);
    expect(globToRegExp('{a*,b}.ts').test('b.ts')).toBe(true);
    expect(globToRegExp('{a*,b}.ts').test('c.ts')).toBe(false);
  });
});

describe('resolveFsdPolicy — platformSuffixes and routerDirs', () => {
  it("reads both from the recorded fsd object, on top of either preset's empty lists", () => {
    for (const preset of ['basic', 'practical']) {
      const policy = resolveFsdPolicy({ preset, platformSuffixes: ['ios', 'android', 'native', 'web'], routerDirs: ['pages'] });
      expect(policy.platformSuffixes).toEqual(['ios', 'android', 'native', 'web']);
      expect(policy.routerDirs).toEqual(['pages']);
    }
    expect(resolveFsdPolicy(undefined)).toMatchObject({ platformSuffixes: [], routerDirs: [] });
  });

  it('a value that is not a list of strings falls back to the empty list', () => {
    expect(resolveFsdPolicy({ platformSuffixes: 'ios', routerDirs: [1] })).toMatchObject({ platformSuffixes: [], routerDirs: [] });
  });

  it("an option the eslint config passes wins over the recorded one", () => {
    const policy = resolveFsdPolicy({ platformSuffixes: ['ios'], routerDirs: ['pages'] }, { platformSuffixes: ['web'], routerDirs: ['app'] });
    expect(policy).toMatchObject({ platformSuffixes: ['web'], routerDirs: ['app'] });
  });
});
