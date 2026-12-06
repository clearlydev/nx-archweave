import { posix } from 'node:path';

/** App router route files: a Route Handler or a page. */
const APP_ROUTE_FILE = /^(?:route\.(?:[cm]?[jt]s|[jt]sx)|page\.(?:[jt]sx?|mdx?))$/;
/** Pages router files, with Next.js's default page extensions. */
const PAGES_FILE = /\.(?:[jt]sx?)$/;
/** A catch-all or optional catch-all segment: `[...path]`, `[[...slug]]`. */
const CATCH_ALL = /^\[\[?\.\.\.[^\]]+\]\]?$/;

/**
 * Where Next.js looks for the app and pages routers: the app's root when `app` or `pages` is there,
 * else `src` (Next.js then ignores `src/app` and `src/pages`).
 */
export function nextRouterBase(appRoot: string, files: readonly string[]): string {
  const atRoot = files.some((file) => relativeParts(posix.join(appRoot, 'app'), file) !== null || relativeParts(posix.join(appRoot, 'pages'), file) !== null);
  return atRoot ? appRoot : posix.join(appRoot, 'src');
}

/**
 * The routes under `/api` in a Next.js app, from its file paths, in the routers Next.js reads
 * ({@link nextRouterBase}): the app router (route groups `(name)` and parallel slots `@name` aren't
 * part of the URL) and the pages router. `conflicting`: a route for exactly /api or a catch-all right
 * under it, which catch what add-openapi's `app/api/[[...path]]` would — add-openapi refuses rather
 * than overwrite. `served`: any other route under /api, which Next.js answers itself, so those paths
 * never reach the proxy.
 */
export function nextApiRoutes(appRoot: string, files: readonly string[]): { conflicting: string[]; served: string[] } {
  const conflicting: string[] = [];
  const served: string[] = [];
  const base = nextRouterBase(appRoot, files);
  for (const file of files) {
    const segments = urlSegments(base, file);
    if (segments === null || segments[0] !== 'api') continue;
    (segments.length === 1 || CATCH_ALL.test(segments[1]) ? conflicting : served).push(file);
  }
  return { conflicting, served };
}

/** The URL segments a route file answers, or null when the file isn't a route. */
function urlSegments(base: string, file: string): string[] | null {
  const app = relativeParts(posix.join(base, 'app'), file);
  if (app !== null && APP_ROUTE_FILE.test(app.pop() ?? '')) {
    return app.filter((part) => !/^\(.*\)$/.test(part) && !part.startsWith('@'));
  }
  const pages = relativeParts(posix.join(base, 'pages'), file);
  const name = pages?.pop() ?? '';
  if (pages === null || !PAGES_FILE.test(name)) return null;
  const page = name.replace(PAGES_FILE, '');
  return page === 'index' ? pages : [...pages, page];
}

function relativeParts(dir: string, file: string): string[] | null {
  const prefix = dir === '.' || dir === '' ? '' : `${dir}/`;
  return file.startsWith(prefix) ? file.slice(prefix.length).split('/') : null;
}

/**
 * Where add-openapi writes the proxy's Route Handler (the app router next to the routers Next.js
 * reads) and how it imports `<sourceRoot>/shared/proxy`: `@/shared/proxy` when the app's tsconfig
 * `paths` map `@/*` to the source root (Nx's template: `./src/*`), else a relative path. `paths` are
 * read from the app root, so a `baseUrl` other than `.` gets the relative path too.
 */
export function nextProxyRoute(
  appRoot: string,
  sourceRoot: string,
  files: readonly string[],
  tsconfigPaths: unknown,
  tsconfigBaseUrl?: unknown,
): { routeFile: string; importFrom: string } {
  const routeDir = posix.join(nextRouterBase(appRoot, files), 'app/api/[[...path]]');
  const alias = typeof tsconfigPaths === 'object' && tsconfigPaths !== null ? (tsconfigPaths as Record<string, unknown>)['@/*'] : undefined;
  const baseIsAppRoot = tsconfigBaseUrl === undefined || (typeof tsconfigBaseUrl === 'string' && posix.normalize(tsconfigBaseUrl).replace(/\/$/, '') === '.');
  const reachesSourceRoot =
    baseIsAppRoot &&
    Array.isArray(alias) &&
    alias.some((target) => typeof target === 'string' && target.endsWith('/*') && posix.join(appRoot, target.slice(0, -2)) === posix.normalize(sourceRoot));
  return {
    routeFile: `${routeDir}/route.ts`,
    importFrom: reachesSourceRoot ? '@/shared/proxy' : posix.relative(routeDir, posix.join(sourceRoot, 'shared/proxy')),
  };
}
