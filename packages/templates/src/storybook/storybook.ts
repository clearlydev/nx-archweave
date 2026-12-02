/** The ESLint plugin add-storybook adds, at the range the workspace's `storybook` has. */
export const STORYBOOK_ESLINT_PLUGIN = 'eslint-plugin-storybook';

/** The three lines that make an app's ESLint config Storybook-aware. */
export const STORYBOOK_ESLINT_IMPORT = "import storybook from 'eslint-plugin-storybook';";
export const STORYBOOK_ESLINT_IGNORE = "{ ignores: ['storybook-static'] },";
export const STORYBOOK_ESLINT_SPREAD = "...storybook.configs['flat/recommended'],";

/** Why the ignore line is needed, shown next to it when it is left to the user. */
export const STORYBOOK_IGNORE_REASON =
  "build-storybook writes storybook-static/ inside the app, and ESLint doesn't read .gitignore, so lint fails on the bundle without this";

/** A library Storybook's own Tailwind stylesheet (`.storybook/tailwind.css`), as its preview
 * imports it. */
export const STORYBOOK_TAILWIND_CSS = './tailwind.css';

/** Where the Tailwind Vite plugin goes in a library's `.storybook/main`, shown when the edit is
 * left to the user. */
export const STORYBOOK_VITE_PLUGIN_TARGET = "viteFinal's plugins, after react()";
/** Where the plugin goes in the Vite config a library's Storybook loads through
 * `viteConfigPath` (Nx's setup for a library built with Vite). */
export const STORYBOOK_VITE_CONFIG_PLUGIN_TARGET = 'its plugins array, right after react()';
/** Where the plugin goes when `.storybook/main` has neither `viteFinal` nor `viteConfigPath`. */
export const STORYBOOK_UNKNOWN_VITE_TARGET = 'the plugins of the Vite config this Storybook uses';

/** `@vitejs/plugin-react` for a library Storybook whose setup imports it without adding it: the
 * 5.x line works with the Vite Nx installs there (6.x needs Vite 8). */
export const STORYBOOK_PLUGIN_REACT = '@vitejs/plugin-react';
export const STORYBOOK_PLUGIN_REACT_RANGE = '^5.2.0';
