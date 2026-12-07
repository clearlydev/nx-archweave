/** A `no-restricted-imports` entry for the api's ESLint config, and the import it restricts. */
export interface ApiLintRule {
  importName: string;
  lines: string[];
}

/**
 * Keeps the api off `<pkg>/generated`: those types are built from the api's own document after the
 * api builds, so using them in the api breaks one run late or blocks the build. The lines are one
 * flat-config object, written into the api's config (in its quote) or shown in the report.
 */
export function apiLintRule(sharedTypesPackage: string, quote: "'" | '"' = "'"): ApiLintRule {
  const importName = `${sharedTypesPackage}/generated`;
  const message = `Use this app's own DTOs: ${importName} is built from this app's document, after the app builds. Stuck on a type that doesn't exist yet? Remove the use, build, then put it back.`;
  const q = (value: string): string => `${quote}${value}${quote}`;
  return {
    importName,
    lines: [
      '{',
      `  files: [${q('**/*.ts')}],`,
      '  rules: {',
      `    ${q('no-restricted-imports')}: [`,
      `      ${q('error')},`,
      '      {',
      '        paths: [',
      '          {',
      `            name: ${q(importName)},`,
      // longer than any printWidth-80 line, so Prettier's default puts it below its key; it holds
      // apostrophes, so Prettier keeps it double-quoted in either quote style
      '            message:',
      `              ${JSON.stringify(message)},`,
      '          },',
      '        ],',
      '      },',
      '    ],',
      '  },',
      '}',
    ],
  };
}

/** The report's lines when the api's ESLint config isn't the one Nx writes. */
export function apiLintReportLines(sharedTypesPackage: string, configPath: string): string[] {
  return [`Add this object to the config array in ${configPath}, so the api keeps using its own DTOs:`, ...apiLintRule(sharedTypesPackage).lines];
}
