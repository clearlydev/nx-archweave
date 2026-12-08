/** toolkit.config.json's `api`: the folder of the api app add-backend wired (`{ "root": "apps/api" }`),
 * so add-backend and add-openapi find it whatever the folder is called. */
export type ApiRecord =
  | { kind: 'none' }
  | { kind: 'root'; root: string }
  /** Not `{ "root": <a folder inside the workspace> }`. */
  | { kind: 'invalid' };

/** A folder below the workspace root, written the way Nx writes project roots: relative, `/`
 * between segments, none of them empty, `.` or `..`. */
export function isWorkspaceFolder(path: string): boolean {
  if (path === '' || path.startsWith('/') || /^[a-z]:/i.test(path) || path.includes('\\')) return false;
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

export function readApiRecord(config: Record<string, unknown> | null): ApiRecord {
  if (config === null || !('api' in config)) return { kind: 'none' };
  const section = config['api'];
  const root = typeof section === 'object' && section !== null && !Array.isArray(section) ? (section as Record<string, unknown>)['root'] : undefined;
  if (typeof root !== 'string') return { kind: 'invalid' };
  const folder = root.replace(/^\.\//, '').replace(/\/+$/, '');
  return isWorkspaceFolder(folder) ? { kind: 'root', root: folder } : { kind: 'invalid' };
}

/** The edit that records `root`: only `api.root` where `api` is an object, else the whole section. */
export function apiRecordEdit(config: Record<string, unknown> | null, root: string): [string[], unknown] {
  const section = config?.['api'];
  return typeof section === 'object' && section !== null && !Array.isArray(section) ? [['api', 'root'], root] : [['api'], { root }];
}
