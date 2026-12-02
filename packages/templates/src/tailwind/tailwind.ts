/** Tailwind CSS v4 for a React (Vite) or Next.js app — the ranges measured on 2026-12-02
 * (tailwindcss 4.3.5 with Vite 8 and Next.js 16.4, postcss 8.5.34). `common` goes in for every
 * app; the framework entry adds its build integration. */
export const TAILWIND_DEPENDENCIES: Readonly<{
  common: Readonly<Record<string, string>>;
  'react-vite': Readonly<Record<string, string>>;
  next: Readonly<Record<string, string>>;
}> = {
  common: { tailwindcss: '^4.3.5' },
  'react-vite': { '@tailwindcss/vite': '^4.3.5' },
  next: { '@tailwindcss/postcss': '^4.3.5', postcss: '^8.5.34' },
};

/** The line that loads Tailwind in the app's stylesheet. */
export const TAILWIND_CSS_IMPORT = '@import "tailwindcss";';

/** Tells Tailwind to also scan `path` (relative to the stylesheet) for class names — the
 * workspace libraries, which its automatic detection doesn't reach from the app. */
export function tailwindSourceLine(path: string): string {
  return `@source "${path}";`;
}

/** The Vite plugin's import and its call in the config's `plugins` array. */
export const TAILWIND_VITE_IMPORT = "import tailwindcss from '@tailwindcss/vite';";
export const TAILWIND_VITE_PLUGIN = 'tailwindcss()';

/** A side-effect import of a stylesheet, as the module that renders the app writes it. */
export function stylesheetImportLine(spec: string): string {
  return `import '${spec}';`;
}
