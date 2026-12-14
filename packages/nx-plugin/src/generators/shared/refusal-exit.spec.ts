import { refusalFailure } from './refusal-exit.ts';

describe('refusalFailure', () => {
  it('a refused run: one line that points back to the report, with no stack for Nx to print', () => {
    const error = refusalFailure('page', 'refused');
    expect(error?.message).toBe('page refused — nothing was written; see the report above.');
    expect(error?.stack).toBe('');
  });

  it('an aborted run says aborted', () => {
    expect(refusalFailure('add-fsd-lite', 'aborted')?.message).toBe('add-fsd-lite aborted — nothing was written; see the report above.');
  });

  it('a run that went ahead has nothing to throw', () => {
    expect(refusalFailure('page', null)).toBeNull();
  });
});
