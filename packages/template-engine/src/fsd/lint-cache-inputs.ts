/** The input that makes Nx re-run lint after toolkit.config.json (the FSD policy) changes. */
export const TOOLKIT_CONFIG_INPUT = '{workspaceRoot}/toolkit.config.json';

/** "..." in targetDefaults inputs needs Nx 23 or later: Nx 22 keeps it as a literal input, and lint
 * stops. The snippets that suggest it say so. */
const SPREAD_INPUT_NX_NOTE = '(Nx 23+)';

/** For a workspace whose lint targets @nx/eslint/plugin infers, every one of them: "..." keeps
 * the inferred inputs and adds the policy file after them. */
export function lintInputsTargetDefaultsSnippet(target: string): string[] {
  return [
    `Add to nx.json ${SPREAD_INPUT_NX_NOTE}:`,
    `  "targetDefaults": { "${target}": { "inputs": ["...", "${TOOLKIT_CONFIG_INPUT}"] } }`,
    'Keep "...": it stands for the inputs @nx/eslint/plugin infers (the sources, the ESLint config). Without it',
    'they are dropped, and lint is served from the cache after a source change.',
  ];
}

/** For a workspace whose lint targets @nx/eslint/plugin infers, when targetDefaults lists the
 * lint target as filtered entries: the input goes into each entry that covers an FSD project. */
export function lintInputsListSnippet(target: string): string[] {
  return [
    `targetDefaults.${target} in nx.json is a list of entries, each for the projects its filter picks. Add`,
    `"${TOOLKIT_CONFIG_INPUT}" to every entry that covers an FSD project:`,
    `  an entry with inputs: add it to its "inputs"`,
    `  an entry without inputs ${SPREAD_INPUT_NX_NOTE}: "inputs": ["...", "${TOOLKIT_CONFIG_INPUT}"]`,
    'Keep "...": it stands for the inputs @nx/eslint/plugin infers (the sources, the ESLint config). Without it',
    'they are dropped, and lint is served from the cache after a source change. A lint target written in a',
    'project file keeps only what targetDefaults lists ("..." has nothing to keep there): give it its own inputs.',
  ];
}

/** For a workspace where some project writes its own lint target: targetDefaults would leave that
 * target with the policy file alone ("..." has nothing to keep there), so each FSD project gets
 * its inputs written out in full. */
export function lintInputsProjectSnippet(input: { file: string; target: string; ownInputs: boolean; eslintConfigs: string[] }): string[] {
  if (input.ownInputs) return [`Add "${TOOLKIT_CONFIG_INPUT}" to the inputs of the ${input.target} target in ${input.file}.`];
  const inputs = ['"default"', '"^default"', ...input.eslintConfigs.map((name) => `"${name}"`), `"${TOOLKIT_CONFIG_INPUT}"`, '{ "externalDependencies": ["eslint"] }'];
  return [
    `Add to the ${input.target} target in ${input.file} (not to targetDefaults: a lint target written in a project file`,
    'keeps only what targetDefaults lists, so its own files would drop out):',
    `  "inputs": [${inputs.join(', ')}]`,
  ];
}

/** When Nx gives the lint target another targetDefaults key than its own name (the executor's
 * key, nx:run-commands for an inferred target, or a glob): Nx applies that one key alone, so the
 * input goes there. */
export function lintInputsKeySnippet(key: string, target: string, hasInputs: boolean): string[] {
  return [
    `targetDefaults["${key}"] in nx.json is the entry Nx applies to the ${target} target (it comes before targetDefaults.${target},`,
    'and Nx applies one entry only). Add the input there:',
    hasInputs ? `  add "${TOOLKIT_CONFIG_INPUT}" to its "inputs"` : `  "inputs": ["...", "${TOOLKIT_CONFIG_INPUT}"] ${SPREAD_INPUT_NX_NOTE}`,
  ];
}
