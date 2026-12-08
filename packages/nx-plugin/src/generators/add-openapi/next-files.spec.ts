import { execFileSync } from 'node:child_process';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';

const FILES = generatorFilesDir('add-openapi', import.meta.url);

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });

const shared = new Map(renderTemplateFiles(`${FILES}/next`, 'apps/web', {}).map((file) => [file.filePath, file.content]));
/** The router folder's files go where the generator finds the app router (src/app or app). */
const appFiles = (importFrom: string) =>
  new Map(renderTemplateFiles(`${FILES}/next-app`, 'apps/web/src/app', { importFrom }).map((file) => [file.filePath, file.content]));

/** Loads a rendered fetcher as a module, with `env` set, and fetch replaced by `answer`. */
function loadFetcher(content: string, env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  // TypeScript's own transpile, run as a CommonJS module: no Jest transform (whose helpers a file
  // outside the repo can't resolve) and nothing written to disk
  const { outputText } = transpileModule(content, { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } });
  const module = { exports: {} as { apiFetch: <T>(url: string, options?: RequestInit) => Promise<T>; ApiError: new (...args: never[]) => Error } };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

interface Sent {
  url: string;
  headers: Headers;
}
function fetchAnswering(answer: () => Response): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(input), headers: new Headers(init?.headers) });
    return answer();
  }) as typeof fetch;
  return sent;
}

const fetcherCases = (load: () => ReturnType<typeof loadFetcher>) => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('resolves an empty body to undefined: a 201 or 200 from a handler that returns nothing', async () => {
    const { apiFetch } = load();
    for (const status of [201, 200, 204]) {
      fetchAnswering(() => new Response(status === 204 ? null : '', { status }));
      expect(await apiFetch('/api/posts', { method: 'POST', body: '{}' })).toEqual(expect.objectContaining({ data: undefined, status }));
    }
  });

  it('parses JSON only when Content-Type says so (application/json or +json); any other body stays text', async () => {
    const { apiFetch } = load();
    fetchAnswering(() => new Response('{"id":1}', { headers: { 'content-type': 'application/json; charset=utf-8' } }));
    expect(await apiFetch('/api/posts/1')).toMatchObject({ data: { id: 1 } });
    fetchAnswering(() => new Response('{"title":"x"}', { headers: { 'content-type': 'application/problem+json' } }));
    expect(await apiFetch('/api/posts/1')).toMatchObject({ data: { title: 'x' } });
    fetchAnswering(() => new Response('{"id":1}', { headers: { 'content-type': 'text/plain' } }));
    expect(await apiFetch('/api/posts/1')).toMatchObject({ data: '{"id":1}' });
  });

  it('lets broken JSON fail instead of reading it as text', async () => {
    const { apiFetch } = load();
    fetchAnswering(() => new Response('{"id":', { headers: { 'content-type': 'application/json' } }));
    await expect(apiFetch('/api/posts/1')).rejects.toThrow(SyntaxError);
  });

  it('throws ApiError with the body for a non-2xx answer', async () => {
    const { apiFetch, ApiError } = load();
    fetchAnswering(() => new Response('{"message":"gone"}', { status: 404, headers: { 'content-type': 'application/json' } }));
    const error = await apiFetch('/api/posts/9').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, body: { message: 'gone' } });
  });

  it('sends Content-Type: application/json with a JSON body, and none with FormData, Blob or URLSearchParams', async () => {
    const { apiFetch } = load();
    const sent = fetchAnswering(() => new Response(null, { status: 204 }));
    await apiFetch('/api/posts', { method: 'POST', body: '{"title":"a"}' });
    for (const body of [new FormData(), new Blob(['x']), new URLSearchParams('a=1')]) await apiFetch('/api/upload', { method: 'POST', body });
    expect(sent.map((request) => request.headers.get('content-type'))).toEqual(['application/json', null, null, null]);
  });
};

describe('add-openapi Next.js files', () => {
  it('renders the shared files and the router folder files', () => {
    expect([...shared.keys()]).toEqual([
      'apps/web/src/shared/api/fetcher.ts',
      'apps/web/src/shared/api/index.ts',
      'apps/web/src/shared/proxy/index.ts',
      'apps/web/src/shared/proxy/proxy.ts',
    ]);
    expect([...appFiles('@/shared/proxy').keys()]).toEqual(['apps/web/src/app/api/[[...path]]/route.ts', 'apps/web/src/app/query-provider.tsx']);
  });

  it('renders app/api/[[...path]]/route.ts calling the proxy', () => {
    for (const importFrom of ['@/shared/proxy', '../../../shared/proxy']) {
      const route = appFiles(importFrom).get('apps/web/src/app/api/[[...path]]/route.ts') ?? '';
      expect(route).toContain(`import { proxyToApi } from '${importFrom}';`);
      expect(route).toContain("export const dynamic = 'force-dynamic';");
      expect(route).toContain('const handle = (request: Request) => proxyToApi(request);');
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) expect(route).toContain(`handle as ${method},`);
    }
  });

  it("renders the fetcher with API_URL on the server and the app's own origin in the browser", () => {
    const fetcher = shared.get('apps/web/src/shared/api/fetcher.ts') ?? '';
    expect(fetcher).toContain("typeof window === 'undefined'");
    expect(fetcher).toContain('new URL(process.env.API_URL || DEFAULT_API_URL).origin');
    // the browser calls /api on this app's origin, which the Route Handler passes on; no address in the bundle
    expect(fetcher).not.toContain('NEXT_PUBLIC_');
    expect(fetcher).toContain('export class ApiError<E = unknown> extends Error {');
    expect(fetcher).toContain('export type ErrorType<E> = ApiError<E>;');
    expect(fetcher).toContain('return { data, status: response.status, headers: response.headers } as T;');
  });

  it('renders query-provider.tsx as a client component', () => {
    const provider = appFiles('@/shared/proxy').get('apps/web/src/app/query-provider.tsx') ?? '';
    expect(provider.startsWith("'use client';\n")).toBe(true);
    expect(provider).toContain('export function QueryProvider({ children }: { children: ReactNode })');
    expect(provider).toContain('const [client] = useState(makeQueryClient);');
  });

  it('renders shared/api/index.ts with fixed lines', () => {
    expect(shared.get('apps/web/src/shared/api/index.ts')).toBe("export * from './fetcher';\nexport * from './generated';\n");
  });

  it("renders files Prettier leaves as they are with a new Nx workspace's settings", () => {
    for (const files of [shared, appFiles('@/shared/proxy'), appFiles('../../../src/shared/proxy')]) {
      for (const [path, content] of files) expect(prettier(path, content)).toBe(content);
    }
  });

  describe('the fetcher, run on the server', () => {
    const load = () => loadFetcher(shared.get('apps/web/src/shared/api/fetcher.ts') ?? '', { API_URL: 'http://api.test:4000' });
    fetcherCases(load);

    it("calls API_URL's origin, read on every call: a path or a trailing slash in it is ignored", async () => {
      const realFetch = globalThis.fetch;
      const { apiFetch } = load();
      const sent = fetchAnswering(() => new Response(null, { status: 204 }));
      process.env.API_URL = 'http://api.test:4000/';
      await apiFetch('/api/posts');
      process.env.API_URL = 'http://other.test:5000/v1';
      await apiFetch('/api/posts');
      expect(sent.map((request) => request.url)).toEqual(['http://api.test:4000/api/posts', 'http://other.test:5000/api/posts']);
      globalThis.fetch = realFetch;
      delete process.env.API_URL;
    });
  });
});
