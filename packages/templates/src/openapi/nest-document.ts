/**
 * The lines add-openapi puts into the options of the `NxAppWebpackPlugin` call in a Nest app's
 * webpack.config.js: a second entry that builds `src/openapi.ts` next to `main.ts`, webpack's own
 * tsconfig (a full emit, which the Swagger plugin needs), and the Swagger CLI plugin, which reads
 * DTO properties and their comments so the document describes them without decorators.
 */
export const OPENAPI_WEBPACK_LINES = {
  // laid out as Prettier prints them at the options' indent; each line is indented to it on insert
  entry: "additionalEntryPoints: [\n  { entryName: 'openapi', entryPath: './src/openapi.ts' },\n],",
  tsConfig: "tsConfig: './tsconfig.webpack.json',",
  transformer: "transformers: [\n  {\n    name: '@nestjs/swagger/plugin',\n    options: { introspectComments: true },\n  },\n],",
} as const;
