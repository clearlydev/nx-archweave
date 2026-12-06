import { NX_NEST_DEV_ORIGIN, viteApiProxyLine, viteProxyAssumptionLine, viteProxyReportLines } from './vite-proxy.ts';

describe('add-openapi Vite dev proxy', () => {
  it("sends /api to the Nest app Nx serves (main.ts's default port)", () => {
    expect(NX_NEST_DEV_ORIGIN).toBe('http://localhost:3000');
    expect(viteApiProxyLine(NX_NEST_DEV_ORIGIN)).toBe("proxy: { '/api': 'http://localhost:3000' },");
  });

  it("nest input: the report says the proxy follows Nx's Nest template and which line to change", () => {
    expect(viteProxyAssumptionLine('apps/web/vite.config.mts')).toBe(
      "The /api dev proxy in apps/web/vite.config.mts assumes Nx's Nest template: port 3000 and the global prefix /api. If main.ts changed either, change that line.",
    );
  });

  it('url and file input: the report gives the proxy line to add and the VITE_API_URL alternative', () => {
    expect(viteProxyReportLines('apps/web/vite.config.mts')).toEqual([
      "No dev proxy was added: the API isn't an Nx Nest app here. Add this to the server block in apps/web/vite.config.mts, with your API's origin:",
      "proxy: { '/api': '<API origin>' },",
      "Or set VITE_API_URL to the API's origin when you build or serve the app; the browser then calls the API directly, so the API needs CORS for the app's origin.",
    ]);
  });
});
