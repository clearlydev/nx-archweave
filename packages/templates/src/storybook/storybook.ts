/** The ESLint plugin add-storybook adds, at the range the workspace's `storybook` has. */
export const STORYBOOK_ESLINT_PLUGIN = 'eslint-plugin-storybook';

/** The three lines that make an app's ESLint config Storybook-aware. */
export const STORYBOOK_ESLINT_IMPORT = "import storybook from 'eslint-plugin-storybook';";
export const STORYBOOK_ESLINT_IGNORE = "{ ignores: ['storybook-static'] },";
export const STORYBOOK_ESLINT_SPREAD = "...storybook.configs['flat/recommended'],";

/** Why the ignore line is needed, shown next to it when it is left to the user. */
export const STORYBOOK_IGNORE_REASON =
  "build-storybook writes storybook-static/ inside the app, and ESLint doesn't read .gitignore, so lint fails on the bundle without this";
