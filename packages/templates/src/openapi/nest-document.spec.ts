import { OPENAPI_WEBPACK_LINES } from './nest-document.ts';

describe('Nest OpenAPI webpack lines', () => {
  it('OPENAPI_WEBPACK_LINES names the openapi entry, the webpack tsconfig and the Swagger plugin', () => {
    expect(OPENAPI_WEBPACK_LINES).toEqual({
      // as Prettier prints them inside NxAppWebpackPlugin's options: wireOpenApiWebpack indents each line,
      // and template-engine's nest-document.spec checks this layout with Prettier
      entry: "additionalEntryPoints: [\n  { entryName: 'openapi', entryPath: './src/openapi.ts' },\n],",
      tsConfig: "tsConfig: './tsconfig.webpack.json',",
      transformer: "transformers: [\n  {\n    name: '@nestjs/swagger/plugin',\n    options: { introspectComments: true },\n  },\n],",
    });
  });
});
