/** What nx.json's targetDefaults holds for one key. Nx accepts an object, or a list of entries
 * that each apply to the projects their filter picks. */
export type TargetDefaults =
  | { shape: 'absent' }
  | { shape: 'object'; inputs: unknown[] | undefined }
  | { shape: 'list'; entries: { inputs: unknown[] | undefined }[] }
  | { shape: 'other' };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const inputsOf = (value: unknown): unknown[] | undefined => (isObject(value) && Array.isArray(value['inputs']) ? value['inputs'] : undefined);

export function readTargetDefaults(targetDefaults: unknown, key: string): TargetDefaults {
  const value = isObject(targetDefaults) ? targetDefaults[key] : undefined;
  if (value === undefined) return { shape: 'absent' };
  if (Array.isArray(value)) return { shape: 'list', entries: value.map((entry) => ({ inputs: inputsOf(entry) })) };
  if (isObject(value)) return { shape: 'object', inputs: inputsOf(value) };
  return { shape: 'other' };
}

/** The target being resolved, as Nx sees it once the project graph is built. */
export interface TargetDefaultsContext {
  /** The executor the target runs with: nx:run-commands for one @nx/eslint/plugin infers. */
  executor: string | undefined;
  /** The plugin that infers the target; undefined for a target a project file writes. */
  plugin: string | undefined;
  project: { name: string; root: string; tags: string[] };
}

/** What targetDefaults gives a target: one key, the first in Nx's order that applies to it, or
 * 'unknown' when nx.json holds something this reading can't decide. */
export type ResolvedTargetDefaults =
  | { kind: 'none' }
  | { kind: 'found'; key: string; inputs: unknown[] | undefined }
  | { kind: 'unknown'; key: string };

/** true, false, or undefined when the pattern uses glob syntax this reading doesn't follow. */
type Match = boolean | undefined;

/**
 * Nx picks one targetDefaults key per target: the target's executor, then its exact name, then
 * the glob keys that match the name, longest first. A key applies when its object is there, or
 * when one of its list entries' filters picks the target; a list whose filters pick nothing
 * leaves the choice to the next key. Within the chosen list, the entries that apply merge in
 * order, later inputs replacing earlier ones except where they keep them with "...".
 */
export function resolveTargetDefaults(targetDefaults: unknown, targetName: string, ctx: TargetDefaultsContext): ResolvedTargetDefaults {
  if (!isObject(targetDefaults)) return { kind: 'none' };
  for (const key of orderedKeys(targetDefaults, targetName, ctx.executor)) {
    if (key.kind === 'unknown') return { kind: 'unknown', key: key.key };
    const value = targetDefaults[key.key];
    if (isObject(value)) return { kind: 'found', key: key.key, inputs: inputsOf(value) };
    if (!Array.isArray(value)) return { kind: 'unknown', key: key.key };
    let applied = false;
    let inputs: unknown[] | undefined;
    for (const entry of value) {
      if (!isObject(entry)) return { kind: 'unknown', key: key.key };
      const matches = filterMatches(entry['filter'], ctx);
      if (matches === undefined) return { kind: 'unknown', key: key.key };
      if (!matches) continue;
      applied = true;
      const own = inputsOf(entry);
      if (own === undefined) continue;
      const earlier = inputs;
      inputs = earlier !== undefined && own.includes('...') ? own.flatMap((input) => (input === '...' ? earlier : [input])) : own;
    }
    if (applied) return { kind: 'found', key: key.key, inputs };
  }
  return { kind: 'none' };
}

function* orderedKeys(targetDefaults: Json, targetName: string, executor: string | undefined): Generator<{ kind: 'key' | 'unknown'; key: string }> {
  if (executor !== undefined && executor in targetDefaults) yield { kind: 'key', key: executor };
  if (targetName in targetDefaults && targetName !== executor) yield { kind: 'key', key: targetName };
  const globs: string[] = [];
  for (const key of Object.keys(targetDefaults)) {
    if (key === targetName || key === executor || !isGlobPattern(key)) continue;
    const matches = globMatch(key, targetName);
    if (matches === undefined) {
      yield { kind: 'unknown', key };
      return;
    }
    if (matches) globs.push(key);
  }
  for (const key of globs.sort((a, b) => b.length - a.length)) yield { kind: 'key', key };
}

/** Every criterion the filter lists has to agree; no filter applies everywhere. */
function filterMatches(filter: unknown, ctx: TargetDefaultsContext): Match {
  if (filter === undefined) return true;
  if (!isObject(filter)) return undefined;
  const results: Match[] = [];
  if (filter['projects'] !== undefined) {
    results.push(Array.isArray(filter['projects']) ? projectsMatch(filter['projects'].map(String), ctx.project) : undefined);
  }
  if (typeof filter['plugin'] === 'string') results.push(ctx.plugin === undefined ? undefined : filter['plugin'] === ctx.plugin);
  if (typeof filter['executor'] === 'string') results.push(ctx.executor === undefined ? undefined : filter['executor'] === ctx.executor);
  if (results.includes(false)) return false;
  return results.includes(undefined) ? undefined : true;
}

/** Nx's project patterns (names, globs, `tag:`, `directory:`, a leading `!`), matched against the
 * one project the way Nx does when it resolves a filter: with that project alone in view. */
function projectsMatch(patterns: string[], project: TargetDefaultsContext['project']): Match {
  const list = patterns.filter((pattern) => pattern.length > 0);
  if (list.length === 0) return false;
  let selected = list[0]?.startsWith('!') ?? false;
  for (const raw of list) {
    const exclude = raw.startsWith('!');
    const pattern = exclude ? raw.slice(1) : raw;
    if (pattern.startsWith('nx-cloud:')) continue;
    const matches = projectPatternMatch(pattern, project);
    if (matches === undefined) return undefined;
    if (matches) selected = !exclude;
  }
  return selected;
}

function projectPatternMatch(pattern: string, project: TargetDefaultsContext['project']): Match {
  if (pattern === '*' || pattern === project.name) return true;
  const separator = pattern.indexOf(':');
  const type = separator === -1 ? 'unlabeled' : pattern.slice(0, separator);
  const value = ['name', 'tag', 'directory', 'unlabeled'].includes(type) && separator !== -1 ? pattern.slice(separator + 1) : pattern;
  const byName = (): Match =>
    value === project.name
      ? true
      : isGlobPattern(value)
        ? globMatch(value, project.name)
        : new RegExp(`(?<![@a-zA-Z0-9-])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![@a-zA-Z0-9-])`, 'i').test(project.name);
  const byDirectory = (): Match => globMatch(value, project.root);
  switch (separator === -1 || !['name', 'tag', 'directory'].includes(type) ? 'unlabeled' : type) {
    case 'name':
      return byName();
    case 'tag':
      if (project.tags.includes(value)) return true;
      if (!isGlobPattern(value)) return false;
      return anyOf(project.tags.map((tag) => globMatch(value, tag)));
    case 'directory':
      return byDirectory();
    default: {
      const name = byName();
      return name === false ? byDirectory() : name;
    }
  }
}

function anyOf(results: Match[]): Match {
  if (results.includes(true)) return true;
  return results.includes(undefined) ? undefined : false;
}

// The characters Nx treats as making a key or a pattern a glob.
const GLOB_CHARACTERS = new Set(['*', '|', '{', '}', '(', ')', '[']);
function isGlobPattern(pattern: string): boolean {
  return [...pattern].some((character) => GLOB_CHARACTERS.has(character));
}

/** minimatch's `*`, `**`, `?`, `[...]` and `{a,b}`; undefined for the rest (negation, extglobs). */
function globMatch(pattern: string, subject: string): Match {
  if (pattern.startsWith('!') || /[@!?+*]\(/.test(pattern) || pattern.includes('|')) return undefined;
  let source = '';
  let braces = 0;
  for (let index = 0; index < pattern.length; index++) {
    const character = pattern.charAt(index);
    if (character === '\\') {
      const next = pattern[++index];
      if (next === undefined) return undefined;
      source += next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } else if (character === '*') {
      if (pattern[index + 1] === '*') {
        source += '.*';
        index++;
      } else {
        source += '[^/]*';
      }
    } else if (character === '?') {
      source += '[^/]';
    } else if (character === '[') {
      const end = pattern.indexOf(']', index + 2);
      if (end === -1) return undefined;
      const body = pattern.slice(index + 1, end);
      source += `[${body.startsWith('!') ? `^${body.slice(1)}` : body}]`;
      index = end;
    } else if (character === '{') {
      braces++;
      source += '(?:';
    } else if (character === '}' && braces > 0) {
      braces--;
      source += ')';
    } else if (character === ',' && braces > 0) {
      source += '|';
    } else {
      source += character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  if (braces !== 0) return undefined;
  return new RegExp(`^${source}$`).test(subject);
}
