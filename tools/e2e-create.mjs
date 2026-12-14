#!/usr/bin/env node
// Release-gate E2E for the create flow: packs both packages, runs the CLI from the
// tarball and checks the generated workspace end to end.
//
//   node tools/e2e-create.mjs --pm=pnpm
//   node tools/e2e-create.mjs --pm=npm
//   node tools/e2e-create.mjs --pm=yarn [--frontend=next]   (the yarn on PATH decides the flavor)
//   node tools/e2e-create.mjs --pm=pnpm --frontend=next --backend=nest
//   node tools/e2e-create.mjs --pm=npm --backend=nest   (react-vite × nest)
//   node tools/e2e-create.mjs --pm=pnpm --frontend=none --backend=express   (backend-only)
//   node tools/e2e-create.mjs --pm=pnpm --openapi-file   (add-openapi --input=file on react-vite × express)
//   node tools/e2e-create.mjs --pm=bun
//   node tools/e2e-create.mjs --pm=pnpm --review   (AI PR review on, without a secret)
//   node tools/e2e-create.mjs --pm=pnpm --preset=solo   (the solo alias; default quick-start)
//   node tools/e2e-create.mjs --pm=pnpm --tailwind   (create --tailwind, with a library)
//   node tools/e2e-create.mjs --pm=pnpm --steiger   (create --steiger; without it, add-fsd-lite --steiger by hand)
//   node tools/e2e-create.mjs --pm=pnpm --storybook --tailwind   (create --storybook --tailwind)
//   node tools/e2e-create.mjs --pm=pnpm --storybook --tailwind --tools-by-hand
//       (create without either; then Nx's Storybook setup, add-storybook, and add-tailwind last,
//       which puts the Tailwind import into the Storybook preview itself)
//
// Every failure exits 1. The first line says whose failure it is: "upstream" for
// create-nx-workspace itself, @nx/* installs, the official generators and the workspace's own
// dependency install; "ours" for everything else (pack, CLI start-up before its plan print,
// wiring markers, registration, build/lint/typecheck/test, the doctor gate).
//
// Packs both publishable packages (prepack bundles them), launches the packed
// CLI the way a user does (`npm exec` / `pnpm dlx` / `yarn dlx` / `bunx`; only yarn
// classic, which has no dlx, passes --package-manager),
// creates a real workspace with the real create-nx-workspace and Nx generators, and asserts the wiring that
// the product promises:
//   1. the CLI takes the launching package manager, exits 0, and the
//      add-backend report shows the deny-rule wiring
//   2. libs/shared-types is registered (pnpm-workspace.yaml / workspaces field), and with a
//      workspace link the frontend app and the api declare it (`workspace:*`, `*` on npm and
//      yarn 1) and its entry re-exports without relative paths; a value and a type imported from
//      it build, typecheck and test (Next.js too), and a frontend import of a scope:backend library
//      fails lint
//   3. the generated workspace installs, `nx run-many -t build,lint` is green, then `-t typecheck,test`
//      (bun × next skips the web app's test, a known Nx issue)
//   4. `doctor --json --quiet` reports safe or manual-review-required (safe only with --review)
//   5. the AI PR review workflow is generated with --review, and absent without it (the
//      CLI's default)
//   6. with --tailwind: add-tailwind (through create's init, or by hand with --tools-by-hand)
//      wires the web app, a second run changes nothing, the built
//      CSS carries a class from the app's shared/ui and one from a library in libs/, and doctor's
//      tailwind-setup check passes
//   7. with --storybook: Nx's Storybook setup and add-storybook --example --applyEslint (create's
//      steps, or by hand with --tools-by-hand), a second
//      run changes nothing, build-storybook finds the shared/ui story (and, with --tailwind, the
//      Storybook bundle carries the app's Tailwind class), lint ignores storybook-static, and
//      doctor's storybook-setup check passes. With --tailwind too, the same for the library in
//      libs/: Nx's react-vite setup, add-storybook --project=<lib> --tailwind, its story in the
//      build and the library's Tailwind class in its Storybook bundle
//   8. with a frontend app: the eslint.config.mjs that carries the FSD rule passes the workspace's
//      own `prettier --check` as create left it, and steiger's fsd-check reports 0 errors on the
//      scaffolded slices. With
//      --steiger, create sets it up (init --steiger, then create's install) and names fsd-check in
//      its next steps; without it, add-fsd-lite --steiger and an install run after create
//
// Read-only toward the repo; everything happens in a temp directory.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAgentRulesFile } from './e2e-agent-rules.mjs';
import { prettierCheck } from './e2e-prettier.mjs';
import { failureKind } from './e2e-failure-kind.mjs';
import { steigerReport } from './e2e-steiger.mjs';
import { createStepLog, workspaceEslintVersion } from './e2e-steps.mjs';
import { checkBoundaryViolation, checkSharedTypesDependency, checkSharedTypesEntry, plantSharedTypesImports, setUpBoundaryProbe, workspaceDependencySpec } from './e2e-shared-types-probes.mjs';
import { checkOpenApiWiring, generatedDigest, installCommandFrom, plantOpenApiClient, wrapQueryProvider } from './e2e-openapi-probes.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const extraArgs = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--pm=') && !a.startsWith('--frontend=') && !a.startsWith('--backend=') && !a.startsWith('--preset=') && a !== '--review' && a !== '--tailwind' && a !== '--storybook' && a !== '--tools-by-hand' && a !== '--openapi-file' && a !== '--steiger');
if (extraArgs.length > 0) {
  console.error(`e2e-create: unknown arguments: ${extraArgs.join(' ')} (accepted: --pm=pnpm|npm|yarn|bun, --frontend=react-vite|next|none, --backend=express|nest|none, --preset=quick-start|solo, --review, --tailwind, --storybook, --tools-by-hand, --openapi-file, --steiger)`);
  process.exit(2);
}
// --review turns AI PR review on, as a user would; no secret is set, so the workflow is only
// generated, never run.
const review = process.argv.includes('--review');
// --tailwind: Tailwind CSS v4 for the web app; --storybook: Storybook for it. Both go to create
// as its own flags (init runs add-tailwind; create runs Nx's Storybook setup and add-storybook).
// With --tools-by-hand, create gets neither, and they run after it the way a user adds them to a
// workspace: Nx's Storybook setup and add-storybook first, add-tailwind last — the order where
// add-tailwind, finding the Storybook record, puts the Tailwind import into the preview itself.
const tailwind = process.argv.includes('--tailwind');
const storybook = process.argv.includes('--storybook');
const toolsByHand = process.argv.includes('--tools-by-hand');
// --steiger: create sets steiger up (init --steiger and create's install); without it, the steiger
// check below sets it up by hand with add-fsd-lite --steiger, the way a user adds it later.
const steigerByCreate = process.argv.includes('--steiger');
// add-openapi --input=file with tools/fixtures/openapi/posts.json (nightly and legs=all only)
const openApiFile = process.argv.includes('--openapi-file');
if (toolsByHand && !tailwind && !storybook) {
  console.error('e2e-create: --tools-by-hand needs --tailwind or --storybook');
  process.exit(2);
}
/** A Storybook preview import line from a generator report: `<app>/.storybook/preview.ts: updated`. */
const PREVIEW_UPDATED = /\.storybook\/preview\.\w+: updated$/m;
// quick-start is what a new user gets; --preset=solo checks the alias (the CLI says so and
// passes quick-start on). team turns review on, which the review-workflow check below
// does not expect without --review.
const presetArg = process.argv.find((a) => a.startsWith('--preset='));
const preset = presetArg ? presetArg.slice('--preset='.length) : 'quick-start';
if (preset !== 'quick-start' && preset !== 'solo') {
  console.error(`e2e-create: unsupported --preset "${preset}" (quick-start|solo)`);
  process.exit(2);
}
const pmArg = process.argv.find((a) => a.startsWith('--pm='));
const pm = pmArg ? pmArg.slice('--pm='.length) : 'pnpm';
if (pm !== 'pnpm' && pm !== 'npm' && pm !== 'yarn' && pm !== 'bun') {
  console.error(`e2e-create: unsupported --pm "${pm}" (pnpm|npm|yarn|bun)`);
  process.exit(2);
}
// react-vite (default) is the full fullstack flow with the express backend. next
// defaults to no backend — creation, build/lint and doctor only;
// --backend=express|nest wires one there too (both frontends build apps/web).
const frontendArg = process.argv.find((a) => a.startsWith('--frontend='));
const frontend = frontendArg ? frontendArg.slice('--frontend='.length) : 'react-vite';
if (frontend !== 'react-vite' && frontend !== 'next' && frontend !== 'none') {
  console.error(`e2e-create: unsupported --frontend "${frontend}" (react-vite|next|none)`);
  process.exit(2);
}
const backendArg = process.argv.find((a) => a.startsWith('--backend='));
// none (backend-only) needs a backend; express unless --backend says otherwise
const backend = backendArg ? backendArg.slice('--backend='.length) : frontend === 'next' ? 'none' : 'express';
if (!['express', 'nest', 'none'].includes(backend)) {
  console.error(`e2e-create: unsupported --backend "${backend}" (express|nest|none)`);
  process.exit(2);
}
if ((tailwind || storybook || steigerByCreate) && frontend === 'none') {
  console.error('e2e-create: --tailwind, --storybook and --steiger need a frontend app');
  process.exit(2);
}
if (frontend === 'none' && backend === 'none') {
  console.error('e2e-create: --frontend=none is a backend-only workspace — pass --backend=express|nest');
  process.exit(2);
}

const MAX_BUFFER = 64 * 1024 * 1024;
const stepLog = createStepLog();
const steps = stepLog.names;
function fail(step, detail, output, givenKind = 'ours') {
  // whose failure it is: e2e-failure-kind.mjs (by the plan step that stopped, and an outdated
  // lockfile is always ours)
  const kind = failureKind(step, output ?? '', givenKind);
  console.error(`\ne2e-create FAILED at: ${step} (${kind === 'upstream' ? 'upstream: create-nx-workspace, Nx generators or the workspace install' : 'ours'})`);
  if (detail) console.error(`  ${detail}`);
  if (output) console.error(`\n--- captured output (tail) ---\n${output.slice(-4000)}`);
  console.error(`\ncompleted steps: ${steps.join(' → ') || '(none)'}`);
  if (steps.length > 0) console.error(`\ntimings of the completed steps:\n${stepLog.timings()}`);
  process.exit(1);
}
// npm, pnpm, yarn and bun are .cmd shims on Windows, which Node cannot start without a
// shell. Node joins shell arguments unquoted, so on Windows an argument with a space (a
// temp path under a user directory with one) is quoted here; the arguments are this
// script's own flags and paths (the CLI itself escapes fully — spawnable-command.ts).
const SHELL = process.platform === 'win32';
const shellArgs = (args) => (SHELL ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args);

function run(step, command, args, options = {}) {
  const result = spawnSync(command, shellArgs(args), { encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL, ...options });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0) fail(step, `${command} ${args.join(' ')} → exit ${result.status}`, output);
  stepLog.record(step);
  // stdout alone matters for pipe consumers (the doctor gate); combined is for markers.
  return { output, stdout: result.stdout ?? '' };
}

// The real long path: Windows runners' TEMP is an 8.3 short name (C:\Users\RUNNER~1\…), and bun
// computes its workspace symlinks against the long one, producing paths that do not exist.
const work = realpathSync.native(mkdtempSync(join(tmpdir(), `e2e-create-${pm}-`)));
console.log(`e2e-create (${pm}) — working in ${work}`);
process.on('exit', (code) => {
  if (code === 0) rmSync(work, { recursive: true, force: true });
  else console.error(`(left in place for inspection: ${work})`);
});

// 1. pack both packages (prepack runs the nx bundle)
const packDir = join(work, 'pack');
mkdirSync(packDir, { recursive: true });
for (const dir of ['packages/nx-plugin', 'packages/create-nx-archweave']) {
  run(`pack ${dir}`, 'npm', ['pack', '--pack-destination', packDir], { cwd: join(repoRoot, dir) });
}
const tarballs = readdirSync(packDir);
const pluginTgz = tarballs.find((f) => f.startsWith('clearlydev-nx-archweave-'));
const cliTgz = tarballs.find((f) => f.startsWith('create-nx-archweave-'));
if (!pluginTgz || !cliTgz) fail('locate tarballs', `found: ${tarballs.join(', ')}`);

// 2–3. run the real create flow, launched the way a user launches it — `npm exec` /
// `pnpm dlx` / `yarn dlx` / `bunx` on the packed CLI — and WITHOUT --package-manager: the CLI must
// take the manager that launched it (stdin is not a TTY here, so nothing is asked). The
// npm leg uses `--package=`, which also exports npm_config_package to the CLI: its own
// `npx create-nx-workspace` step must not pick that up. Only yarn classic (no dlx) and yarn on
// Windows name their manager.
const demo = 'e2e-demo';
const withBackend = backend !== 'none';
// yarn reads a Windows absolute path (C:\…\x.tgz) as a package name and asks the registry for
// it. On Windows the yarn leg passes the plugin tarball relative to the workspace, where the
// CLI's `yarn add` runs, and launches the CLI through `npm exec` (yarn dlx resolves relative
// paths inside its own temp project).
const yarnOnWindows = pm === 'yarn' && SHELL;
const pluginSource = yarnOnWindows ? `../pack/${pluginTgz}` : join(packDir, pluginTgz);
const cliArgs = [
  demo,
  `--preset=${preset}`,
  `--frontend=${frontend}`,
  `--backend=${backend}`,
  '--locale=en',
  `--plugin-source=${pluginSource}`,
  ...(review ? ['--review'] : []),
  ...(toolsByHand ? [] : [...(tailwind ? ['--tailwind'] : []), ...(storybook ? ['--storybook'] : [])]),
  ...(steigerByCreate ? ['--steiger'] : []),
];
// The yarn flavor on PATH decides the yarn leg: berry launches like a user does
// (`yarn dlx`), classic has no dlx, so it names the manager through `npm exec`.
// Asked from the temp dir: the repo root pins pnpm, and Corepack refuses yarn there.
const yarnMajor =
  pm === 'yarn'
    ? Number(spawnSync('yarn', ['--version'], { cwd: work, encoding: 'utf-8', shell: SHELL, env: { ...process.env, COREPACK_ENABLE_STRICT: '0' } }).stdout.split('.')[0])
    : undefined;
if (pm === 'yarn' && !(yarnMajor >= 1)) fail('yarn version', 'could not read `yarn --version`');
const yarnBerry = yarnMajor !== undefined && yarnMajor >= 2;
const cliTarball = join(packDir, cliTgz);
const [launcher, launcherArgs] =
  pm === 'pnpm'
    ? ['pnpm', ['dlx', `--package=${cliTarball}`, 'create-nx-archweave', ...cliArgs]]
    : pm === 'bun'
      ? // bunx resolves --package only from an absolute tarball path (measured, bun 1.4.2)
        ['bunx', ['--package', cliTarball, 'create-nx-archweave', ...cliArgs]]
      : yarnBerry && !yarnOnWindows
      ? ['yarn', ['dlx', '-p', cliTarball, 'create-nx-archweave', ...cliArgs]]
      : pm === 'yarn'
        ? ['npm', ['exec', '--yes', `--package=${cliTarball}`, '--', 'create-nx-archweave', ...cliArgs, '--package-manager=yarn']]
        : ['npm', ['exec', '--yes', `--package=${cliTarball}`, '--', 'create-nx-archweave', ...cliArgs]];
// CREATE_NX_ARCHWEAVE_TIMINGS makes the CLI print how long each of its plan steps took, so the
// step log can show which part of the create run is slow (create-nx-workspace, an install, a generator).
const { output: createOutput } = run('create workspace', launcher, launcherArgs, { cwd: work, env: { ...process.env, CREATE_NX_ARCHWEAVE_TIMINGS: '1' } });
const planTimings = createOutput.slice(createOutput.lastIndexOf('Step timings:'));
stepLog.detail(
  'create workspace',
  [...planTimings.matchAll(/^\s+(\d+\.\d)s {2}(\S.*)$/gm)].map((match) => [match[2], Number(match[1]) * 1000]),
);
for (const marker of [
  // the version proves which yarn ran (a yarn-1 runner would pass a bare "yarn" check)
  pm === 'yarn' ? `Package manager: yarn ${yarnMajor}.` : `Package manager: ${pm}`,
  pm === 'yarn' && (!yarnBerry || yarnOnWindows) ? '(--package-manager)' : '(the package manager that ran this command)',
  ...(withBackend ? ['## add-backend', 'cross-side deny rules written', 'Install the dependencies add-backend added'] : []),
  // bun: the last step ran (its note, printed only after it succeeded) and names the way back
  ...(pm === 'bun' ? ['the list above (bun pm untrusted)', 'bun pm trust <package>'] : []),
  // create's own Tailwind and Storybook: init's add-tailwind section, then add-storybook's report
  ...(tailwind && !toolsByHand ? ['## add-tailwind', 'Tailwind CSS v4 for', 'under tailwind.projects'] : []),
  // add-storybook's own report line, at a line start: create's step list also says "Storybook for"
  ...(storybook && !toolsByHand ? ['\nStorybook for ', 'under storybook.projects', 'Example (--example):'] : []),
  // create --steiger: init's add-fsd-lite section, and fsd-check in the next steps
  ...(steigerByCreate ? ['steiger (official FSD linter, opt-in):', 'steiger.config.mjs: created', ' run-many -t fsd-check   (steiger'] : []),
  // --preset=solo: the CLI names the alias, and init runs as quick-start
  ...(preset === 'solo' ? ['solo is now an alias of quick-start'] : []),
  'init (preset: quick-start,',
  'finished successfully',
]) {
  if (!createOutput.includes(marker)) fail('create output markers', `missing "${marker}"`, createOutput);
}
stepLog.record('create output markers');
// init's best-effort validation inside create (its `nx graph` runs before create's later installs):
// logged so a run shows it even when create succeeds, which prints nothing of create's output here
const initGraph = /^\s*nx graph: .*$/m.exec(createOutput);
console.log(`create init validation: ${initGraph === null ? 'no nx graph line' : initGraph[0].trim()}`);
// An install that left the lockfile behind shows up in a later step's output even when that step
// exits 0 (pnpm's dependency check before `pnpm nx`): logged so a run can be read for it.
const lockfileErrors = ['ERR_PNPM_OUTDATED_LOCKFILE', 'YN0028'].filter((code) => createOutput.includes(code));
console.log(`create lockfile errors: ${lockfileErrors.length === 0 ? 'none' : lockfileErrors.join(', ')}`);
// A user running create under CI=true gets the same frozen-lockfile error, so it fails the leg.
if (lockfileErrors.length > 0) fail('create lockfile', `create's output has ${lockfileErrors.join(', ')}: an install left the lockfile behind package.json`, createOutput);
stepLog.record('create lockfile');

const demoDir = join(work, demo);
console.log(`workspace eslint: ${workspaceEslintVersion(demoDir)}`);

// 3'. the api is a webpack app. Neither @nx/express nor @nx/nest takes a bundler option: both
// pick webpack themselves (24.0.1), while @nx/node's own default moved to tsc/rolldown in Nx 24.
// This catches the day they follow it.
if (withBackend) {
  const apiDir = join(demoDir, 'apps', 'api');
  if (!['js', 'cjs', 'mjs', 'ts'].some((ext) => existsSync(join(apiDir, `webpack.config.${ext}`)))) {
    fail('api bundler', 'apps/api has no webpack.config — the api generators no longer pick webpack', readdirSync(apiDir).join('\n'));
  }
  stepLog.record('api bundler');
}

// 4. workspace registration is real on disk (only the backend flow registers shared-types)
// an integrated layout (Nx's nest preset): libs resolve through tsconfig paths, not packages
const integratedLayout = withBackend && /libs\/shared-types\/src\/index\.ts/.test(readFileSync(join(demoDir, 'tsconfig.base.json'), 'utf-8'));
const yarnClassic = pm === 'yarn' && !/^__metadata:/m.test(readFileSync(join(demoDir, 'yarn.lock'), 'utf-8'));
const workspaceSpec = workspaceDependencySpec(pm, yarnClassic);
if (!withBackend) {
  // nothing registered without a backend
} else if (integratedLayout) {
  // an integrated layout (Nx's nest preset): libs resolve through tsconfig paths, not packages
} else if (pm === 'pnpm') {
  const yaml = readFileSync(join(demoDir, 'pnpm-workspace.yaml'), 'utf-8');
  if (!yaml.includes('libs/shared-types')) fail('registration', 'pnpm-workspace.yaml lacks libs/shared-types', yaml);
} else {
  const pkg = JSON.parse(readFileSync(join(demoDir, 'package.json'), 'utf-8'));
  const list = Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces?.packages ?? []);
  if (!list.includes('libs/shared-types')) fail('registration', `workspaces: ${JSON.stringify(pkg.workspaces)}`);
}
if (withBackend) stepLog.record('registration');

// 4'. agent rules: without --ai-hosts the default host is Claude Code, so CLAUDE.md carries our
// marked block, once, whole and in order. Nx's own block may be next to it or not, depending on the
// Nx release that set up the AI files; either passes, and the log says which.
const claudeMd = readFileSync(join(demoDir, 'CLAUDE.md'), 'utf-8');
const agentRules = checkAgentRulesFile(claudeMd);
if (agentRules.problems.length > 0) fail('agent rules', `CLAUDE.md: ${agentRules.problems.join('; ')}`, claudeMd);
console.log(`agent rules: CLAUDE.md has our block; Nx's block: ${agentRules.nxBlock ? 'present' : 'absent'}`);
if (readdirSync(demoDir).some((file) => file.endsWith('.generated.md'))) fail('agent rules', 'a .generated.md file was written');
stepLog.record('agent rules');

// The first AI host is Claude Code, so review defaults to the claude provider.
const workflowsDir = join(demoDir, '.github', 'workflows');
const reviewWorkflows = existsSync(workflowsDir) ? readdirSync(workflowsDir).filter((file) => file.endsWith('-code-review.yml')) : [];
if (review && !reviewWorkflows.includes('claude-code-review.yml')) {
  fail('review workflow', `--review was passed but .github/workflows/claude-code-review.yml is missing (found: ${reviewWorkflows.join(', ') || 'none'})`);
}
if (!review && reviewWorkflows.length > 0) fail('review workflow', `review is off by default, but found ${reviewWorkflows.join(', ')}`);
stepLog.record('review workflow');

// 4''. FSD: add-fsd-lite makes no folders — it wires the
// archweave/fsd-boundaries rule into the frontend app's eslint config (the CLI passes
// --applyEslint). Nothing lands in a workspace-root src/ (it belongs to no project).
let fsdApp = null; // { dir, project } — the app whose config carries the rule
if (frontend !== 'none') {
  if (existsSync(join(demoDir, 'src'))) fail('fsd layers', 'a workspace-root src/ was written');
  const holders = readdirSync(join(demoDir, 'apps')).filter((app) => {
    const config = join(demoDir, 'apps', app, 'eslint.config.mjs');
    return existsSync(config) && readFileSync(config, 'utf-8').includes('@clearlydev/nx-archweave/eslint');
  });
  if (holders.length !== 1) fail('fsd layers', `expected one app whose eslint config imports the FSD rule, found: ${JSON.stringify(holders)}`);
  const dir = join(demoDir, 'apps', holders[0]);
  const manifest = ['package.json', 'project.json'].map((f) => join(dir, f)).find((f) => existsSync(f));
  const project = manifest ? JSON.parse(readFileSync(manifest, 'utf-8')).name : holders[0];
  fsdApp = { dir, project: project ?? holders[0] };
  stepLog.record('fsd layers');
  // the config as create left it, under the workspace's own Prettier settings — what
  // `nx format:check` in a CI workflow from Nx would see
  const eslintConfig = `apps/${holders[0]}/eslint.config.mjs`;
  const checked = prettierCheck(demoDir, eslintConfig);
  console.log(`prettier --check ${eslintConfig}: ${checked.status}`);
  if (checked.status !== 'ok') fail('prettier on the FSD eslint config', `${eslintConfig}: ${checked.status}`, checked.output);
  stepLog.record('prettier on the FSD eslint config');
}

// 4'''. shared-types (e2e-shared-types-probes.mjs): the frontend app and the api declare it, its entry
// re-exports without relative paths, a value and a type from it are imported before the install
// (the build, typecheck and test below cover them, Next.js included), and a scope:backend library
// the frontend app declares is set up for the boundary check after the build. Not in an integrated
// layout (tsconfig paths link the lib, the entry stays relative, no workspace packages) and, for the
// boundary, not without a frontend app.
const sharedTypesPackage = `@${demo}/shared-types`;
const backendProbePackage = `@${demo}/backend-probe`;
const apiDir = join(demoDir, 'apps', 'api');
if (withBackend && !integratedLayout) {
  const problem = checkSharedTypesDependency({ workspaceDir: demoDir, appDirs: [...(fsdApp === null ? [] : [fsdApp.dir]), apiDir], packageName: sharedTypesPackage, spec: workspaceSpec });
  if (problem !== null) fail('shared-types dependency', problem.error);
  stepLog.record('shared-types dependency');
  const entryProblem = checkSharedTypesEntry({ sharedTypesDir: join(demoDir, 'libs', 'shared-types') });
  if (entryProblem !== null) fail('shared-types entry', entryProblem.error, entryProblem.output);
  stepLog.record('shared-types entry');
}
if (withBackend) {
  plantSharedTypesImports({ sharedTypesDir: join(demoDir, 'libs', 'shared-types'), packageName: sharedTypesPackage, apiDir, frontend, webDir: fsdApp?.dir });
  stepLog.record('shared-types probe planted');
}
const withBoundaryProbe = withBackend && !integratedLayout && fsdApp !== null;
if (withBoundaryProbe) {
  const problem = setUpBoundaryProbe({ workspaceDir: demoDir, pm, webDir: fsdApp.dir, packageName: backendProbePackage, spec: workspaceSpec });
  if (problem !== null) fail('boundary probe', problem.error, problem.output);
}

// 5. the generated workspace installs and builds green
// --no-frozen-lockfile: add-backend just registered libs/shared-types, so the
// workspace's lockfile is legitimately behind — CI sets CI=true, which would
// otherwise flip pnpm into frozen mode and fail.
// yarn: berry also turns immutable under CI=true; the variable is ignored by classic.
const INSTALL_ARGS = { pnpm: ['install', '--no-frozen-lockfile'], npm: ['install', '--no-audit', '--no-fund'], yarn: ['install'], bun: ['install'] };
run('workspace install', pm, INSTALL_ARGS[pm], {
  cwd: demoDir,
  env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' },
});
const nxArgs = (rest) => (pm === 'npm' ? ['exec', 'nx', '--', ...rest] : ['nx', ...rest]);

// Commands whose stdout is parsed run the way the docs' CI gate does: --silent keeps the
// manager's own messages off stdout. yarn 1 prints a banner (berry prints none and rejects the
// flag); pnpm 11 can print its dependency check (Nx's backend-only nest workspace).
const silent = yarnClassic || pm === 'pnpm' ? ['--silent'] : [];

// 5-. the guidance's run commands match the workspace: `dev` is the web app's, `serve` the api's
// (and react-vite's web app has one too; Next.js does not). Servers are never started.
const nextSteps = createOutput.slice(createOutput.lastIndexOf('Next steps:')).split('\n');
/** A guidance command as printed, without its "   (explanation)". */
const guidanceCommand = (pattern) => nextSteps.find((line) => pattern.test(line))?.trim().split(/ {3}\(/)[0];
const projectsWithTarget = (target) => {
  const result = spawnSync(pm, shellArgs([...silent, ...nxArgs(['show', 'projects', '--with-target', target, '--json'])]), {
    cwd: demoDir,
    encoding: 'utf-8',
    maxBuffer: MAX_BUFFER,
    shell: SHELL,
  });
  try {
    return JSON.parse(result.stdout).sort();
  } catch {
    fail('dev and serve targets', `nx show projects --with-target ${target} printed no JSON list`, `${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
};
const web = `@${demo}/web`;
const serveCommand = guidanceCommand(/ serve /);
const apiName = serveCommand?.split(' ').pop();
if (withBackend !== (serveCommand !== undefined)) fail('dev and serve targets', `the guidance ${withBackend ? 'lacks' : 'has'} a serve line`, nextSteps.join('\n'));
const expected = {
  dev: frontend === 'none' ? [] : [web],
  serve: [...(withBackend ? [apiName] : []), ...(frontend === 'react-vite' ? [web] : [])].sort(),
};
for (const target of ['dev', 'serve']) {
  const found = projectsWithTarget(target);
  if (JSON.stringify(found) !== JSON.stringify(expected[target])) {
    fail('dev and serve targets', `--with-target ${target}: ${JSON.stringify(found)}, expected ${JSON.stringify(expected[target])}`, nextSteps.join('\n'));
  }
}
stepLog.record('dev and serve targets');

// 5-'. init put toolkit.config.json in lint's inputs after "...": the web app's lint keeps the
// inputs @nx/eslint/plugin infers (default among them) and re-runs when the fsd policy changes.
if (frontend !== 'none') {
  const eslintPlugin = (JSON.parse(readFileSync(join(demoDir, 'nx.json'), 'utf-8')).plugins ?? []).find(
    (plugin) => plugin === '@nx/eslint/plugin' || plugin?.plugin === '@nx/eslint/plugin',
  );
  const lintTarget = eslintPlugin?.options?.targetName ?? 'lint';
  const shown = spawnSync(pm, shellArgs([...silent, ...nxArgs(['show', 'project', web, '--json'])]), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL });
  let inputs;
  try {
    inputs = JSON.parse(shown.stdout).targets?.[lintTarget]?.inputs;
  } catch {
    fail('lint inputs', `nx show project ${web} printed no JSON`, `${shown.stdout ?? ''}${shown.stderr ?? ''}`);
  }
  console.log(`lint inputs of ${web}: ${JSON.stringify(inputs)}`);
  if (!Array.isArray(inputs) || !inputs.includes('default') || !inputs.includes('{workspaceRoot}/toolkit.config.json')) {
    fail('lint inputs', `${web}'s ${lintTarget} inputs lack default or toolkit.config.json: ${JSON.stringify(inputs)}`);
  }
  stepLog.record('lint inputs');
}

// 5''. create-nx-workspace ran with --nxCloud=skip and --skipGitHubPush: no Nx Cloud connection in
// nx.json and no CI workflow it would have generated for Nx Cloud.
{
  const nxJsonText = readFileSync(join(demoDir, 'nx.json'), 'utf-8');
  if (/"nxCloud(Id|AccessToken)"/.test(nxJsonText)) fail('no nx cloud', 'nx.json connects to Nx Cloud', nxJsonText);
  if (existsSync(join(demoDir, '.github', 'workflows', 'ci.yml'))) fail('no nx cloud', 'create-nx-workspace generated .github/workflows/ci.yml');
  stepLog.record('no nx cloud');
}

// 5'. express 5 on every path and manager: @nx/express installs it, and Nx 24's @nx/react no
// longer peers on express 4, so the frontend choice can't pull the api back to 4.
if (backend === 'express') {
  const manifest = join(demoDir, 'node_modules', 'express', 'package.json');
  const version = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf-8')).version : undefined;
  if (typeof version !== 'string' || !version.startsWith('5.')) fail('express major', `node_modules/express is ${version ?? 'missing'}, expected 5.x`);
  stepLog.record('express major');
}

// 5a. the slice generators land in the frontend app: a page slice
// (in _pages on Next.js) and a feature with extra segments. The run-many below then covers the
// generated stubs — they lint, typecheck and pass their spec by construction.
if (fsdApp !== null) {
  run('slice generators', pm, nxArgs(['g', '@clearlydev/nx-archweave:page', '--name=e2e-home']), { cwd: demoDir });
  run('slice generators', pm, nxArgs(['g', '@clearlydev/nx-archweave:feature', '--name=e2e-probe', '--segments=ui,api']), { cwd: demoDir });
  stepLog.mergeLast(); // the two runs are one step
  // the first slice exactly as the guidance prints it (no --project: the one frontend app is picked)
  const firstSlice = guidanceCommand(/:feature --name=/);
  if (firstSlice === undefined) fail('guidance first slice', 'the guidance has no feature line', nextSteps.join('\n'));
  const [sliceCommand, ...sliceArgs] = firstSlice.split(' ');
  run('guidance first slice', sliceCommand, sliceArgs, { cwd: demoDir });
  const sliceName = /--name=(\S+)/.exec(firstSlice)[1];
  if (!existsSync(join(fsdApp.dir, 'src/features', sliceName, 'index.ts'))) fail('guidance first slice', `src/features/${sliceName}/index.ts is missing`);
  stepLog.record('guidance first slice');
  const pagesDir = frontend === 'next' ? '_pages' : 'pages';
  for (const rel of [`src/${pagesDir}/e2e-home/index.ts`, `src/${pagesDir}/e2e-home/model/e2e-home.ts`, 'src/features/e2e-probe/ui/index.ts', 'src/features/e2e-probe/api/index.ts']) {
    if (!existsSync(join(fsdApp.dir, rel))) fail('slice generators', `${rel} is missing`);
  }
  if (frontend === 'next' && existsSync(join(fsdApp.dir, 'src/pages'))) fail('slice generators', 'the page slice landed in src/pages on Next.js');
}

/**
 * Runs a generator a second time and fails when anything changed: the files its first report
 * created or updated, package.json and toolkit.config.json, git's view of the whole tree (it
 * catches a file the report doesn't name; the tree is already dirty, so only the two views are
 * compared), or a report line announcing a change.
 */
function expectUnchangedSecondRun(step, generatorArgs, firstRun, recordedPattern) {
  const touched = [...firstRun.matchAll(/^\s+(\S+): (?:created|updated)$/gm)].map((match) => match[1]);
  const watched = [...new Set([...touched, 'package.json', 'toolkit.config.json'])];
  const snapshot = () => JSON.stringify(watched.map((file) => [file, existsSync(join(demoDir, file)) ? readFileSync(join(demoDir, file), 'utf-8') : null]));
  const gitView = () =>
    existsSync(join(demoDir, '.git'))
      ? ['status --porcelain', 'diff'].map((args) => spawnSync('git', args.split(' '), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER }).stdout).join('\n')
      : '';
  const before = snapshot();
  const gitBefore = gitView();
  const { output: secondRun } = run(step, pm, nxArgs(generatorArgs), { cwd: demoDir });
  if (snapshot() !== before) fail(step, `a second run changed one of: ${watched.join(', ')}`, secondRun);
  if (gitView() !== gitBefore) fail(step, 'a second run changed the workspace (git status or git diff differs)', secondRun);
  if (new RegExp(`: (?:created|updated)$|Dependencies: added|${recordedPattern.source}`, 'm').test(secondRun)) fail(step, 'the second run reports a change', secondRun);
}

// 5a'. --storybook. Through create: its steps ran Nx's setup and add-storybook (with --tailwind,
// after init's add-tailwind, so add-storybook put the Tailwind import into the preview), and a
// second run here changes nothing. With --tools-by-hand: Nx's own setup (the plugin, then
// @nx/storybook:configuration with Nx's defaults), then add-storybook --example --applyEslint and
// its install, before add-tailwind (5b), which then finds the Storybook record and puts the
// Tailwind import into the preview itself. No create environment there: on pnpm 11 × Next.js the
// configuration step stops on core-js-pure's skipped build, and the commands add-storybook's
// report gives for that are run.
const nxStorybookEnv = { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' };
/** Nx's Storybook setup of one project. On pnpm 11 a stop on core-js-pure's skipped build is
 * settled with the two commands add-storybook's report gives; `label` prefixes the log line. */
function configureStorybook(step, project, uiFramework, label) {
  const configure = nxArgs(['g', '@nx/storybook:configuration', project, `--uiFramework=${uiFramework}`, '--no-interactive']);
  const configured = spawnSync(pm, shellArgs(configure), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL, env: nxStorybookEnv });
  const configureOutput = `${configured.stdout ?? ''}${configured.stderr ?? ''}`;
  if (configured.status !== 0) {
    if (pm === 'pnpm' && /ERR_PNPM_IGNORED_BUILDS/.test(configureOutput) && configureOutput.includes('core-js-pure')) {
      run(step, 'pnpm', ['approve-builds', '!core-js-pure'], { cwd: demoDir });
      run(step, 'pnpm', INSTALL_ARGS.pnpm, { cwd: demoDir });
      stepLog.mergeLast();
      console.log(`${label}core-js-pure path: taken — the configuration stopped on ERR_PNPM_IGNORED_BUILDS core-js-pure; approve-builds '!core-js-pure' and install settled it`);
    } else {
      fail(step, `${pm} ${configure.join(' ')} → exit ${configured.status}`, configureOutput);
    }
  } else {
    // the configuration ran without run(): record it, so the caller's merge keeps one step
    stepLog.record(step);
    console.log(`${label}core-js-pure path: not taken — the configuration exited 0`);
  }
}

/** The part of create's output from `start` (a string, or a pattern for a line start) up to the
 * first `end` after it ('' when absent). */
function createOutputPart(start, end) {
  const from = typeof start === 'string' ? createOutput.indexOf(start) : createOutput.search(start);
  if (from === -1) return '';
  const to = createOutput.indexOf(end, from + 1);
  return createOutput.slice(from, to === -1 ? undefined : to + end.length);
}
if (tailwind && !toolsByHand && /NOT (?:changed|created)/.test(createOutputPart('## add-tailwind', 'under tailwind.projects'))) {
  fail('create workspace', "init's add-tailwind left a file to the user on a freshly created app", createOutputPart('## add-tailwind', 'under tailwind.projects'));
}
if (storybook && !toolsByHand) {
  // create ran Nx's setup and add-storybook (its markers are checked above); a second run changes nothing
  const storybookReport = createOutputPart(/^Storybook for /m, 'under storybook.projects');
  if (/NOT (?:changed|created)/.test(storybookReport)) fail('create workspace', 'add-storybook left something to the user on a freshly set up app', storybookReport);
  expectUnchangedSecondRun('add-storybook second run', ['g', '@clearlydev/nx-archweave:add-storybook', '--applyEslint'], createOutput, /recorded .* under storybook\.projects/);
  if (tailwind) {
    // init's add-tailwind ran first, so add-storybook found the record and put the import in itself
    if (!PREVIEW_UPDATED.test(createOutput)) fail('create workspace', "add-storybook didn't put the app's Tailwind stylesheet into the Storybook preview", createOutput);
    console.log('storybook preview tailwind import: by add-storybook (create: add-tailwind first)');
  }
} else if (storybook) {
  run('storybook setup', pm, nxArgs(['add', '@nx/storybook']), { cwd: demoDir, env: nxStorybookEnv });
  configureStorybook('storybook setup', fsdApp.project, frontend === 'next' ? '@storybook/nextjs' : '@storybook/react-vite', '');
  stepLog.mergeLast();

  const storybookArgs = ['g', '@clearlydev/nx-archweave:add-storybook', '--example', '--applyEslint'];
  const { output: firstRun } = run('add-storybook', pm, nxArgs(storybookArgs), { cwd: demoDir });
  for (const marker of ['Storybook for', 'under storybook.projects', 'Example (--example):']) {
    if (!firstRun.includes(marker)) fail('add-storybook', `the report lacks "${marker}"`, firstRun);
  }
  if (/NOT (?:changed|created)/.test(firstRun)) fail('add-storybook', 'something was left to the user on a freshly set up app', firstRun);
  run('add-storybook install', pm, INSTALL_ARGS[pm], { cwd: demoDir, env: nxStorybookEnv });
  expectUnchangedSecondRun('add-storybook second run', storybookArgs.filter((arg) => arg !== '--example'), firstRun, /recorded .* under storybook\.projects/);
}

// 5b. --tailwind: a library in libs/ the web app depends on, a class in the app's shared/ui and
// one in the library (the build must carry both: the library only through add-tailwind's
// @source — added after create ran add-tailwind, which the one libs/ @source covers), then, with
// --tools-by-hand, add-tailwind and its install, and a second run that changes nothing.
const TAILWIND_APP_CLASS = 'a1a1a1';
const TAILWIND_LIB_CLASS = 'd4d4d4';
let uiKit = null; // { dir, project } — the library in libs/ (with --tailwind)
if (tailwind) {
  // scope:frontend, as the boundary check expects of every project; the generator installs, so
  // yarn berry must be let write the lockfile under CI=true, as the installs below are.
  run(
    'tailwind library',
    pm,
    nxArgs(['g', '@nx/react:library', 'libs/ui-kit', '--bundler=none', '--unitTestRunner=none', '--linter=eslint', '--style=none', '--tags=scope:frontend', '--no-interactive']),
    { cwd: demoDir, env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } },
  );
  const libDir = join(demoDir, 'libs', 'ui-kit');
  const libComponent = join(libDir, 'src', 'lib', 'ui-kit.tsx');
  if (!existsSync(libComponent)) fail('tailwind library', 'libs/ui-kit/src/lib/ui-kit.tsx is missing', readdirSync(join(libDir, 'src')).join('\n'));
  writeFileSync(libComponent, `export function UiKit() {\n  return <p className="text-[#${TAILWIND_LIB_CLASS}]">kit</p>;\n}\n\nexport default UiKit;\n`);
  const libPackage = JSON.parse(readFileSync(join(libDir, 'package.json'), 'utf-8')).name;
  uiKit = { dir: libDir, project: libPackage };
  const appManifest = join(fsdApp.dir, 'package.json');
  const appPackage = JSON.parse(readFileSync(appManifest, 'utf-8'));
  appPackage.dependencies = { ...appPackage.dependencies, [libPackage]: workspaceSpec };
  writeFileSync(appManifest, `${JSON.stringify(appPackage, null, 2)}\n`);
  const sharedUi = join(fsdApp.dir, 'src', 'shared', 'ui');
  mkdirSync(sharedUi, { recursive: true });
  writeFileSync(
    join(sharedUi, 'tailwind-probe.tsx'),
    `import { UiKit } from '${libPackage}';\n\nexport function TailwindProbe() {\n  return (\n    <div className="text-[#${TAILWIND_APP_CLASS}]">\n      <UiKit />\n    </div>\n  );\n}\n`,
  );
  const sharedIndex = join(sharedUi, 'index.ts');
  writeFileSync(sharedIndex, `${existsSync(sharedIndex) ? readFileSync(sharedIndex, 'utf-8') : ''}export { TailwindProbe } from './tailwind-probe';\n`);
  run('tailwind library', pm, INSTALL_ARGS[pm], { cwd: demoDir, env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } });
  run('tailwind library', pm, nxArgs(['sync']), { cwd: demoDir });
  stepLog.mergeLast();
  stepLog.mergeLast();

  if (toolsByHand) {
    const { output: firstRun } = run('add-tailwind', pm, nxArgs(['g', '@clearlydev/nx-archweave:add-tailwind']), { cwd: demoDir });
    for (const marker of ['Tailwind CSS v4 for', 'recorded']) {
      if (!firstRun.includes(marker)) fail('add-tailwind', `the report lacks "${marker}"`, firstRun);
    }
    if (firstRun.includes('NOT changed')) fail('add-tailwind', 'a file was left to the user on a freshly created app', firstRun);
    if (storybook) {
      // add-storybook ran before Tailwind existed; add-tailwind finds the Storybook record and adds the import
      if (!PREVIEW_UPDATED.test(firstRun)) fail('add-tailwind', "add-tailwind didn't put the app's Tailwind stylesheet into the Storybook preview", firstRun);
      console.log('storybook preview tailwind import: by add-tailwind (by hand: add-storybook first)');
    }
    run('add-tailwind install', pm, INSTALL_ARGS[pm], { cwd: demoDir, env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } });
    expectUnchangedSecondRun('add-tailwind second run', ['g', '@clearlydev/nx-archweave:add-tailwind'], firstRun, /recorded .* under tailwind\.projects/);
  } else {
    // create's init ran add-tailwind (its markers are checked above); a second run changes nothing
    expectUnchangedSecondRun('add-tailwind second run', ['g', '@clearlydev/nx-archweave:add-tailwind'], createOutput, /recorded .* under tailwind\.projects/);
  }
}

// 5c. --storybook --tailwind: the library's own Storybook. Nx's setup with react-vite (in a
// Next.js workspace too, where Nx adds Vite but not @vitejs/plugin-react, so add-storybook adds
// it), a story next to the library's component, then add-storybook --project=<lib> --tailwind
// --applyEslint, its install, and a second run without --tailwind that changes nothing.
if (storybook && uiKit !== null) {
  configureStorybook('library storybook setup', uiKit.project, '@storybook/react-vite', 'library ');
  writeFileSync(
    join(uiKit.dir, 'src', 'lib', 'ui-kit.stories.tsx'),
    "import type { Meta, StoryObj } from '@storybook/react-vite';\nimport { UiKit } from './ui-kit';\n\nconst meta = {\n  title: 'ui-kit/UiKit',\n  component: UiKit,\n} satisfies Meta<typeof UiKit>;\n\nexport default meta;\ntype Story = StoryObj<typeof meta>;\n\nexport const Primary = {} satisfies Story;\n",
  );
  const libraryArgs = ['g', '@clearlydev/nx-archweave:add-storybook', `--project=${uiKit.project}`, '--applyEslint'];
  const { output: firstRun } = run('library add-storybook', pm, nxArgs([...libraryArgs, '--tailwind']), { cwd: demoDir });
  for (const marker of ['Storybook for', 'library):', 'under storybook.tailwind', 'tailwind.css: created']) {
    if (!firstRun.includes(marker)) fail('library add-storybook', `the report lacks "${marker}"`, firstRun);
  }
  if (/NOT (?:changed|created)/.test(firstRun)) fail('library add-storybook', "something was left to the user on Nx's library setup", firstRun);
  console.log(`library storybook plugin-react: ${firstRun.includes('@vitejs/plugin-react:') ? 'added (^5.2.0)' : 'already declared'}`);
  run('library add-storybook install', pm, INSTALL_ARGS[pm], { cwd: demoDir, env: nxStorybookEnv });
  expectUnchangedSecondRun('library add-storybook second run', libraryArgs, firstRun, /recorded .* under storybook\.(?:projects|tailwind)/);
}

// 5d. add-openapi (e2e-openapi-probes.mjs). Nest legs with a frontend app: the generator with its
// defaults (--input=nest), the install its report prints, the app wrapped in QueryProvider and a
// component using the generated client (the build, lint, typecheck and test below cover them),
// generate-api, and a second run that changes nothing. Express legs: --input=nest is refused and
// nothing is written. --openapi-file: the same flow with --input=file and the fixture document.
// Not in an integrated layout: add-openapi refuses tsconfig paths.
const openApiInput = openApiFile ? 'file' : backend === 'nest' ? 'nest' : null;
const withOpenApi = fsdApp !== null && openApiInput !== null && !integratedLayout;
const sharedTypesDir = join(demoDir, 'libs', 'shared-types');
if (openApiFile && (fsdApp === null || !withBackend)) fail('add-openapi', '--openapi-file needs a frontend app and add-backend\'s shared-types');
if (fsdApp !== null && backend === 'express' && !openApiFile && !integratedLayout) {
  const gitView = () => ['status --porcelain', 'diff'].map((args) => spawnSync('git', args.split(' '), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER }).stdout).join('\n');
  const before = gitView();
  // a refused run exits non-zero, and its last line points back to the report
  const refusal = spawnSync(pm, shellArgs(nxArgs(['g', '@clearlydev/nx-archweave:add-openapi'])), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL });
  const output = `${refusal.stdout ?? ''}${refusal.stderr ?? ''}`;
  if (refusal.status === 0) fail('add-openapi refusal', 'the refused run exited 0', output);
  if (!output.includes('add-openapi refused — nothing was written.') || !output.includes('--input=url')) fail('add-openapi refusal', 'add-openapi on an express workspace did not refuse --input=nest with the url/file way out', output);
  const lastLine = (refusal.stderr || refusal.stdout || '').trimEnd().split('\n').at(-1) ?? '';
  if (!lastLine.includes('add-openapi refused — nothing was written; see the report above.')) fail('add-openapi refusal', `the last line is not the refusal line: ${lastLine}`, output);
  if (gitView() !== before) fail('add-openapi refusal', 'the refused run changed the workspace', output);
  stepLog.record('add-openapi refusal');
}
if (withOpenApi) {
  const openApiArgs = ['g', '@clearlydev/nx-archweave:add-openapi', ...(openApiInput === 'file' ? ['--input=file', `--file=${join(repoRoot, 'tools', 'fixtures', 'openapi', 'posts.json')}`] : [])];
  const { output: openApiReport } = run('add-openapi', pm, nxArgs(openApiArgs), { cwd: demoDir });
  if (/add-openapi refused|WARNING:|NOT (?:changed|added)/.test(openApiReport)) fail('add-openapi', 'the report refused or left something to the user', openApiReport);
  const install = installCommandFrom(openApiReport);
  if (install === null) fail('add-openapi install', 'the report prints no install command', openApiReport);
  run('add-openapi install', install[0], install.slice(1), { cwd: demoDir, env: { ...process.env, CI: 'true', YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } });
  const wrapped = wrapQueryProvider({ webDir: fsdApp.dir, frontend });
  if (wrapped !== null) fail('add-openapi provider', wrapped.error, wrapped.output);
  plantOpenApiClient({ webDir: fsdApp.dir, frontend, input: openApiInput });
  run('add-openapi generate', pm, nxArgs(['run', `${sharedTypesPackage}:generate-api`]), { cwd: demoDir });
  const wiring = checkOpenApiWiring({ workspaceDir: demoDir, webDir: fsdApp.dir, apiDir, sharedTypesDir, frontend, input: openApiInput, project: web });
  if (wiring !== null) fail('add-openapi wiring', wiring.error, wiring.output);
  expectUnchangedSecondRun('add-openapi second run', openApiArgs, openApiReport, /toolkit\.config\.json: recorded/);
}

// exit 0 is the contract; the banner text is nx-version-dependent. typecheck and test catch a
// generated project that builds but doesn't typecheck or pass its own tests (Nx's e2e projects
// on TypeScript 6 were one).
run('build+lint', pm, nxArgs(['run-many', '-t', 'build,lint']), { cwd: demoDir });

// 5b'. the built CSS carries the app's class and the library's.
if (tailwind) {
  const outDir = frontend === 'next' ? join(fsdApp.dir, '.next', 'static') : join(fsdApp.dir, 'dist');
  const cssFiles = (dir) =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? cssFiles(join(dir, entry.name)) : entry.name.endsWith('.css') ? [join(dir, entry.name)] : []))
      : [];
  const found = cssFiles(outDir);
  const css = found.map((file) => readFileSync(file, 'utf-8')).join('\n').toLowerCase();
  for (const [where, color] of [['the app\'s shared/ui', TAILWIND_APP_CLASS], ['libs/ui-kit', TAILWIND_LIB_CLASS]]) {
    if (!css.includes(color)) fail('tailwind build', `the built CSS (${found.length} files under ${outDir}) lacks #${color}, the class in ${where}`);
  }
  console.log(`tailwind build: #${TAILWIND_APP_CLASS} (app shared/ui) and #${TAILWIND_LIB_CLASS} (libs/ui-kit) in ${found.length} CSS file(s) under ${outDir}`);
  stepLog.record('tailwind build');
}

// 5b''. --storybook: build-storybook finds the shared/ui story; with --tailwind the Storybook
// bundle also carries the app's class (the preview imports the app's Tailwind stylesheet). The
// output lands inside the app, which the lint run after this (fsd lint) must ignore.
if (storybook) {
  run('storybook build', pm, nxArgs(['run', `${fsdApp.project}:build-storybook`]), { cwd: demoDir });
  const indexJson = join(fsdApp.dir, 'storybook-static', 'index.json');
  if (!existsSync(indexJson)) fail('storybook build', `${indexJson} is missing`);
  const entries = Object.values(JSON.parse(readFileSync(indexJson, 'utf-8')).entries ?? {}).filter((entry) => entry.type === 'story');
  const shared = entries.filter((entry) => String(entry.title).startsWith('shared/ui'));
  console.log(`storybook build: ${entries.length} stories (${shared.length} under shared/ui)`);
  if (shared.length === 0) fail('storybook build', `no story under shared/ui in ${indexJson}`, JSON.stringify(entries.map((entry) => entry.title)));
  if (tailwind) {
    const bundleFiles = (dir) =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? bundleFiles(join(dir, entry.name)) : /\.(?:css|js)$/.test(entry.name) ? [join(dir, entry.name)] : []));
    const found = bundleFiles(join(fsdApp.dir, 'storybook-static')).some((file) => readFileSync(file, 'utf-8').toLowerCase().includes(TAILWIND_APP_CLASS));
    console.log(`storybook tailwind: #${TAILWIND_APP_CLASS} ${found ? 'found' : 'missing'}`);
    if (!found) fail('storybook build', `the Storybook bundle lacks #${TAILWIND_APP_CLASS}, the class in the app's shared/ui`);
  }
}
// 5c'. the library's Storybook: its story in the build, its Tailwind class in the bundle (the
// library's own .storybook/tailwind.css scans its src/), and its lint ignores storybook-static.
if (storybook && uiKit !== null) {
  run('library storybook build', pm, nxArgs(['run', `${uiKit.project}:build-storybook`]), { cwd: demoDir });
  const outDir = join(uiKit.dir, 'storybook-static');
  const indexJson = join(outDir, 'index.json');
  if (!existsSync(indexJson)) fail('library storybook build', `${indexJson} is missing`);
  const entries = Object.values(JSON.parse(readFileSync(indexJson, 'utf-8')).entries ?? {}).filter((entry) => entry.type === 'story');
  console.log(`library storybook build: ${entries.length} stories`);
  if (!entries.some((entry) => String(entry.title).startsWith('ui-kit/'))) fail('library storybook build', `no ui-kit story in ${indexJson}`, JSON.stringify(entries.map((entry) => entry.title)));
  const bundleFiles = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? bundleFiles(join(dir, entry.name)) : /\.(?:css|js)$/.test(entry.name) ? [join(dir, entry.name)] : []));
  const found = bundleFiles(outDir).some((file) => readFileSync(file, 'utf-8').toLowerCase().includes(TAILWIND_LIB_CLASS));
  console.log(`library storybook tailwind: #${TAILWIND_LIB_CLASS} ${found ? 'found' : 'missing'}`);
  if (!found) fail('library storybook build', `the library's Storybook bundle lacks #${TAILWIND_LIB_CLASS}, the class in libs/ui-kit`);
  run('library storybook lint', pm, nxArgs(['lint', uiKit.project, '--skip-nx-cache']), { cwd: demoDir });
}
// typecheck runs after build, never alongside it: in Nx's generated tsconfigs both write to the
// app's dist (tsc --build keeps its .d.ts and tsbuildinfo there while webpack and vite empty it),
// so the two in one run-many can race into TS6305 (reproduced with a plain `run-many -t build
// typecheck` on create-nx-workspace 23.3.0; Nx 24.0.1 still adds the build edge only for libraries
// with a tsconfig.lib.json; related: https://github.com/nrwl/nx/issues/36744).
// bun × next: the web app's jest config transforms with @nx/react/plugins/jest, which bun's
// isolated install doesn't expose at the root (@nx/react only arrives through @nx/next), so its
// test can't start — on create-nx-workspace 23.3.0 too. No Nx issue found (2026-10-25); repro:
// create-nx-workspace@24.0.1 ws --preset=next --pm=bun …, then `bun nx test <web>`. Only that
// test is skipped.
const skipTest = pm === 'bun' && frontend === 'next' && fsdApp !== null ? [`--exclude=${fsdApp.project}`] : [];
if (skipTest.length === 0) {
  run('typecheck+test', pm, nxArgs(['run-many', '-t', 'typecheck,test']), { cwd: demoDir });
} else {
  run('typecheck+test', pm, nxArgs(['run-many', '-t', 'typecheck']), { cwd: demoDir });
  run('typecheck+test', pm, nxArgs(['run-many', '-t', 'test', ...skipTest]), { cwd: demoDir });
  stepLog.mergeLast(); // the two runs are one step
  console.log(`e2e-create: skipped ${fsdApp.project}:test on bun × next (a known Nx issue; see the comment above)`);
}

// 5d'. the CI check add-openapi's report gives: generate-api without the cache writes the same files.
if (withOpenApi) {
  const before = generatedDigest({ webDir: fsdApp.dir, sharedTypesDir });
  run('add-openapi regenerate', pm, nxArgs(['run', `${sharedTypesPackage}:generate-api`, '--skip-nx-cache']), { cwd: demoDir });
  const after = generatedDigest({ webDir: fsdApp.dir, sharedTypesDir });
  if (before.files < 2 || before.digest !== after.digest) fail('add-openapi regenerate', `generate-api --skip-nx-cache changed the generated files (${before.files} → ${after.files})`);
}

// 5'. the FSD rule is live: a planted upward import (shared → entities) shows up in the
// app's lint output. quick-start reports at warn level, so lint still exits 0 — the
// rule name in the output is the signal; the probe is removed afterwards. Next.js's pages
// layer is _pages, but the probe stays on layers whose names are the same everywhere.
if (fsdApp !== null) {
  const probeEntity = join(fsdApp.dir, 'src/entities/probe/index.ts');
  const probeShared = join(fsdApp.dir, 'src/shared/lib/probe.ts');
  mkdirSync(dirname(probeEntity), { recursive: true });
  mkdirSync(dirname(probeShared), { recursive: true });
  writeFileSync(probeEntity, 'export const probe = 1;\n');
  writeFileSync(probeShared, "import { probe } from '../../entities/probe';\nexport const bad = probe;\n");
  try {
    const { output } = run('fsd lint', pm, nxArgs(['lint', fsdApp.project, '--skip-nx-cache']), { cwd: demoDir });
    if (!output.includes('archweave/fsd-boundaries')) fail('fsd lint', 'the planted upward import was not reported', output);
  } finally {
    rmSync(join(fsdApp.dir, 'src/entities/probe'), { recursive: true, force: true });
    rmSync(join(fsdApp.dir, 'src/shared/lib'), { recursive: true, force: true });
  }
}

// 5'''. the frontend app importing the scope:backend library fails lint with the boundary rule's
// own message; the probe file is removed afterwards.
if (withBoundaryProbe) {
  const problem = checkBoundaryViolation({
    webDir: fsdApp.dir,
    packageName: backendProbePackage,
    lint: () => {
      const result = spawnSync(pm, shellArgs(nxArgs(['lint', fsdApp.project, '--skip-nx-cache'])), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL });
      return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
    },
  });
  if (problem !== null) fail('boundary probe', problem.error, problem.output);
  stepLog.record('boundary probe');
}

// 5''. steiger, the official FSD linter, as an opt-in target: the
// generated config and the scaffolded slices must pass it — that is the whole point of
// aligning the scaffold with canonical FSD. insignificant-slice (every fresh slice) is a
// warning in our config, so the run exits 0. Nx hides a passing task's log without
// --output-style=static, and steiger colours its counts when CI is set, so the run asks for
// both plainly; the counts are read from steiger's summary line (e2e-steiger.mjs). With --steiger,
// create already set it up and installed it, so fsd-check runs on what create left.
if (fsdApp !== null) {
  if (!steigerByCreate) {
    const { output: steigerSetup } = run('steiger setup', pm, nxArgs(['g', '@clearlydev/nx-archweave:add-fsd-lite', '--steiger']), { cwd: demoDir });
    if (!steigerSetup.includes('steiger.config.mjs: created')) fail('steiger setup', 'the steiger config was not created', steigerSetup);
    run('steiger install', pm, INSTALL_ARGS[pm], { cwd: demoDir, env: { ...process.env, YARN_ENABLE_IMMUTABLE_INSTALLS: 'false' } });
  }
  const fsdCheckArgs = nxArgs(['run', `${fsdApp.project}:fsd-check`, '--skip-nx-cache', '--output-style=static']);
  const fsdCheck = spawnSync(pm, shellArgs(fsdCheckArgs), { cwd: demoDir, encoding: 'utf-8', maxBuffer: MAX_BUFFER, shell: SHELL, env: { ...process.env, NO_COLOR: '1' } });
  const steigerOut = `${fsdCheck.stdout ?? ''}${fsdCheck.stderr ?? ''}`;
  const steiger = steigerReport(steigerOut);
  console.log(`fsd-check: ${steiger === null ? "no steiger summary in the output" : `${steiger.errors} errors, ${steiger.warnings} warnings`}`);
  if (steiger === null) fail('fsd-check', `${pm} ${fsdCheckArgs.join(' ')} → exit ${fsdCheck.status}, and its output has no steiger summary line`, steigerOut);
  if (fsdCheck.status !== 0 || steiger.errors > 0) fail('fsd-check', `steiger reported ${steiger.errors} errors on the scaffolded workspace (exit ${fsdCheck.status})`, steigerOut);
  stepLog.record('fsd-check');
}

// 6. doctor gate — the same gate the README documents for CI. yarn 1 prints a
// "yarn run v1.x" banner and a "Done in" line on stdout, so the README's yarn-classic
// form adds --silent (berry prints neither and rejects the flag).
const { stdout: doctorStdout, output: doctorCombined } = run(
  'doctor --json',
  pm,
  [...silent, ...nxArgs(['g', '@clearlydev/nx-archweave:doctor', '--json', '--quiet'])],
  { cwd: demoDir },
);
// stdout ONLY — the README gate pipes stdout, so the test must too.
let report;
try {
  report = JSON.parse(doctorStdout);
} catch {
  fail('doctor --json', 'stdout is not pure parseable JSON', doctorCombined);
}
if (report.schema !== 'archweave/doctor-report@1') fail('doctor --json', `schema: ${report.schema}`);
console.log(`doctor overallStatus: ${report.overallStatus}`);
// With review on, the review checks must all pass on a freshly generated workflow.
const acceptedStatuses = review ? ['safe'] : ['safe', 'manual-review-required'];
// tailwind-setup and storybook-setup first: their own results show even when another check
// fails the gate.
if (storybook) {
  const check = report.checks.find((entry) => entry.id === 'storybook-setup');
  console.log(`doctor storybook-setup: ${check?.status ?? 'missing'} — ${check?.message ?? ''}`);
  if (check?.status !== 'pass') fail('doctor storybook-setup', `storybook-setup is ${check?.status ?? 'missing'}`, JSON.stringify(check, null, 2));
  stepLog.record('doctor storybook-setup');
}
if (tailwind) {
  const check = report.checks.find((entry) => entry.id === 'tailwind-setup');
  console.log(`doctor tailwind-setup: ${check?.status ?? 'missing'} — ${check?.message ?? ''}`);
  if (check?.status !== 'pass') fail('doctor tailwind-setup', `tailwind-setup is ${check?.status ?? 'missing'}`, JSON.stringify(check, null, 2));
  stepLog.record('doctor tailwind-setup');
}
if (!acceptedStatuses.includes(report.overallStatus)) {
  fail('doctor gate', `overallStatus: ${report.overallStatus} (accepted: ${acceptedStatuses.join(', ')})`, JSON.stringify(report, null, 2));
}
stepLog.record('doctor gate');

console.log(`\ne2e-create (${pm}, ${frontend}, backend ${backend}${review ? ', review' : ''}${tailwind ? ', tailwind' : ''}${storybook ? ', storybook' : ''}) PASSED — ${steps.length} steps: ${steps.join(' → ')}`);
console.log(`\ntimings:\n${stepLog.timings()}`);
stepLog.summarize(`e2e-create (${pm}, ${frontend}, backend ${backend})${SHELL ? ' on Windows' : ''}`);
