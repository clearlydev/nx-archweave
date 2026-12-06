import { openApiCiLines } from './ci-lines.ts';

describe('add-openapi CI lines', () => {
  it('CI lines run generate-api without cache and git diff --exit-code', () => {
    expect(openApiCiLines('@acme/shared-types')).toEqual(['nx run @acme/shared-types:generate-api --skip-nx-cache', 'git diff --exit-code']);
  });
});
