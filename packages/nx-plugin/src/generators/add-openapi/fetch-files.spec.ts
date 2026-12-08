import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createServer as createNetServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generatorFilesDir, renderTemplateFiles } from '../shared/template-files.ts';

const FETCH_FILES = `${generatorFilesDir('add-openapi', import.meta.url)}/fetch`;

/** Prettier's output for `content` with a new Nx workspace's .prettierrc (singleQuote). Run as its own
 * process: Prettier 3 loads its plugins with a dynamic import, which Jest's module system refuses. */
const prettier = (path: string, content: string): string =>
  execFileSync(process.execPath, [require.resolve('prettier/bin/prettier.cjs'), '--stdin-filepath', path, '--single-quote', '--no-config'], { input: content, encoding: 'utf-8' });
const TOKEN = 'Bearer test-only-token';
const SECRET_SEGMENT = 'secret-segment';

const DOCUMENT = {
  openapi: '3.0.0',
  info: { title: 'api', version: '1.0' },
  servers: [{ url: 'https://internal.example' }],
  paths: {
    '/api/posts': {
      servers: [{ url: 'https://path-level.example' }],
      get: { operationId: 'Posts_list', servers: [{ url: 'https://operation-level.example' }], responses: { '200': { description: '' } } },
    },
  },
};

let server: Server;
let origin = '';
let dir = '';
let script = '';

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url === `/${SECRET_SEGMENT}/doc`) {
      if (request.headers.authorization !== TOKEN) return void response.writeHead(401).end();
      return void response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(DOCUMENT));
    }
    if (request.url === `/${SECRET_SEGMENT}/moved`) return void response.writeHead(302, { location: `/${SECRET_SEGMENT}/doc` }).end();
    if (request.url === `/${SECRET_SEGMENT}/login`) return void response.writeHead(200, { 'content-type': 'text/html' }).end('<html>login</html>');
    if (request.url === `/${SECRET_SEGMENT}/swagger2`) return void response.writeHead(200).end('{"swagger":"2.0","paths":{}}');
    response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dir = mkdtempSync(join(tmpdir(), 'nx-archweave-fetch-openapi-'));
  const [file] = renderTemplateFiles(FETCH_FILES, '', { snapshot: 'libs/shared-types/openapi/api.json' });
  script = join(dir, 'fetch-openapi.mjs');
  writeFileSync(script, file.content);
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(dir, { recursive: true, force: true });
});

afterEach(() => rmSync(join(dir, 'openapi'), { recursive: true, force: true }));

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs the script with only PATH and `env` set, from the temporary folder. */
function run(env: Record<string, string>): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, 'openapi/api.json'], { cwd: dir, env: { PATH: process.env['PATH'] ?? '', ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Nothing the user put in the environment shows up in what the script prints. */
function expectNoLeak({ stdout, stderr }: Run): void {
  for (const secret of [origin, origin.replace('http://', ''), SECRET_SEGMENT, 'test-only-token']) {
    expect(stdout + stderr).not.toContain(secret);
  }
}

const snapshot = (): string => join(dir, 'openapi/api.json');

/** A port nothing listens on: taken from the system, then released. */
function closedPort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createNetServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

describe('fetch-openapi script', () => {
  it('renders tools/fetch-openapi.mjs that defaults to the snapshot path', () => {
    const files = renderTemplateFiles(FETCH_FILES, '', { snapshot: 'libs/shared-types/openapi/api.json' });
    expect(files.map((file) => file.filePath)).toEqual(['tools/fetch-openapi.mjs']);
    expect(files[0].content).toContain("const SNAPSHOT = 'libs/shared-types/openapi/api.json';");
    expect(files[0].content).toContain('const out = process.argv[2] ?? SNAPSHOT;');
  });

  it('stops with one line when OPENAPI_URL is unset', async () => {
    const result = await run({});
    expect(result).toEqual({ code: 1, stdout: '', stderr: 'fetch-openapi: set OPENAPI_URL (and OPENAPI_AUTHORIZATION if the document needs it).\n' });
    expect(existsSync(snapshot())).toBe(false);
  });

  it('writes the document with servers dropped at every level, sending OPENAPI_AUTHORIZATION', async () => {
    const result = await run({ OPENAPI_URL: `${origin}/${SECRET_SEGMENT}/doc`, OPENAPI_AUTHORIZATION: TOKEN });
    expect(result).toEqual({ code: 0, stdout: 'fetch-openapi: wrote openapi/api.json (1 paths).\n', stderr: '' });
    const written = readFileSync(snapshot(), 'utf-8');
    expect(written).not.toContain('servers');
    expect(JSON.parse(written)).toEqual({
      openapi: '3.0.0',
      info: { title: 'api', version: '1.0' },
      paths: { '/api/posts': { get: { operationId: 'Posts_list', responses: { '200': { description: '' } } } } },
    });
    expectNoLeak(result);
  });

  it('names only the status when the server refuses', async () => {
    const result = await run({ OPENAPI_URL: `${origin}/${SECRET_SEGMENT}/doc` });
    expect(result).toEqual({ code: 1, stdout: '', stderr: 'fetch-openapi: OPENAPI_URL answered 401.\n' });
    expectNoLeak(result);
    expect(existsSync(snapshot())).toBe(false);
  });

  it('names only the error code when the server is unreachable', async () => {
    const port = await closedPort();
    const result = await run({ OPENAPI_URL: `http://127.0.0.1:${port}/${SECRET_SEGMENT}/doc`, OPENAPI_AUTHORIZATION: TOKEN });
    expect(result).toEqual({ code: 1, stdout: '', stderr: 'fetch-openapi: could not reach OPENAPI_URL (ECONNREFUSED).\n' });
    expect(result.stderr).not.toContain('127.0.0.1');
    expect(result.stderr).not.toContain(String(port));
    expectNoLeak(result);
  });

  it('gives a general hint when the error has no code, naming no address or port', async () => {
    // fetch refuses port 1 (a blocked port in the fetch standard) with an error that has no code
    const result = await run({ OPENAPI_URL: `http://127.0.0.1:1/${SECRET_SEGMENT}/doc`, OPENAPI_AUTHORIZATION: TOKEN });
    expect(result).toEqual({
      code: 1,
      stdout: '',
      stderr: 'fetch-openapi: could not reach OPENAPI_URL (no error code; check the host and port in OPENAPI_URL).\n',
    });
    expect(result.stderr).not.toContain('127.0.0.1');
    expect(result.stderr).not.toMatch(/:1\b/);
    expectNoLeak(result);
  });

  it('does not follow redirects', async () => {
    const result = await run({ OPENAPI_URL: `${origin}/${SECRET_SEGMENT}/moved`, OPENAPI_AUTHORIZATION: TOKEN });
    expect(result).toEqual({ code: 1, stdout: '', stderr: 'fetch-openapi: OPENAPI_URL answered 302.\n' });
    expectNoLeak(result);
  });

  it("refuses an answer that isn't an OpenAPI 3.0 or 3.1 JSON document", async () => {
    for (const path of ['login', 'swagger2']) {
      const result = await run({ OPENAPI_URL: `${origin}/${SECRET_SEGMENT}/${path}` });
      expect(result).toEqual({ code: 1, stdout: '', stderr: 'fetch-openapi: OPENAPI_URL did not answer with an OpenAPI 3.0 or 3.1 JSON document.\n' });
      expectNoLeak(result);
    }
    expect(existsSync(snapshot())).toBe(false);
  });

  it('names only the error code for an address that is not a URL', async () => {
    const result = await run({ OPENAPI_URL: `${SECRET_SEGMENT} not a url` });
    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/^fetch-openapi: could not reach OPENAPI_URL \([A-Za-z_]+\)\.\n$/);
    expectNoLeak(result);
  });

  it("renders a script Prettier leaves as it is with a new Nx workspace's settings", () => {
    // the snapshot path sits alone on a line: up to 60 characters keep this shape
    for (const snapshot of ['libs/shared-types/openapi/api.json', 'libs/a-long-shared-types-folder-name/openapi/api-to-60x.json']) {
      for (const { filePath, content } of renderTemplateFiles(FETCH_FILES, '', { snapshot })) expect(prettier(filePath, content)).toBe(content);
    }
  });
});
