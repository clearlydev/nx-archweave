import { addViteApiProxy } from './vite-proxy.ts';

const LINE = "proxy: { '/api': 'http://localhost:3000' },";
const NX = [
  "/// <reference types='vitest' />",
  "import { defineConfig } from 'vite';",
  '',
  'export default defineConfig(() => ({',
  "  root: import.meta.dirname,",
  '  server: {',
  '    port: 4200,',
  "    host: 'localhost',",
  '  },',
  '  preview: {',
  '    port: 4300,',
  "    host: 'localhost',",
  '  },',
  '}));',
  '',
].join('\n');
const WITH_PROXY = NX.replace("    host: 'localhost',\n  },\n  preview", `    host: 'localhost',\n    ${LINE}\n  },\n  preview`);

describe('add-openapi Vite dev proxy edit', () => {
  it("adds the /api dev proxy to Nx's vite server block", () => {
    expect(addViteApiProxy(NX, LINE)).toEqual({ status: 'applied', text: WITH_PROXY });
    expect(addViteApiProxy(NX.replace(/\n/g, '\r\n'), LINE)).toEqual({ status: 'applied', text: WITH_PROXY.replace(/\n/g, '\r\n') });
  });

  it('reports the proxy line for another shape', () => {
    const cases: [string, string][] = [
      ['export default defineConfig({ plugins: [] });\n', 'no-server-block'],
      [NX.replace('  preview: {', '  server: {\n    port: 1,\n  },\n  preview: {'), 'several-server-blocks'],
      [NX.replace("    host: 'localhost',\n  },\n  preview", "    host: 'localhost',\n    proxy: { '/graphql': 'http://localhost:4000' },\n  },\n  preview"), 'proxy-already-set'],
      [NX.replace("  server: {\n    port: 4200,\n    host: 'localhost',\n  },", '  server: { port: 4200 },'), 'server-shape'],
      [NX.replace("    host: 'localhost',\n  },\n  preview", "    host: 'localhost'\n  },\n  preview"), 'server-shape'],
    ];
    for (const [text, reason] of cases) expect(addViteApiProxy(text, LINE)).toEqual({ status: 'unrecognized', reason });
    // a commented-out server block doesn't count
    expect(addViteApiProxy(`// server: { port: 1 },\n${NX}`, LINE).status).toBe('applied');
  });

  it('is already-applied with a proxy', () => {
    expect(addViteApiProxy(WITH_PROXY, LINE)).toEqual({ status: 'already-applied' });
    const own = NX.replace("    host: 'localhost',\n  },\n  preview", "    host: 'localhost',\n    proxy: {\n      '/api': { target: 'http://localhost:3333', changeOrigin: true },\n    },\n  },\n  preview");
    expect(addViteApiProxy(own, LINE)).toEqual({ status: 'already-applied' });
  });
});
