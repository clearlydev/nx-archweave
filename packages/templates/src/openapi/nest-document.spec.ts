import { jsonArrayProperty, OPENAPI_WEBPACK_LINES } from './nest-document.ts';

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

describe('jsonArrayProperty', () => {
  it('keeps an array on its key line while the line fits in 80 columns, comma included', () => {
    expect(jsonArrayProperty('  ', 'include', ['src/**/*.ts', '../../libs/shared-types/src/**/*.ts'], true)).toBe('  "include": ["src/**/*.ts", "../../libs/shared-types/src/**/*.ts"],');
    // measured with Prettier: 80 columns with the comma stay on one line, 81 break
    const fits = `  "k": ["${'x'.repeat(68)}"],`;
    expect(fits).toHaveLength(80);
    expect(jsonArrayProperty('  ', 'k', ['x'.repeat(68)], true)).toBe(fits);
    expect(jsonArrayProperty('  ', 'k', ['x'.repeat(69)], false)).toBe(`  "k": ["${'x'.repeat(69)}"]`);
    expect(jsonArrayProperty('  ', 'k', ['x'.repeat(69)], true)).toBe(`  "k": [\n    "${'x'.repeat(69)}"\n  ],`);
  });

  it('puts one item a line, two deeper, when it does not fit', () => {
    expect(jsonArrayProperty('  ', 'k', ['x'.repeat(70)], true)).toBe(`  "k": [\n    "${'x'.repeat(70)}"\n  ],`);
    expect(jsonArrayProperty('  ', 'exclude', ['dist', 'y'.repeat(80)], false)).toBe(`  "exclude": [\n    "dist",\n    "${'y'.repeat(80)}"\n  ]`);
  });

  it('writes an empty array and escapes items as JSON', () => {
    expect(jsonArrayProperty('  ', 'k', [], false)).toBe('  "k": []');
    expect(jsonArrayProperty('  ', 'k', ['a"b'], false)).toBe('  "k": ["a\\"b"]');
  });
});
