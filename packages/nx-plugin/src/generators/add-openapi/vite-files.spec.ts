import { execFileSync } from 'node:child_process';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';

const VITE_FILES = `${generatorFilesDir('add-openapi', import.meta.url)}/react-vite`;
const rendered = new Map(renderTemplateFiles(VITE_FILES, 'apps/web', {}).map((file) => [file.filePath, file.content]));
const file = (path: string): string => rendered.get(`apps/web/${path}`) ?? '';

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote'], { input: content, encoding: 'utf-8' });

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

describe('add-openapi React (Vite) files', () => {
  it('renders the fetcher, the query provider and shared/api/index.ts', () => {
    expect([...rendered.keys()]).toEqual([
      'apps/web/src/app/providers/query-provider.tsx',
      'apps/web/src/shared/api/fetcher.ts',
      'apps/web/src/shared/api/index.ts',
    ]);
  });

  it('renders fetcher.ts with ApiError, ErrorType and apiFetch reading VITE_API_URL', () => {
    const fetcher = file('src/shared/api/fetcher.ts');
    expect(fetcher).toContain('const API_URL = import.meta.env.VITE_API_URL;');
    expect(fetcher).toContain('export class ApiError<E = unknown> extends Error {');
    expect(fetcher).toContain('export type ErrorType<E> = ApiError<E>;');
    expect(fetcher).toContain('export const apiFetch = async <T>(');
    // orval's fetch client reads { data, status, headers }; a 204 has no body to parse
    expect(fetcher).toContain('return { data, status: response.status, headers: response.headers } as T;');
  });

  it('renders the query provider', () => {
    const provider = file('src/app/providers/query-provider.tsx');
    expect(provider).toContain("import { QueryClient, QueryClientProvider } from '@tanstack/react-query';");
    expect(provider).toContain('export function QueryProvider({ children }: { children: ReactNode })');
    // one client per mounted provider, not one per render
    expect(provider).toContain('new QueryClient(');
    expect(provider).toContain('const [client] = useState(makeQueryClient);');
  });

  it("renders files Prettier leaves as they are with a new Nx workspace's settings", () => {
    for (const [path, content] of rendered) expect(prettier(path, content)).toBe(content);
  });

  it('renders shared/api/index.ts with two fixed lines', () => {
    expect(file('src/shared/api/index.ts')).toBe("export * from './fetcher';\nexport * from './generated';\n");
  });

  describe('the fetcher, run', () => {
    // import.meta.env is Vite's; the test reads the same value from process.env
    const load = (apiUrl?: string) => loadFetcher(file('src/shared/api/fetcher.ts').replace('import.meta.env.VITE_API_URL', 'process.env.VITE_API_URL'), { VITE_API_URL: apiUrl });
    fetcherCases(() => load());

    it("calls VITE_API_URL's origin (a path or a trailing slash in it is ignored), else the page's own origin", async () => {
      const realFetch = globalThis.fetch;
      let sent = fetchAnswering(() => new Response(null, { status: 204 }));
      await load('http://api.test:4000/v1/').apiFetch('/api/posts');
      expect(sent.map((request) => request.url)).toEqual(['http://api.test:4000/api/posts']);
      sent = fetchAnswering(() => new Response(null, { status: 204 }));
      await load().apiFetch('/api/posts');
      expect(sent.map((request) => request.url)).toEqual(['/api/posts']);
      globalThis.fetch = realFetch;
    });
  });
});
