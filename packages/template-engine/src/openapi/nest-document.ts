import { posix } from 'node:path';
import { jsonArrayProperty } from '@nx-archweave/templates';
import { maskComments } from '../backend/eslint-boundaries.ts';
import type { EditResult } from '../tailwind/tailwind-edits.ts';

/** The global prefix a Nest app's main.ts sets, which its openapi.ts has to repeat. `unrecognized`:
 * a call this reader can't follow (an expression, or several calls) — `line` is the first one. */
export type NestGlobalPrefix = { kind: 'prefix'; prefix: string } | { kind: 'none' } | { kind: 'unrecognized'; line: string };

const STRING_LITERAL = /^(['"])([^'"\\]*)\1$/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

const lineAt = (text: string, index: number): string => {
  const start = text.lastIndexOf('\n', index) + 1;
  const end = text.indexOf('\n', index);
  return text.slice(start, end === -1 ? text.length : end).trim();
};

/** Where main.ts imports `AppModule` from (`import { AppModule } from '<specifier>'`, other names
 * beside it allowed), outside comments; null when it is renamed, missing or imported twice — then
 * openapi.ts, which sits beside main.ts, can't import it the same way. */
export function nestAppModuleImport(mainText: string): string | null {
  const masked = maskComments(mainText);
  const imports = [...masked.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2/g)].filter((match) =>
    match[1].split(',').some((name) => name.trim() === 'AppModule'),
  );
  return imports.length === 1 ? imports[0][3] : null;
}

/** Reads `app.setGlobalPrefix(…)` outside comments: a string literal, or a `const` holding one
 * (Nx's template: `const globalPrefix = 'api'`). */
export function nestGlobalPrefix(mainText: string): NestGlobalPrefix {
  const masked = maskComments(mainText);
  const calls = [...masked.matchAll(/\bsetGlobalPrefix\s*\(([^)]*)\)/g)];
  if (calls.length === 0) return { kind: 'none' };
  const unrecognized: NestGlobalPrefix = { kind: 'unrecognized', line: lineAt(mainText, calls[0].index) };
  if (calls.length > 1) return unrecognized;
  const argument = calls[0][1].trim();
  const literal = STRING_LITERAL.exec(argument);
  if (literal !== null) return { kind: 'prefix', prefix: literal[2] };
  if (!IDENTIFIER.test(argument)) return unrecognized;
  const declarations = [...masked.matchAll(new RegExp(`\\bconst\\s+${argument.replace(/\$/g, '\\$')}\\s*=\\s*(['"])([^'"\\\\]*)\\1`, 'g'))];
  return declarations.length === 1 ? { kind: 'prefix', prefix: declarations[0][2] } : unrecognized;
}

/** The three lines that go into the `NxAppWebpackPlugin` options (from @nx-archweave/templates). */
export interface OpenApiWebpackLines {
  entry: string;
  tsConfig: string;
  transformer: string;
}

/** The index just past the brace that closes the one opened at `open`. */
function closingBrace(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === '{') depth++;
    else if (text[index] === '}' && --depth === 0) return index + 1;
  }
  return -1;
}

/** Where each line of `body` that matches the whole-line `pattern` starts in the text (`body` starts at `at`). */
function matchingLines(body: string, at: number, pattern: RegExp): number[] {
  return [...body.matchAll(pattern)].map((match) => at + match.index);
}

/**
 * Builds `src/openapi.ts` next to `main.ts` in a Nest app's webpack.config.js, with the Swagger
 * plugin and webpack's own tsconfig. Only Nx's shape is edited: exactly one `NxAppWebpackPlugin`
 * call whose options have one `main:` line, `tsConfig: './tsconfig.app.json'`, no
 * `additionalEntryPoints` or `transformers` yet, a trailing comma on the last option and the
 * closing brace on its own line. Anything else is left to the user with the lines to add.
 */
export function wireOpenApiWebpack(text: string, lines: OpenApiWebpackLines): EditResult {
  const masked = maskComments(text);
  const calls = [...masked.matchAll(/\bnew\s+NxAppWebpackPlugin\s*\(\s*\{/g)];
  if (calls.length === 0) return { status: 'unrecognized', reason: 'no-nx-webpack-plugin' };
  if (calls.length > 1) return { status: 'unrecognized', reason: 'several-nx-webpack-plugins' };
  const open = calls[0].index + calls[0][0].length - 1;
  const close = closingBrace(masked, open);
  if (close === -1) return { status: 'unrecognized', reason: 'options-shape' };
  const body = masked.slice(open, close);

  if (body.includes("entryName: 'openapi'") && body.includes('./tsconfig.webpack.json') && body.includes('@nestjs/swagger/plugin')) {
    return { status: 'already-applied' };
  }
  if (/\b(?:additionalEntryPoints|transformers)\s*:/.test(body)) return { status: 'unrecognized', reason: 'options-already-set' };

  const mains = matchingLines(body, open, /^[ \t]*main\s*:[^\n]*,[ \t]*\r?$/gm);
  if (mains.length !== 1) return { status: 'unrecognized', reason: 'main-shape' };
  const tsConfigs = matchingLines(body, open, /^[ \t]*tsConfig\s*:\s*(['"])\.\/tsconfig\.app\.json\1\s*,[ \t]*\r?$/gm);
  if (tsConfigs.length !== 1) return { status: 'unrecognized', reason: 'tsconfig-shape' };
  const lastCode = masked.slice(open + 1, close - 1).trimEnd();
  if (!lastCode.endsWith(',')) return { status: 'unrecognized', reason: 'no-trailing-comma' };
  const closingLine = masked.lastIndexOf('\n', close - 1) + 1;
  if (masked.slice(closingLine, close - 1).trim() !== '') return { status: 'unrecognized', reason: 'options-shape' };

  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const mainStart = mains[0];
  const indent = /^[ \t]*/.exec(text.slice(mainStart))?.[0] ?? '';
  const mainEnd = text.indexOf('\n', mainStart) + 1;
  const tsConfigStart = tsConfigs[0];
  const tsConfigEnd = text.indexOf('\n', tsConfigStart) + 1;

  // an option may span several lines: each one goes in at the options' indent
  const block = (option: string): string => option.split('\n').map((line) => `${indent}${line}${eol}`).join('');
  // applied from the end of the text backwards, so earlier offsets stay valid
  const edits = [
    { at: closingLine, remove: 0, insert: block(lines.transformer) },
    { at: tsConfigStart, remove: tsConfigEnd - tsConfigStart, insert: block(lines.tsConfig) },
    { at: mainEnd, remove: 0, insert: block(lines.entry) },
  ].sort((a, b) => b.at - a.at);
  let result = text;
  for (const edit of edits) result = result.slice(0, edit.at) + edit.insert + result.slice(edit.at + edit.remove);
  return { status: 'applied', text: result };
}

/** What TypeScript reads when a tsconfig sets no include, or no exclude (with the outDir and
 * declarationDir that tsconfig sets). */
const TS_DEFAULT_INCLUDE = ['**/*'];
const TS_DEFAULT_EXCLUDE = ['node_modules', 'bower_components', 'jspm_packages'];

const stringList = (value: unknown): string[] | null => (Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : null);

/**
 * The `rootDir`, `include` and `exclude` of a Nest app's tsconfig.webpack.json, relative to the app.
 * With the Swagger plugin, Nx's webpack build compiles the whole program, and TypeScript doesn't
 * emit a file it reached through node_modules — which is how the api reaches shared-types, a
 * workspace package — so the build fails on the first value the api imports from it. Listed in
 * `include`, shared-types' sources are the api's own files and get emitted. Its generated.ts (which
 * generate-api writes after this build, and the api never imports) and its tests stay out. An
 * include and an exclude replace tsconfig.app.json's, so both are repeated first (TypeScript's
 * defaults when it has none, its outDir and declarationDir included). `rootDir` is the workspace root, as Nx's build already sets it.
 * `includeProperty` and `excludeProperty` are those two lines as Prettier prints them, the last
 * properties of the file.
 */
export function nestWebpackTsconfig(options: { apiRoot: string; sharedTypesRoot: string; appTsconfig: unknown }): {
  rootDir: string;
  include: string[];
  exclude: string[];
  includeProperty: string;
  excludeProperty: string;
} {
  const app = typeof options.appTsconfig === 'object' && options.appTsconfig !== null ? (options.appTsconfig as Record<string, unknown>) : {};
  const sharedTypesSrc = posix.join(posix.relative(options.apiRoot, options.sharedTypesRoot) || '.', 'src');
  const include = [...(stringList(app['include']) ?? TS_DEFAULT_INCLUDE), `${sharedTypesSrc}/**/*.ts`];
  const compilerOptions = typeof app['compilerOptions'] === 'object' && app['compilerOptions'] !== null ? (app['compilerOptions'] as Record<string, unknown>) : {};
  const outputDirs = [compilerOptions['outDir'], compilerOptions['declarationDir']].filter((dir): dir is string => typeof dir === 'string' && dir !== '');
  const exclude = [
    ...(stringList(app['exclude']) ?? [...TS_DEFAULT_EXCLUDE, ...outputDirs]),
    `${sharedTypesSrc}/generated.ts`,
    `${sharedTypesSrc}/**/*.spec.ts`,
    `${sharedTypesSrc}/**/*.test.ts`,
  ];
  return {
    rootDir: posix.relative(options.apiRoot, '.') || '.',
    include,
    exclude,
    includeProperty: jsonArrayProperty('  ', 'include', include, true),
    excludeProperty: jsonArrayProperty('  ', 'exclude', exclude, false),
  };
}
