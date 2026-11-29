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
