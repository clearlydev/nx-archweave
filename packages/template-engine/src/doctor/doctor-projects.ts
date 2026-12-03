/** A project as doctor sees it, read from the workspace's Nx configuration by the caller.
 * Without a list, the checks fall back to scanning the conventional `apps/` and `libs/`
 * folders (the layout nx-archweave's own workspaces have). */
export interface DoctorProject {
  name: string;
  /** Relative to the workspace root; `.` for a project at the root. */
  root: string;
  /** Where the code (and FSD layers) live, relative to the workspace root. */
  sourceRoot: string;
  tags: string[];
  /** false for a project whose source holds no FSD layers by design (a backend, an e2e project):
   * the FSD-like check skips it. Unset means scan it, as for every project before. */
  fsdScan?: boolean;
  /** The project's package.json `name`, when it has one. */
  packageName?: string;
  /** The names in the project's package.json dependencies and devDependencies. */
  dependencies?: string[];
  /** Nx's project type, declared or inferred; unset reads as an application. */
  projectType?: 'application' | 'library';
}

export function projectPrefix(root: string): string {
  return root === '' || root === '.' ? '' : `${root}/`;
}
