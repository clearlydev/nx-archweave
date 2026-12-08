import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';

const NEXT_FILES = `${generatorFilesDir('add-openapi', import.meta.url)}/next`;
const PROXY = 'apps/web/src/shared/proxy/proxy.ts';
const PROXY_INDEX = 'apps/web/src/shared/proxy/index.ts';
const APP = 'http://app.test';
const API = 'http://api.test:4000';

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });

const rendered = new Map(renderTemplateFiles(NEXT_FILES, 'apps/web', {}).map((file) => [file.filePath, file.content]));
const content = rendered.get(PROXY) ?? '';
let dir = '';
let proxyToApi: (request: Request) => Promise<Response>;

interface Call {
  url: string;
  init: RequestInit & { headers: Headers };
}
let calls: Call[] = [];
let answer: () => Response | Promise<Response> = () => new Response('{}', { status: 200 });
const realFetch = globalThis.fetch;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'next-proxy-'));
  writeFileSync(join(dir, 'proxy.ts'), content);
  ({ proxyToApi } = require(join(dir, 'proxy.ts')));
});
afterAll(() => {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  process.env.API_URL = API;
  calls = [];
  answer = () => new Response('{}', { status: 200 });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init as Call['init'] });
    return answer();
  }) as typeof fetch;
});

const send = (path: string, init: RequestInit = {}) => proxyToApi(new Request(`${APP}${path}`, init));

describe('the Next.js /api proxy', () => {
  // the paths probed against a running Next.js server, checked here without Next: each row is the
  // path and what the API gets ('refused': 404, nothing sent)
  it.each([
    ['/api', '/api'],
    ['/api?probe=1', '/api?probe=1'],
    ['/api/posts?next=http://localhost:3003/x', '/api/posts?next=http://localhost:3003/x'],
    ['/api/@localhost:3003/x', '/api/@localhost:3003/x'],
    ['/api/items;v=2', '/api/items;v=2'],
    ['/api/items/', '/api/items/'],
    ['/api/', '/api/'],
    ['/api/items/?page=2', '/api/items/?page=2'],
    ['/api//localhost:3003/x', 'refused'],
    ['/api/http://localhost:3003/x', 'refused'],
    ['//localhost:3003/api/x', 'refused'],
    ['/api/x//y', 'refused'],
    ['/api/%2F%2Flocalhost:3003/x', 'refused'],
    ['/api/http:%2F%2Flocalhost:3003/x', 'refused'],
    ['/api/%5C%5Clocalhost:3003/x', 'refused'],
    ['/api/../secret', 'refused'],
    ['/api/%2e%2e/secret', 'refused'],
    ['/api/..%2Fsecret', 'refused'],
    ['/api/posts/%2e%2e%2F%2e%2e%2Fsecret', 'refused'],
    ['/api/..;/health', 'refused'],
    ['/api/%2e%2e;/health', 'refused'],
    ['/api/..%3b/health', 'refused'],
    ['/api/%252e%252e/health', 'refused'],
    ['/api/.;/health', 'refused'],
    ['/api/..;foo/health', 'refused'],
    ['/api/;foo', 'refused'],
    ['/api/items//', 'refused'],
    ['/api//', 'refused'],
    ['/api/%c0', 'refused'],
    ['/api/%ff', 'refused'],
  ])('%s → %s', async (path, forwarded) => {
    const response = await send(path);
    expect([response.status, calls.map((call) => call.url)]).toEqual(forwarded === 'refused' ? [404, []] : [200, [`${API}${forwarded}`]]);
  });

  it('forwards the method and the body, and never follows a redirect', async () => {
    await send('/api/posts', { method: 'POST', body: '{"title":"a"}', headers: { 'content-type': 'application/json' } });
    expect(calls[0].init.method).toBe('POST');
    expect(await new Response(calls[0].init.body).text()).toBe('{"title":"a"}');
    expect(calls[0].init.redirect).toBe('manual');
  });

  it('streams the body to the API as it arrives, with its Content-Length; a GET sends none', async () => {
    globalThis.fetch = realFetch;
    const received: { method?: string; length?: string; chunked: boolean; body: string }[] = [];
    let firstChunk: () => void = () => undefined;
    const gotFirstChunk = new Promise<void>((resolve) => (firstChunk = resolve));
    const api = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        firstChunk();
      });
      req.on('end', () => {
        received.push({ method: req.method, length: req.headers['content-length'], chunked: 'transfer-encoding' in req.headers, body });
        res.end('{}');
      });
    });
    await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
    process.env.API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
    let client!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => (client = controller) });
    try {
      client.enqueue(new TextEncoder().encode('hello '));
      const init = { method: 'POST', body, duplex: 'half', headers: { 'content-length': '11' } };
      const answered = proxyToApi(new Request(`${APP}/api/upload`, init as RequestInit));
      // a proxy that reads the whole body first sends nothing until the client is done
      let timer: NodeJS.Timeout | undefined;
      const waited = new Promise<'nothing yet'>((resolve) => (timer = setTimeout(() => resolve('nothing yet'), 2000)));
      expect(await Promise.race([gotFirstChunk.then(() => 'first chunk' as const), waited])).toBe('first chunk');
      clearTimeout(timer);
      client.enqueue(new TextEncoder().encode('world'));
      client.close();
      expect((await answered).status).toBe(200);
      expect((await send('/api/posts')).status).toBe(200);
      expect(received).toEqual([
        { method: 'POST', length: '11', chunked: false, body: 'hello world' },
        { method: 'GET', length: undefined, chunked: false, body: '' },
      ]);
    } finally {
      // on failure the proxy may still wait for the rest of the body
      if (!received.some((call) => call.method === 'POST')) client.close();
      api.closeAllConnections();
      api.close();
    }
  });

  it('drops incoming x-forwarded-*', async () => {
    await send('/api/posts', { headers: { 'x-forwarded-host': 'evil.example', 'x-forwarded-port': '1', 'x-forwarded-prefix': '/evil', forwarded: 'host=evil.example' } });
    const headers = calls[0].init.headers;
    expect(headers.get('x-forwarded-port')).toBeNull();
    expect(headers.get('x-forwarded-prefix')).toBeNull();
    expect(headers.get('forwarded')).toBeNull();
    expect(headers.get('x-forwarded-host')).toBe('app.test');
  });

  it('sets x-forwarded-host and -proto from the request', async () => {
    await proxyToApi(new Request('https://shop.example:8443/api/posts', { headers: { 'x-forwarded-proto': 'http' } }));
    expect(calls[0].init.headers.get('x-forwarded-host')).toBe('shop.example:8443');
    expect(calls[0].init.headers.get('x-forwarded-proto')).toBe('https');
  });

  it('never sends x-forwarded-for', async () => {
    await send('/api/posts', { headers: { 'x-forwarded-for': '1.2.3.4' } });
    expect(calls[0].init.headers.has('x-forwarded-for')).toBe(false);
  });

  it('drops hop-by-hop headers and accept-encoding', async () => {
    await send('/api/posts', {
      headers: { 'keep-alive': 'timeout=5', te: 'trailers', upgrade: 'websocket', 'accept-encoding': 'gzip', 'x-hop': '1', connection: 'x-hop' },
    });
    const names = [...calls[0].init.headers.keys()];
    for (const name of ['keep-alive', 'te', 'upgrade', 'accept-encoding', 'connection', 'x-hop', 'host', 'content-length']) expect(names).not.toContain(name);
  });

  it('drops expect, proxy-authorization and http2-settings, and skips a Connection name that is no header name', async () => {
    const response = await send('/api/posts', {
      headers: { expect: '100-continue', 'proxy-authorization': 'Basic x', 'http2-settings': 'AAMAAABkAAQAAP__', connection: 'foo bar, x-hop', 'x-hop': '1' },
    });
    expect(response.status).toBe(200);
    const names = [...calls[0].init.headers.keys()];
    for (const name of ['expect', 'proxy-authorization', 'http2-settings', 'x-hop']) expect(names).not.toContain(name);
  });

  it('passes x-request-id, cookie and authorization', async () => {
    await send('/api/posts', { headers: { 'x-request-id': 'r-1', cookie: 'sid=1', authorization: 'Bearer test-only' } });
    const headers = calls[0].init.headers;
    expect([headers.get('x-request-id'), headers.get('cookie'), headers.get('authorization')]).toEqual(['r-1', 'sid=1', 'Bearer test-only']);
  });

  it('returns both set-cookie headers', async () => {
    answer = () => {
      const headers = new Headers({ 'content-type': 'application/json' });
      headers.append('set-cookie', 'sid=1; HttpOnly');
      headers.append('set-cookie', 'theme=dark');
      return new Response('{"ok":true}', { status: 201, headers });
    };
    const response = await send('/api/posts', { method: 'POST', body: '{}' });
    expect(response.status).toBe(201);
    expect(response.headers.getSetCookie()).toEqual(['sid=1; HttpOnly', 'theme=dark']);
    expect(await response.text()).toBe('{"ok":true}');
  });

  it('drops content-encoding and content-length on the response', async () => {
    answer = () => new Response('{}', { status: 200, headers: { 'content-encoding': 'gzip', 'content-length': '2', 'x-echo': '1' } });
    const response = await send('/api/posts');
    expect(response.headers.get('content-encoding')).toBeNull();
    expect(response.headers.get('content-length')).toBeNull();
    expect(response.headers.get('x-echo')).toBe('1');
  });

  it('drops keep-alive, trailer, upgrade and proxy-connection on the response', async () => {
    answer = () => new Response('{}', { status: 200, headers: { 'keep-alive': 'timeout=5', trailer: 'x', upgrade: 'h2c', 'proxy-connection': 'close', 'x-echo': '1' } });
    const response = await send('/api/posts');
    for (const name of ['keep-alive', 'trailer', 'upgrade', 'proxy-connection']) expect(response.headers.get(name)).toBeNull();
    expect(response.headers.get('x-echo')).toBe('1');
  });

  it("rewrites an absolute Location on API_URL's origin to the same path on this app, and leaves another origin", async () => {
    answer = () => new Response(null, { status: 201, headers: { location: `${API}/api/posts/7?draft=1` } });
    expect((await send('/api/posts', { method: 'POST', body: '{}' })).headers.get('location')).toBe('/api/posts/7?draft=1');
    answer = () => new Response(null, { status: 302, headers: { location: 'https://login.example/start' } });
    expect((await send('/api/session')).headers.get('location')).toBe('https://login.example/start');
    answer = () => new Response(null, { status: 201, headers: { location: '/api/posts/8' } });
    expect((await send('/api/posts', { method: 'POST', body: '{}' })).headers.get('location')).toBe('/api/posts/8');
  });

  // a Location that would make the browser leave this app, or step out of /api, stays as the API sent it
  it.each([
    [`${API}//evil.example/x`, 'a path starting with //'],
    [`${API}/\\evil.example/x`, 'a path starting with /\\'],
    [`${API}/login`, 'a path outside /api'],
    [`${API}/api//evil.example/x`, 'an empty segment under /api'],
    [`${API}/api/%2F%2Fevil.example/x`, 'an encoded // under /api'],
    [`${API}/api/%5Cevil.example`, 'an encoded \\ under /api'],
    [`${API}/api/%2e%2e/secret`, 'an encoded .. under /api'],
    ['https://api.test:4000/api/posts/', "another scheme on the API's host"],
    ['http://api.test:4001/api/posts/', "another port on the API's host"],
    ['http://evil.example/api/posts/', 'another origin, with a path under /api ending in a slash'],
    [`${API}/api/posts//`, 'two slashes at the end'],
    [`${API}/api//`, 'an empty segment, then a trailing slash'],
    [`${API}/api/%2e%2e/`, 'an encoded .. with a trailing slash'],
    [`${API}/api/x%2F/`, 'an encoded / with a trailing slash'],
    [`${API}/api/%5C/`, 'an encoded \\ with a trailing slash'],
    [`${API}/api/%3b/`, 'an encoded ; with a trailing slash'],
    [`${API}/api/..;/`, 'a ..; segment with a trailing slash'],
    [`${API}/api/../secret/`, 'a .. that leaves /api'],
  ])('leaves the Location %s (%s) as it is', async (location) => {
    answer = () => new Response(null, { status: 302, headers: { location } });
    expect((await send('/api/session')).headers.get('location')).toBe(location);
  });

  it('rewrites a Location on /api with a query and a hash, which keep their // as they are', async () => {
    answer = () => new Response(null, { status: 303, headers: { location: `${API}/api/posts/1?next=//evil.example#//evil.example` } });
    expect((await send('/api/posts', { method: 'POST', body: '{}' })).headers.get('location')).toBe('/api/posts/1?next=//evil.example#//evil.example');
    answer = () => new Response(null, { status: 302, headers: { location: `${API}/api` } });
    expect((await send('/api/x')).headers.get('location')).toBe('/api');
    answer = () => new Response(null, { status: 307, headers: { location: `${API}/api/items/?page=2` } });
    expect((await send('/api/x?page=2')).headers.get('location')).toBe('/api/items/?page=2');
  });

  it('rewrites a Location whose .. the URL parser resolves inside /api to where it leads', async () => {
    answer = () => new Response(null, { status: 302, headers: { location: `${API}/api/x/../y/` } });
    expect((await send('/api/x')).headers.get('location')).toBe('/api/y/');
  });

  // the request's own path with one slash added: with Next.js's default trailingSlash, Next.js removes
  // that slash again before this route runs, so the rewritten Location would loop in the browser
  it.each([
    ['/api/items', `${API}/api/items/`, 'as sent'],
    ['/api/items?page=2', `${API}/api/items/?page=2`, 'as sent'],
    ['/api/items?page=2', `${API}/api/items/?page=3`, '/api/items/?page=3'],
    ['/api/items', `${API}/api/items/x/`, '/api/items/x/'],
    ['/api/items/', `${API}/api/items/?page=2`, '/api/items/?page=2'],
    ['/api/items', `${API}/api/items`, '/api/items'],
    ['/api/items', '/api/items/', 'as sent'],
    ['/api/items', 'http://other.test/api/items/', 'as sent'],
  ])('a request to %s answered with Location %s → %s', async (path, location, expected) => {
    answer = () => new Response(null, { status: 307, headers: { location } });
    expect((await send(path)).headers.get('location')).toBe(expected === 'as sent' ? location : expected);
  });

  it('drops client-address and URL-override headers a client can make up', async () => {
    const made = { 'x-real-ip': '1.2.3.4', 'true-client-ip': '1.2.3.4', 'cf-connecting-ip': '1.2.3.4', 'x-client-ip': '1.2.3.4', 'x-original-url': '/admin', 'x-rewrite-url': '/admin' };
    await send('/api/posts', { headers: made });
    const names = [...calls[0].init.headers.keys()];
    for (const name of Object.keys(made)) expect(names).not.toContain(name);
  });

  it('drops the response headers the API named in Connection (a name that is no header name is skipped)', async () => {
    answer = () => new Response('{}', { status: 200, headers: { connection: 'x-hop, foo bar', 'x-hop': '1', 'x-echo': '1' } });
    const response = await send('/api/posts');
    expect(response.headers.get('x-hop')).toBeNull();
    expect(response.headers.get('connection')).toBeNull();
    expect(response.headers.get('x-echo')).toBe('1');
  });

  it.each([600, 999, 199])('answers 502 when the API answers status %i, which a Response cannot carry', async (status) => {
    answer = () => ({ status, statusText: 'odd', headers: new Headers(), body: null }) as unknown as Response;
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await send('/api/posts');
    error.mockRestore();
    expect(response.status).toBe(502);
  });

  it("keeps the API's status but not its reason phrase", async () => {
    answer = () => ({ status: 201, statusText: 'Created\r\nx-evil: 1', headers: new Headers(), body: null }) as unknown as Response;
    const response = await send('/api/posts', { method: 'POST', body: '{}' });
    expect(response.status).toBe(201);
    expect(response.statusText).toBe('');
  });

  it("uses only API_URL's origin: a path or a trailing slash in it is ignored", async () => {
    process.env.API_URL = `${API}/v1/`;
    await send('/api/posts');
    expect(calls.map((call) => call.url)).toEqual([`${API}/api/posts`]);
  });

  it('answers 502 without the value when API_URL is not an http(s) URL', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const value of ['localhost:3000', 'not a url']) {
      process.env.API_URL = value;
      const response = await send('/api/posts');
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain(value);
    }
    expect(error.mock.calls.flat().map(String).join('\n')).not.toContain('localhost:3000');
    error.mockRestore();
    expect(calls).toEqual([]);
  });

  it('reads API_URL on every request', async () => {
    await send('/api/posts');
    process.env.API_URL = 'http://other-api.test:5000';
    await send('/api/posts');
    expect(calls.map((call) => call.url)).toEqual([`${API}/api/posts`, 'http://other-api.test:5000/api/posts']);
  });

  it("answers 502 without the API's address when the API can't be reached", async () => {
    answer = () => {
      throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED api.test:4000'), { code: 'ECONNREFUSED' }) });
    };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await send('/api/posts');
    expect(response.status).toBe(502);
    const said = [await response.text(), ...error.mock.calls.flat().map(String)].join('\n');
    error.mockRestore();
    expect(said).toContain('ECONNREFUSED');
    expect(said).not.toContain('api.test');
  });

  // Node's fetch rejects a status it can't hold (600) itself, with no error code
  it.each([
    ['as the cause', () => new TypeError('fetch failed', { cause: new RangeError('status 600 from api.test:4000 is out of range') })],
    ['on its own', () => new RangeError('status 600 from api.test:4000 is out of range')],
  ])("names the error, not the API's address, when fetch fails without a code (%s)", async (_, failure) => {
    answer = () => {
      throw failure();
    };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await send('/api/posts');
    const text = await response.text();
    const said = [text, ...error.mock.calls.flat().map(String)].join('\n');
    error.mockRestore();
    expect(response.status).toBe(502);
    expect(text).toBe('could not reach the API (RangeError)');
    expect(said).not.toContain('api.test');
  });

  it('sits in its own shared segment, apart from shared/api, which client code imports', () => {
    expect(content).not.toBe('');
    expect(rendered.get(PROXY_INDEX)).toBe("export * from './proxy';\n");
    const sharedApi = [...rendered].filter(([path]) => path.includes('/shared/api/'));
    expect(sharedApi.filter(([, text]) => /proxy/i.test(text)).map(([path]) => path)).toEqual([]);
  });

  it("renders a proxy Prettier leaves as it is with a new Nx workspace's settings", () => {
    for (const path of [PROXY, PROXY_INDEX]) expect(prettier(path, rendered.get(path) ?? '')).toBe(rendered.get(path));
  });
});
