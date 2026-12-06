import { nextApiRoutes, nextProxyRoute, nextRouterBase } from './next-api-route.ts';

const ROOT = 'apps/web';

describe('Next.js routes under /api', () => {
  it('finds a catch-all route under /api in the app router, in a route group too', () => {
    expect(nextApiRoutes(ROOT, [`${ROOT}/src/app/api/[...path]/route.ts`, `${ROOT}/src/app/(backend)/api/[[...slug]]/route.js`])).toEqual({
      conflicting: [`${ROOT}/src/app/api/[...path]/route.ts`, `${ROOT}/src/app/(backend)/api/[[...slug]]/route.js`],
      served: [],
    });
    expect(nextApiRoutes(ROOT, [`${ROOT}/app/api/[...rest]/page.tsx`]).conflicting).toEqual([`${ROOT}/app/api/[...rest]/page.tsx`]);
  });

  it('finds a catch-all API route in the pages router, under pages or src/pages', () => {
    expect(nextApiRoutes(ROOT, [`${ROOT}/src/pages/api/[[...slug]].js`, `${ROOT}/src/pages/api/[...rest]/index.tsx`])).toEqual({
      conflicting: [`${ROOT}/src/pages/api/[[...slug]].js`, `${ROOT}/src/pages/api/[...rest]/index.tsx`],
      served: [],
    });
    expect(nextApiRoutes(ROOT, [`${ROOT}/pages/api/[...path].ts`]).conflicting).toEqual([`${ROOT}/pages/api/[...path].ts`]);
  });

  it('finds a route that catches exactly /api, which the optional catch-all would too', () => {
    expect(nextApiRoutes(ROOT, [`${ROOT}/src/app/api/route.ts`, `${ROOT}/src/app/(x)/api/page.tsx`, `${ROOT}/src/pages/api/index.ts`, `${ROOT}/src/pages/api.tsx`])).toEqual({
      conflicting: [`${ROOT}/src/app/api/route.ts`, `${ROOT}/src/app/(x)/api/page.tsx`, `${ROOT}/src/pages/api/index.ts`, `${ROOT}/src/pages/api.tsx`],
      served: [],
    });
    expect(nextApiRoutes(ROOT, [`${ROOT}/pages/api/index.js`]).conflicting).toEqual([`${ROOT}/pages/api/index.js`]);
  });

  it('follows Next.js: src/app and src/pages are ignored when the app has app or pages at its root', () => {
    expect(nextApiRoutes(ROOT, [`${ROOT}/pages/index.tsx`, `${ROOT}/src/app/api/[...path]/route.ts`, `${ROOT}/src/pages/api/hello.ts`])).toEqual({
      conflicting: [],
      served: [],
    });
  });

  it('lists the other routes under /api, which Next.js answers instead of the proxy', () => {
    expect(
      nextApiRoutes(ROOT, [
        `${ROOT}/src/app/api/hello/route.ts`,
        `${ROOT}/src/app/api/posts/[id]/route.ts`,
        `${ROOT}/src/app/@modal/api/x/page.tsx`,
        `${ROOT}/src/pages/api/hello.ts`,
        `${ROOT}/src/pages/api/posts/[id].js`,
      ]),
    ).toEqual({
      conflicting: [],
      served: [
        `${ROOT}/src/app/api/hello/route.ts`,
        `${ROOT}/src/app/api/posts/[id]/route.ts`,
        `${ROOT}/src/app/@modal/api/x/page.tsx`,
        `${ROOT}/src/pages/api/hello.ts`,
        `${ROOT}/src/pages/api/posts/[id].js`,
      ],
    });
  });

  it('ignores routes outside /api and files that are not routes', () => {
    expect(
      nextApiRoutes(ROOT, [
        `${ROOT}/src/app/page.tsx`,
        `${ROOT}/src/app/[...slug]/page.tsx`,
        `${ROOT}/src/app/apis/[...x]/route.ts`,
        `${ROOT}/src/app/api/hello/helpers.ts`,
        `${ROOT}/src/app/api/route.ts.bak`,
        `${ROOT}/src/pages/[...slug].tsx`,
        `${ROOT}/src/pages/apis/[...x].ts`,
        `${ROOT}/src/pages/api/notes.md`,
        `${ROOT}/src/shared/api/proxy.ts`,
        `${ROOT}/specs/api/[...x].ts`,
        'apps/other/src/app/api/[...path]/route.ts',
        'apps/web-admin/pages/api/[...path].ts',
      ]),
    ).toEqual({ conflicting: [], served: [] });
  });
});

describe('a Next.js app at the workspace root', () => {
  it('reads src/app, or app when it is at the root', () => {
    expect(nextApiRoutes('.', ['src/app/api/[...x]/route.ts', 'src/app/api/hello/route.ts'])).toEqual({ conflicting: ['src/app/api/[...x]/route.ts'], served: ['src/app/api/hello/route.ts'] });
    expect(nextApiRoutes('.', ['app/page.tsx', 'app/api/route.ts', 'src/app/api/[...x]/route.ts'])).toEqual({ conflicting: ['app/api/route.ts'], served: [] });
    expect(nextRouterBase('.', ['src/app/page.tsx'])).toBe('src');
    expect(nextRouterBase('.', ['app/page.tsx'])).toBe('.');
  });
});

describe('a workspace with many files', () => {
  it('reads 10,000 files in one pass', () => {
    const files = ['src/app/page.tsx', 'src/app/api/hello/route.ts'];
    for (let i = 0; files.length < 10_000; i++) files.push(`libs/lib${i % 200}/src/file${i}.ts`);
    const started = performance.now();
    expect(nextApiRoutes('.', files)).toEqual({ conflicting: [], served: ['src/app/api/hello/route.ts'] });
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("the proxy's Route Handler", () => {
  const SRC_ALIAS = { '@/*': ['./src/*'] };

  it('imports shared/proxy by a relative path when tsconfig sets a baseUrl other than the app root', () => {
    for (const baseUrl of ['./src', 'src', '..']) {
      expect(nextProxyRoute(ROOT, `${ROOT}/src`, [`${ROOT}/src/app/page.tsx`], SRC_ALIAS, baseUrl).importFrom).toBe('../../../shared/proxy');
    }
    for (const baseUrl of [undefined, '.', './']) {
      expect(nextProxyRoute(ROOT, `${ROOT}/src`, [`${ROOT}/src/app/page.tsx`], SRC_ALIAS, baseUrl).importFrom).toBe('@/shared/proxy');
    }
  });

  it('goes in src/app and imports @/shared/proxy when tsconfig maps @/* to ./src/*', () => {
    expect(nextProxyRoute(ROOT, `${ROOT}/src`, [`${ROOT}/src/app/page.tsx`], SRC_ALIAS)).toEqual({
      routeFile: `${ROOT}/src/app/api/[[...path]]/route.ts`,
      importFrom: '@/shared/proxy',
    });
  });

  it('imports shared/proxy by a relative path without that alias', () => {
    for (const paths of [undefined, {}, { '@/*': ['./app/*'] }, { '~/*': ['./src/*'] }]) {
      expect(nextProxyRoute(ROOT, `${ROOT}/src`, [`${ROOT}/src/app/page.tsx`], paths)).toEqual({
        routeFile: `${ROOT}/src/app/api/[[...path]]/route.ts`,
        importFrom: '../../../shared/proxy',
      });
    }
  });

  it('an app without src/ (its source root is the app root): the route in app/, the proxy beside it', () => {
    expect(nextProxyRoute(ROOT, ROOT, [`${ROOT}/app/page.tsx`], { '@/*': ['./*'] })).toEqual({ routeFile: `${ROOT}/app/api/[[...path]]/route.ts`, importFrom: '@/shared/proxy' });
    expect(nextProxyRoute(ROOT, ROOT, [`${ROOT}/app/page.tsx`], undefined).importFrom).toBe('../../../shared/proxy');
    // an alias to src/ doesn't reach a proxy outside it
    expect(nextProxyRoute(ROOT, ROOT, [`${ROOT}/app/page.tsx`], { '@/*': ['./src/*'] }).importFrom).toBe('../../../shared/proxy');
  });

  it('an app at the workspace root, with src/app or app', () => {
    expect(nextProxyRoute('.', 'src', ['src/app/page.tsx'], { '@/*': ['./src/*'] })).toEqual({ routeFile: 'src/app/api/[[...path]]/route.ts', importFrom: '@/shared/proxy' });
    expect(nextProxyRoute('.', 'src', ['app/page.tsx'], undefined)).toEqual({ routeFile: 'app/api/[[...path]]/route.ts', importFrom: '../../../src/shared/proxy' });
  });

  it('goes in app at the root when the app keeps app or pages there, reaching src/shared/proxy', () => {
    for (const files of [[`${ROOT}/app/page.tsx`], [`${ROOT}/pages/index.tsx`]]) {
      expect(nextProxyRoute(ROOT, `${ROOT}/src`, files, undefined)).toEqual({
        routeFile: `${ROOT}/app/api/[[...path]]/route.ts`,
        importFrom: '../../../src/shared/proxy',
      });
      expect(nextProxyRoute(ROOT, `${ROOT}/src`, files, SRC_ALIAS).importFrom).toBe('@/shared/proxy');
    }
  });
});
