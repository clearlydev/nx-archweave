/** Where Nx serves a Nest app in development: its main.ts listens on PORT, else 3000. */
export const NX_NEST_DEV_ORIGIN = 'http://localhost:3000';

/** The line add-openapi puts in a Vite app's `server` block: the dev server passes /api to the API,
 * so the app calls its own origin and the API needs no CORS. */
export function viteApiProxyLine(origin: string): string {
  return `proxy: { '/api': '${origin}' },`;
}

/** --input=nest: the report line that names what the proxy line assumes. */
export function viteProxyAssumptionLine(viteConfig: string): string {
  return `The /api dev proxy in ${viteConfig} assumes Nx's Nest template: port 3000 and the global prefix /api. If main.ts changed either, change that line.`;
}

/** --input=url|file: no proxy is written (the API's address isn't known); the report gives the
 * line to add and the build-time alternative. */
export function viteProxyReportLines(viteConfig: string): string[] {
  return [
    `No dev proxy was added: the API isn't an Nx Nest app here. Add this to the server block in ${viteConfig}, with your API's origin:`,
    viteApiProxyLine('<API origin>'),
    "Or set VITE_API_URL to the API's origin when you build or serve the app; the browser then calls the API directly, so the API needs CORS for the app's origin.",
  ];
}
