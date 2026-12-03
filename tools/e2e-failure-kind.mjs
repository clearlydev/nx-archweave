// Whose failure an e2e-create step is: "upstream" (create-nx-workspace, Nx's generators and
// plugins, the workspace's own dependency install) or "ours" (everything else).

/** Plan steps whose commands belong to the upstream ecosystem, not to us: create-nx-workspace
 * and Nx's generators and plugins. The install steps after our generators are ours: the CLI
 * picks their arguments. */
export const UPSTREAM_PLAN_STEPS = [
  'create-workspace',
  'add-react-plugin',
  'create-web-app',
  'install-backend-plugin',
  'create-api-app',
  'add-storybook-plugin',
  'configure-storybook',
];

/**
 * `kind` is what the caller already knows (most steps are ours). An outdated lockfile is ours
 * wherever it shows up: one of our steps left package.json ahead of the lockfile, and pnpm
 * freezes it under CI=true — even an Nx step, since pnpm installs before running a command.
 * create's failures are classified by the plan step that stopped; anything before its plan
 * print is ours (the tarball or bin not starting, a question asked without a terminal, the
 * wrong package manager picked).
 */
export function failureKind(step, output = '', kind = 'ours') {
  if (output.includes('ERR_PNPM_OUTDATED_LOCKFILE')) return 'ours';
  if (step === 'create workspace' && output.includes('create-nx-archweave will run')) {
    const stopped = /stopped: step "([^"]+)"/.exec(output);
    return !stopped || UPSTREAM_PLAN_STEPS.includes(stopped[1]) ? 'upstream' : 'ours';
  }
  if (step === 'workspace install') return 'upstream'; // the workspace's own dep tree
  return kind;
}
