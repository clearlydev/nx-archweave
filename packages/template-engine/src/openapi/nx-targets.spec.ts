import { chainAppToGenerateApi, fetchOpenApiTarget, generateApiTarget, openApiTarget, placeTarget } from './nx-targets.ts';

const APPS = [{ sourceRoot: 'apps/web/src' }];
const BASE = { configFile: 'orval.config.mjs', sharedTypesRoot: 'libs/shared-types', apps: APPS };

describe('add-openapi Nx targets', () => {
  it('nest input: the api openapi target writes the snapshot and depends on build', () => {
    expect(openApiTarget({ apiRoot: 'apps/api', distDir: 'apps/api/dist', snapshot: 'libs/shared-types/openapi/api.json' })).toEqual({
      command: 'node apps/api/dist/openapi.js libs/shared-types/openapi/api.json',
      options: { cwd: '{workspaceRoot}' },
      dependsOn: ['build'],
      inputs: ['default', '^default'],
      outputs: ['{workspaceRoot}/libs/shared-types/openapi/api.json'],
      cache: true,
    });
  });

  it("nest input: generate-api reads the document as dependentTasksOutputFiles and depends on the api's openapi", () => {
    expect(generateApiTarget({ ...BASE, input: { kind: 'nest', apiProject: '@acme/api' } })).toEqual({
      command: 'orval --config orval.config.mjs',
      options: { cwd: '{workspaceRoot}' },
      dependsOn: [{ projects: ['@acme/api'], target: 'openapi' }],
      inputs: [
        { dependentTasksOutputFiles: '**/api.json' },
        '{workspaceRoot}/orval.config.mjs',
        '{workspaceRoot}/apps/web/src/shared/api/fetcher.ts',
        { externalDependencies: ['orval'] },
      ],
      outputs: ['{workspaceRoot}/libs/shared-types/src/generated.ts', '{workspaceRoot}/apps/web/src/shared/api/generated'],
      cache: true,
    });
  });

  it('url and file input: generate-api reads the snapshot file and depends on nothing', () => {
    for (const kind of ['url', 'file'] as const) {
      const target = generateApiTarget({ ...BASE, input: { kind } });
      expect(target.dependsOn).toBeUndefined();
      expect(target.inputs?.[0]).toBe('{workspaceRoot}/libs/shared-types/openapi/api.json');
    }
  });

  it('url input: fetch-openapi runs the script on the snapshot path, is never cached, and holds no URL', () => {
    const target = fetchOpenApiTarget('libs/shared-types/openapi/api.json');
    expect(target).toEqual({ command: 'node tools/fetch-openapi.mjs libs/shared-types/openapi/api.json', options: { cwd: '{workspaceRoot}' }, cache: false });
    expect(JSON.stringify(target)).not.toMatch(/https?:|OPENAPI_URL/);
  });

  it('placeTarget adds a missing target, keeps the same one, and extends ours with a second app', () => {
    const one = generateApiTarget({ ...BASE, input: { kind: 'nest', apiProject: '@acme/api' } });
    expect(placeTarget(undefined, one)).toEqual({ status: 'added', target: one });
    expect(placeTarget(one, one)).toEqual({ status: 'present' });
    const two = generateApiTarget({ ...BASE, apps: [{ sourceRoot: 'apps/admin/src' }], input: { kind: 'nest', apiProject: '@acme/api' } });
    const result = placeTarget(one, two);
    expect(result.status).toBe('extended');
    expect(result.status === 'extended' && result.target.inputs).toEqual([...(one.inputs ?? []), '{workspaceRoot}/apps/admin/src/shared/api/fetcher.ts']);
    expect(result.status === 'extended' && result.target.outputs).toEqual([...(one.outputs ?? []), '{workspaceRoot}/apps/admin/src/shared/api/generated']);
  });

  it('an existing target with the same name is reported, not replaced', () => {
    const ours = generateApiTarget({ ...BASE, input: { kind: 'nest', apiProject: '@acme/api' } });
    const theirs = { command: 'openapi-typescript openapi.json -o src/generated.ts' };
    expect(placeTarget(theirs, ours)).toEqual({ status: 'conflict', existing: theirs });
    // our command with another input kind is someone else's setup too
    expect(placeTarget(generateApiTarget({ ...BASE, input: { kind: 'url' } }), ours).status).toBe('conflict');
    expect(placeTarget('not an object', ours).status).toBe('conflict');
  });

  it('an inferred-only React (Vite) app chains build and typecheck, keeping the inferred dependsOn', () => {
    const spread = { status: 'added', target: { dependsOn: ['...', '^generate-api'] } };
    for (const targets of [undefined, {}]) {
      expect(chainAppToGenerateApi('react-vite', targets)).toEqual([
        { name: 'build', placement: spread },
        { name: 'typecheck', placement: spread },
      ]);
    }
  });

  it('an inferred-only Next.js app chains build only and creates no typecheck target', () => {
    expect(chainAppToGenerateApi('next', {})).toEqual([
      { name: 'build', placement: { status: 'added', target: { dependsOn: ['...', '^generate-api'] } } },
    ]);
  });

  it("a target the project spells out gets ^generate-api after its own dependsOn, or after '...' when it has none", () => {
    expect(chainAppToGenerateApi('react-vite', {
      build: { dependsOn: ['^build', 'prebuild'], options: { x: 1 } },
      typecheck: { executor: '@nx/js:tsc' },
    })).toEqual([
      { name: 'build', placement: { status: 'extended', target: { dependsOn: ['^build', 'prebuild', '^generate-api'], options: { x: 1 } } } },
      { name: 'typecheck', placement: { status: 'extended', target: { executor: '@nx/js:tsc', dependsOn: ['...', '^generate-api'] } } },
    ]);
  });

  it('a typecheck target the user added to a Next.js app is chained too', () => {
    const command = 'tsc --noEmit -p apps/web/tsconfig.json';
    expect(chainAppToGenerateApi('next', { typecheck: { command } })).toEqual([
      { name: 'build', placement: { status: 'added', target: { dependsOn: ['...', '^generate-api'] } } },
      { name: 'typecheck', placement: { status: 'extended', target: { command, dependsOn: ['...', '^generate-api'] } } },
    ]);
    expect(chainAppToGenerateApi('next', { typecheck: { command, dependsOn: ['^typecheck'] } })[1]).toEqual({
      name: 'typecheck',
      placement: { status: 'extended', target: { command, dependsOn: ['^typecheck', '^generate-api'] } },
    });
  });

  it('a chained target is left as it is, and a dependsOn that is not a list is reported', () => {
    const [build, typecheck] = chainAppToGenerateApi('react-vite', {
      build: { dependsOn: ['...', '^generate-api'] },
      typecheck: { dependsOn: '^typecheck' },
    });
    expect(build).toEqual({ name: 'build', placement: { status: 'present' } });
    expect(typecheck).toEqual({ name: 'typecheck', placement: { status: 'conflict', existing: { dependsOn: '^typecheck' } } });
    expect(chainAppToGenerateApi('next', { build: 'not an object' })[0]?.placement.status).toBe('conflict');
  });
});
