import { belowLowerBound } from './lower-bound.ts';

describe('belowLowerBound', () => {
  it('compares an installed version or a declared range with the lowest version of a range', () => {
    expect(belowLowerBound('0.7.0', '^0.10.0')).toBe(true);
    expect(belowLowerBound('^0.7.0', '^0.10.0')).toBe(true);
    expect(belowLowerBound('0.9.9', '^0.10.0')).toBe(true);
    expect(belowLowerBound('0.10.0', '^0.10.0')).toBe(false);
    expect(belowLowerBound('~0.11.0', '^0.10.0')).toBe(false);
  });

  it('a spec with no version in it (latest, *, workspace:*) cannot be compared and is not below', () => {
    for (const spec of ['latest', '*', 'workspace:*']) expect(belowLowerBound(spec, '^0.10.0')).toBe(false);
  });
});
