# Contributing

Thanks for helping. Bug reports and feature requests go through the [issue forms](https://github.com/clearlydev/nx-archweave/issues/new/choose). Security issues don't: see [SECURITY.md](SECURITY.md) for those.

## How to contribute

- **Small changes** go straight to a pull request. That covers a typo or a docs fix.
- **New behavior** starts as a feature request issue. That covers a generator, an option, a preset change, another AI host or another review provider. In the issue, say what you want and how you'd build it. Wait for a reply before you write the code, because the change may already be planned differently. The [ideas below](#ideas-wed-welcome) are welcome too. If you'd like to take one, say so in the issue.
- **A pull request that fixes a bug users can see** has a bug report opened before it or with it, and links it with `Closes #…`.
- **Upkeep** (`chore`, CI, tests) goes in a pull request without an issue.

Then:

1. Fork the repository and branch from `main` (`fix/…`, `feat/…`).
2. Make the change with its tests and run the gate (see [Setup](#setup)).
3. Open a pull request against `main`, fill in the template, and link the issue (`Closes #…`).

### Pull request titles

Pull requests are squash-merged, so your title becomes the one commit on `main`. The release tooling then derives the next version and the changelog from that commit. Write the title as a Conventional Commit, `<type>(<optional scope>): <summary>`. For example:

- `fix(cli): keep yarn berry on Windows`
- `feat(plugin): add a --json summary to doctor`

| Type | For | In the changelog |
| --- | --- | --- |
| `feat` | something users can do that they couldn't before | yes |
| `fix` | a bug fix | yes |
| `perf` | a speedup | yes |
| `docs`, `refactor`, `test`, `ci`, `build`, `chore`, `revert` | everything else | no |

A change that breaks or changes workspaces an earlier version set up ships with a migration (see below) and a `feat` title, so it bumps the minor number. Don't mark a title with `!` or a `BREAKING CHANGE` footer: while the version is 0.x, that would release 1.0.0.

The scope is optional (`cli`, `plugin`, `docs` …). A check validates the title on every pull request. If the check fails, edit the title and the check runs again. The commit messages inside your branch can be anything you like.

## Ideas we'd welcome

- **doctor:** more checks:
  - Nx plugins that register the same targets
  - cycles in the project graph
  - `depConstraints` that drifted from the tags projects carry
  - the review workflow's secret
- **AI review:** count a finding toward the verdict only when the finding is inside the pull request's diff. Also, carry the findings from earlier rounds into the next review prompt.
- **Backend:** an opt-in folder-structure guide for the generated API, like FSD Lite for frontends.
- **AI hosts:** plugin adapters beyond Claude Code (Codex first). Also, an option to make the review a required check for paths that a `CODEOWNERS` entry owns.

## Setup

You need Node >= 22.18 and pnpm. Use the pnpm version pinned in `package.json`'s `packageManager`, via Corepack. A few tests run the generated review workflow's shell steps with the real `bash` and `jq`, so `jq` needs to be on your `PATH` as well.

On Windows, run the commands from Git Bash: in PowerShell, `bash` can resolve to WSL's instead of Git's. Tests that create a symlink are skipped unless Developer Mode is on or the shell is elevated.

```bash
pnpm install

# Everything a pull request runs first
pnpm nx run-many -t build,test,lint,typecheck,bundle

# One project
pnpm nx test template-engine
```

The review workflows' action pins are generated from `.github/workflows/pinned-actions.yml` into `packages/template-engine/src/review/action-pins.generated.ts`, which isn't committed. Every Nx task that needs it generates it first; after a fresh clone, run `pnpm nx run @nx-archweave/template-engine:generate-pins` once so your editor sees the types.

Run tasks through `nx`, not the underlying tools, so caching and task dependencies apply.

> [!NOTE]
> **A Jest worker that dies with `SIGSEGV` (macOS on Apple silicon, Node 24).** Now and then a test task fails with `A jest worker process … was terminated by another process: signal=SIGSEGV` and no failing test, more often while other heavy work runs on the machine. It's a crash inside Node's own garbage collector, not in this repository's code, and CI (Linux) doesn't hit it. Use Node 24.22.3 or later; if it still happens, re-run that project's tests (`pnpm nx test <project>`).

## Repository layout

| Directory | Package | Role |
| --- | --- | --- |
| `packages/nx-plugin` | `@clearlydev/nx-archweave` (published) | Generators and the ESLint rule |
| `packages/create-nx-archweave` | `create-nx-archweave` (published) | The create CLI |
| `packages/template-engine` | internal | Generated files and doctor checks |
| `packages/templates` | internal | Spliced and per-option text |
| `packages/review-policy` | internal | Review prompts, findings and the verdict gate |
| `packages/integrations` | internal | AI host adapters and the plugin catalog |
| `packages/shared` | internal | Shared types and helpers |
| `tools/` | — | Build, pack and test scripts |

What a few of those rows mean in full:

- `packages/nx-plugin` holds the generators and the `archweave/fsd-boundaries` ESLint rule.
- `packages/template-engine` composes generated files and runs the doctor checks.
- `packages/templates` holds text that's spliced into existing files or composed per option: agent rules, ESLint, Steiger and shared types.
- `packages/shared` holds the types and helpers that all of the packages above share.
- `tools/` holds the scripts for bundling, packing, the tarball smoke test and the end-to-end script.

The internal packages are bundled into the two published packages. Nothing named `@nx-archweave/*` is ever published.

## Making a change

- New behavior comes with tests for its refusal and conflict paths, not only the happy path.
- When a generator creates a whole file, that file is a template in the generator's `files/` directory. Nx's `generateFiles` renders it: `__name__` in paths, EJS in contents, a `.template` suffix.
- Text that's spliced into existing files or composed per option lives in `packages/templates`. Generators never inline content.
- Generators preview with `--dryRun` and write nothing until you ask. Integrations act only with `--apply`. When a precondition fails, the generator reports it instead of throwing. The generator then exits non-zero with a one-line error that points back to its report.
- `CHANGELOG.md` and the package versions are written at release time from the pull request titles. Don't edit them in a pull request.

### Changes that affect existing workspaces

Sometimes upgrading the plugin would break or silently change a workspace that the plugin already set up. For example, the shape of a file a generator wrote changes, or `toolkit.config.json` gains, renames or drops a key. In that case, ship an Nx migration with the change, so `nx migrate @clearlydev/nx-archweave@latest` converts the workspace:

1. Add an entry to `packages/nx-plugin/migrations.json`, with `version` set to the release that brings the change. The first time, create `migrations.json`. Also add `"nx-migrations": { "migrations": "./migrations.json" }` to the plugin's `package.json`, and add the file to its `files`.
2. Write the migration as a generator under `src/migrations/update-<version>/<name>.ts`. The bundle step picks it up. Point the entry at it as `./dist/migrations/update-<version>/<name>`. The migration reads the old shape, writes the new one, and leaves an already converted workspace untouched.
3. Test the migration on a tree in the old shape and on a tree that's already converted. The `@nx/nx-plugin-checks` lint rule checks that the entry points at a real file.

Anything else needs no migration. That includes a fix, or a new option whose default keeps today's output.

### Trying a change end to end

The end-to-end script packs both packages and runs the real create flow from the tarballs, the way a user would:

```bash
# react-vite + express
node tools/e2e-create.mjs --pm=pnpm

node tools/e2e-create.mjs --pm=npm --frontend=next --backend=nest

# AI PR review on (generated only, no secret); CI's pnpm leg runs this way
node tools/e2e-create.mjs --pm=pnpm --review
```

A second script covers a workspace nx-archweave did not create. Nx's own Expo preset makes the workspace, then the packed plugin is added and `init` detects the framework:

```bash
node tools/e2e-existing.mjs --frontend=expo

# on another Nx version, for example the next major before CI covers it (an exact version,
# a prerelease such as 24.2.0-beta.2 too)
node tools/e2e-existing.mjs --frontend=expo --nx=23.3.3
```

Both scripts print how long each step took when they finish (and the steps that passed when one fails). In CI the same table lands in the job summary, so a slow leg shows where its time goes. The create step is broken down further: with `CREATE_NX_ARCHWEAVE_TIMINGS=1` set, as `e2e-create.mjs` sets it, the CLI prints how long each of its own steps took.

Run the scripts from a plain terminal. `create-nx-workspace` builds a different workspace when it finds an AI coding agent's environment variables.

To try a build by hand:

```bash
cd packages/nx-plugin && npm pack --pack-destination /tmp && cd -
npx create-nx-archweave demo --preset=quick-start --frontend=react-vite \
  --plugin-source=/tmp/clearlydev-nx-archweave-*.tgz
```

## CI

Every pull request runs:

- build/test/lint/typecheck/bundle on Node 22 and 24
- the packed-tarball smoke test
- `npm publish --dry-run`
- the real create-flow E2E across npm, pnpm, yarn (berry and classic), bun, Windows and next × nest
- the existing-workspace E2E on an Expo workspace made by Nx

Any failure fails its check, and the first line of the failure says whether it is upstream (create-nx-workspace, Nx's generators, the workspace install) or ours. A nightly run repeats the matrix. A change that touches only documentation starts no CI.

An Nx version bump (`VALIDATED_CREATE_NX_WORKSPACE_VERSION`) runs the CI workflow by hand with `legs=all` before merging.

### Nx canary

A separate workflow, `.github/workflows/nx-canary.yml`, watches Nx releases every night (21:00 UTC, after CI's nightly run) and blocks nothing: its checks aren't CI's.

- It runs two legs on `create-nx-workspace@latest`, and on `@next` while that is newer: `e2e-existing.mjs --nx=<version>`, and `e2e-create.mjs` (pnpm, React (Vite), review, Tailwind, steiger) with the create CLI's pin swapped for that version on the runner. `node tools/nx-canary.mjs pin` makes the swap; it refuses unless exactly the one line in `plan.ts` changes, and outside GitHub Actions it refuses to touch the working tree at all.
- The legs get no secrets and a read-only token. Only the report job may write issues.
- The report files issues under the `nx-canary` label, which a maintainer creates once; without it the report fails and says so. A marker in each issue's body keys it to a version (`tools/nx-canary-issue.mjs`):
  - A version where a leg fails gets one issue with the `FAILED at:` lines. The same failure again changes nothing, a different one adds a comment, a failure after the issue was closed reopens it, and the issue closes when the version passes again or is no longer `latest` or `next`.
  - When `latest` is newer than the CLI's pin and passes both legs, an "is available" issue opens, once per version, never again for that version. It closes when the pin reaches that version or a newer passing `latest` replaces it. Raising the pin is a `fix:` pull request with a `legs=all` run, as above.
- A change to the canary or to a script it runs (`tools/nx-*.mjs`, `tools/e2e-*.mjs`) runs it on its pull request, with the report as a dry run.

Dependabot's pull requests for the review workflow's actions change only `.github/workflows/pinned-actions.yml`, the file the pins come from, so they pass without other changes. On those pull requests the `pins` job runs `node tools/sync-pins.mjs`: it checks with the GitHub API that each pin's version tag points at its SHA (following an annotated tag to its commit) and fails otherwise. Run it locally the same way; it needs the GitHub CLI, signed in.

### Dependabot pin pull requests

Dependabot opens one grouped pull request a month for minor and patch updates, at least 7 days after their release, and one per major update; security updates come as they're published (`.github/dependabot.yml`).

`.github/dependabot.yml` covers GitHub Actions only. npm dependencies get Dependabot's security updates from the repository's settings, and no version updates: Nx releases are watched by the Nx canary instead.

1. Wait for CI, including the `pins` job's tag check.
2. A maintainer reviews the change and merges it. Dependabot titles it `fix:` (`.github/dependabot.yml`), and the title stays: the pins land in generated workflows, so the change belongs in the changelog.
3. Let it ship with the next release. Release right away only for something urgent, such as a security update.

Nothing pushes to or merges a Dependabot branch on its own: that would need a token with write access running on the bot's pull request, and these pins end up in workflows that run with repository secrets.

## Releases

A maintainer releases both packages together, with the same version:

1. On an up-to-date `main`, preview with `pnpm release --dry-run`, then run `pnpm release`. Nx Release then:
   - reads the commits since the last `v*` tag
   - bumps both `package.json` files: a `feat` bumps the minor number, anything else in the changelog the patch number
   - writes the changelog section
   - commits `chore(release): v<version>` and tags that commit

   To pick the version yourself, pass it: `pnpm release 0.4.0`.
2. Run `git push --follow-tags`.
3. The Release workflow then:
   - checks the tag against both package versions and the changelog section
   - runs the gate and the tarball smoke test
   - stages the plugin and the CLI on npm, with provenance (a version that's already on npm is skipped)
   - creates the GitHub release from the changelog section

   Staged versions go public only after the maintainer approves them.

How the packages are built:

- **`tools/bundle.mjs`** uses esbuild to bundle every entry point into `dist/`, inlining the internal packages. Code the entries share goes into chunks in `dist/generators/_chunks/` (the CLI: `dist/_chunks/`), so each module ships once. Third-party code is never inlined: `@nx/devkit`, `jsonc-parser` and node builtins stay external.
- **`tools/pack-sanitize.mjs`** is a `prepack`/`postpack` pair. It strips `workspace:` ranges from the packed manifest and restores `package.json` right after. `prepack` also runs the bundle, so a stale `dist/` can never be packed.
- **`tools/verify-tarball.mjs`** packs both packages and checks each packed manifest against `tools/tarball-policy.json`: no install scripts, no `workspace:` range, no `bundleDependencies`, and no runtime dependency the policy doesn't list. A pull request that adds a runtime dependency adds it to the policy too. It then installs the packed plugin into a throwaway project and imports every generator from it.

> **Troubleshooting.** Sometimes `create-nx-workspace` fails with `ERR_PNPM_NO_MATCHING_VERSION` for a package whose version clearly exists. That means the local pnpm metadata cache is stale. Run `pnpm cache delete` and retry.
