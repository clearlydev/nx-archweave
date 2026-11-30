import { getProjects, type Tree } from '@nx/devkit';
import { parse } from 'jsonc-parser';
import {
  ESLINT_CONFIG_CANDIDATES,
  lintInputsKeySnippet,
  lintInputsListSnippet,
  lintInputsProjectSnippet,
  lintInputsTargetDefaultsSnippet,
  readTargetDefaults,
  resolveTargetDefaults,
  TOOLKIT_CONFIG_INPUT,
  type ResolvedTargetDefaults,
} from '@nx-archweave/template-engine';
import { applyJsonEdits } from '../shared/json-edit.ts';

const ESLINT_PLUGIN = '@nx/eslint/plugin';
// What Nx runs a lint target @nx/eslint/plugin infers with: targetDefaults["nx:run-commands"]
// comes before targetDefaults.<lint> for it.
const INFERRED_EXECUTOR = 'nx:run-commands';

/** Why init printed the snippet instead of writing nx.json. */
export type LintInputsReason =
  | 'not-first-run'
  | 'no-plugin'
  | 'several-plugins'
  | 'own-targets'
  | 'run-commands-defaults'
  | 'other-key'
  | 'list-defaults'
  | 'unreadable-defaults'
  | 'existing-inputs';

/** What init did about toolkit.config.json in lint's inputs (the FSD rule reads that file, so
 * without it Nx can replay a cached lint result after the fsd policy changes). */
export interface LintInputsOutcome {
  /** 'added': targetDefaults gets ["...", toolkit.config.json] (would get, in a dry run). */
  action: 'added' | 'present' | 'snippet';
  /** The lint target's name: @nx/eslint/plugin's targetName, `lint` by default. */
  target: string;
  reason?: LintInputsReason;
  /** The targetDefaults key Nx applies instead of the target's name (reasons 'run-commands-defaults', 'other-key'). */
  key?: string;
  /** The projects that write their own lint target (reason 'own-targets'). */
  ownTargets?: string[];
  /** What to add by hand (action 'snippet'). */
  snippet?: string[];
  /** The command that checks lint without the cache, per FSD project (action 'snippet'). */
  skipCache?: string[];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * nx.json gets `targetDefaults.<lint>.inputs = ["...", toolkit.config.json]` only when that is
 * safe and expected: init sets the workspace up for the first time, @nx/eslint/plugin infers the
 * lint targets, no project writes its own (there "..." has nothing to keep, and its inputs would
 * become toolkit.config.json alone — a source change would come back from the cache), and
 * the key Nx applies to the lint target is targetDefaults.<lint> without inputs (or none at all:
 * no nx:run-commands key, which comes first for an inferred target, and no glob key that would
 * still win). Otherwise the report gets the snippet that fits.
 */
export function applyLintInputs(
  tree: Tree,
  input: {
    firstRun: boolean;
    fsdProjects: string[];
    dryRun: boolean;
    runNx: string;
  },
): LintInputsOutcome | undefined {
  const raw = tree.read('nx.json', 'utf-8');
  if (raw === null) return undefined;
  const nxJson: unknown = parse(raw, [], { allowTrailingComma: true });
  if (!isObject(nxJson)) return undefined;

  const plugins = Array.isArray(nxJson['plugins']) ? nxJson['plugins'] : [];
  const registrations = plugins.filter((entry) => entry === ESLINT_PLUGIN || (isObject(entry) && entry['plugin'] === ESLINT_PLUGIN));
  const plugin = registrations[0];
  const options = isObject(plugin) && isObject(plugin['options']) ? plugin['options'] : {};
  const target = typeof options['targetName'] === 'string' ? options['targetName'] : 'lint';
  const targetDefaults = isObject(nxJson['targetDefaults']) ? nxJson['targetDefaults'] : {};
  const namedInputs = isObject(nxJson['namedInputs']) ? nxJson['namedInputs'] : {};
  const lintDefaults = readTargetDefaults(targetDefaults, target);

  const carries = (inputs: unknown[]) =>
    inputs.some((entry) => {
      if (entry === TOOLKIT_CONFIG_INPUT) return true;
      const named = typeof entry === 'string' ? namedInputs[entry.replace(/^\^/, '')] : undefined;
      return Array.isArray(named) && named.includes(TOOLKIT_CONFIG_INPUT);
    });

  const projects = getProjects(tree);
  const ownTarget = (name: string) => {
    const project = projects.get(name);
    if (project === undefined) return undefined;
    const written = project.targets?.[target];
    if (isObject(written)) return { file: projectFile(tree, project.root), executor: typeof written.executor === 'string' ? written.executor : undefined, inputs: written.inputs };
    // A package.json script of that name is a target too (Nx runs it with nx:run-script).
    const pkg = readJson(tree, `${prefix(project.root)}package.json`);
    if (isObject(pkg) && isObject(pkg['scripts']) && typeof pkg['scripts'][target] === 'string') {
      return { file: `${prefix(project.root)}package.json`, executor: 'nx:run-script', inputs: undefined };
    }
    return undefined;
  };
  const ownTargets = [...projects.keys()].filter((name) => ownTarget(name) !== undefined).sort();

  // The targetDefaults key Nx applies to each FSD project's lint target. With no FSD project
  // named, an unnamed one stands in: the keys and the entries without a filter still decide.
  const resolveFor = (name: string): ResolvedTargetDefaults => {
    const project = projects.get(name);
    const own = ownTarget(name);
    return resolveTargetDefaults(targetDefaults, target, {
      executor: own === undefined ? INFERRED_EXECUTOR : (own.executor ?? (plugin === undefined ? undefined : INFERRED_EXECUTOR)),
      plugin: own === undefined && plugin !== undefined ? ESLINT_PLUGIN : undefined,
      project: { name, root: project?.root ?? '', tags: project?.tags ?? [] },
    });
  };
  const checked = input.fsdProjects.length > 0 ? input.fsdProjects : [''];
  const resolved = checked.map((name) => ({ name, resolved: resolveFor(name), own: ownTarget(name) }));
  const inputsOf = ({ resolved: r, own }: (typeof resolved)[number]) => (own?.inputs as unknown[] | undefined) ?? (r.kind === 'found' ? r.inputs : undefined);
  const listed = resolved.every((entry) => {
    const inputs = inputsOf(entry);
    return inputs !== undefined && carries(inputs);
  });
  if (listed) return { action: 'present', target };

  // Nx applies one key per target. Another key than the target's name — a glob, or the executor's
  // (nx:run-commands for an inferred target) — would keep applying after init wrote lint's.
  const otherKey = resolved.map((entry) => entry.resolved).find((r): r is Exclude<ResolvedTargetDefaults, { kind: 'none' }> => r.kind !== 'none' && r.key !== target);
  const lintEntry = resolved.map((entry) => entry.resolved).find((r) => r.kind === 'found' && r.key === target);
  const defaultsInputs = lintEntry?.kind === 'found' ? lintEntry.inputs : undefined;

  const reason: LintInputsReason | undefined = !input.firstRun
    ? 'not-first-run'
    : registrations.length === 0
      ? 'no-plugin'
      : registrations.length > 1
        ? 'several-plugins'
        : ownTargets.length > 0
          ? 'own-targets'
          : INFERRED_EXECUTOR in targetDefaults
            ? 'run-commands-defaults'
            : lintDefaults.shape === 'list'
              ? 'list-defaults'
              : lintDefaults.shape === 'other'
                ? 'unreadable-defaults'
                : otherKey !== undefined
                  ? 'other-key'
                  : defaultsInputs !== undefined
                    ? 'existing-inputs'
                    : undefined;

  if (reason === undefined) {
    if (!input.dryRun) tree.write('nx.json', applyJsonEdits(raw, [[['targetDefaults', target, 'inputs'], ['...', TOOLKIT_CONFIG_INPUT]]]));
    return { action: 'added', target };
  }

  const keyed = reason === 'run-commands-defaults' ? INFERRED_EXECUTOR : (otherKey?.key ?? INFERRED_EXECUTOR);
  const keyedInputs = otherKey?.kind === 'found' && otherKey.key === keyed ? otherKey.inputs !== undefined : isObject(targetDefaults[keyed]) && Array.isArray(targetDefaults[keyed]['inputs']);
  const fsdProjects = input.fsdProjects.filter((name) => prefix(projects.get(name)?.root ?? '') !== '');
  const snippet =
    reason === 'existing-inputs'
      ? [`Add "${TOOLKIT_CONFIG_INPUT}" to targetDefaults["${target}"].inputs in nx.json.`]
      : reason === 'run-commands-defaults' || reason === 'other-key'
        ? lintInputsKeySnippet(keyed, target, keyedInputs)
        : plugin !== undefined && ownTargets.length === 0
        ? lintDefaults.shape === 'list'
          ? lintInputsListSnippet(target)
          : lintDefaults.shape === 'other'
            ? [`Replace targetDefaults["${target}"] in nx.json with an object, then:`, ...lintInputsTargetDefaultsSnippet(target)]
            : lintInputsTargetDefaultsSnippet(target)
        : fsdProjects.flatMap((name) => {
            const root = projects.get(name)?.root ?? '';
            const own = ownTarget(name);
            return lintInputsProjectSnippet({
              file: own?.file ?? projectFile(tree, root),
              target,
              ownInputs: own?.inputs !== undefined,
              eslintConfigs: eslintConfigs(tree, root),
            });
          });
  return {
    action: 'snippet',
    target,
    reason,
    ...(reason === 'own-targets' ? { ownTargets } : {}),
    ...(reason === 'run-commands-defaults' || reason === 'other-key' ? { key: keyed } : {}),
    snippet,
    skipCache: fsdProjects.map((name) => `${input.runNx} ${target} ${name} --skip-nx-cache`),
  };
}

function prefix(root: string): string {
  return root === '' || root === '.' ? '' : `${root}/`;
}

function readJson(tree: Tree, path: string): unknown {
  const raw = tree.read(path, 'utf-8');
  return raw === null ? null : parse(raw, [], { allowTrailingComma: true });
}

function projectFile(tree: Tree, root: string): string {
  return tree.exists(`${prefix(root)}project.json`) ? `${prefix(root)}project.json` : `${prefix(root)}package.json`;
}

function eslintConfigs(tree: Tree, root: string): string[] {
  const own = ESLINT_CONFIG_CANDIDATES.find((name) => tree.exists(`${prefix(root)}${name}`));
  const workspace = ESLINT_CONFIG_CANDIDATES.find((name) => tree.exists(name));
  return [...(own === undefined || prefix(root) === '' ? [] : [`{projectRoot}/${own}`]), ...(workspace === undefined ? [] : [`{workspaceRoot}/${workspace}`])];
}
