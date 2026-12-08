import { toolTargetRefusalLines } from './tool-target-report.ts';

describe('toolTargetRefusalLines', () => {
  it.each([
    ['expo', '  @a/mobile is an Expo app; add-openapi supports React (Vite) and Next.js apps.'],
    ['generic', '  @a/mobile is a generic app; add-openapi supports React (Vite) and Next.js apps.'],
  ] as const)('names a %s app with the right article', (framework, line) => {
    expect(toolTargetRefusalLines({ reason: 'unsupported-framework', project: '@a/mobile', framework }, 'add-openapi')).toEqual([line]);
  });
});
