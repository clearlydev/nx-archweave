# @clearlydev/nx-archweave

Nx plugin and CLI that set up Feature-Sliced Design (FSD) import linting, frontend/backend module boundaries and AI agent rule files. AI PR review is optional (beta).

Its generators get a workspace ready to work on with one preset:

- an FSD Lite lint rule for the frontend app's layers (`warn` or `error` by preset), plus slice generators
- frontend/backend boundaries as lint errors between the projects it tags, when there is a backend

and, each one optional:

- AI agent rules
- GitHub templates
- AI PR review (beta) with the provider you choose; Claude is the most tested provider

Starting a brand-new workspace instead? Use [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave). It creates the workspace, installs this plugin, and runs `init`, all in one command.

## Install

Run one of these at the workspace root, with the workspace's package manager:

```bash
npm install -D @clearlydev/nx-archweave        # npm
pnpm add -D @clearlydev/nx-archweave           # pnpm (with a pnpm-workspace.yaml: add -D -w)
yarn add -D @clearlydev/nx-archweave           # yarn berry (yarn 1 with workspaces: add -D -W)
bun add -d @clearlydev/nx-archweave            # bun
```

Then confirm the install. `doctor` is read-only:

```bash
npm exec nx -- g @clearlydev/nx-archweave:doctor   # npm
pnpm nx g @clearlydev/nx-archweave:doctor          # pnpm
yarn nx g @clearlydev/nx-archweave:doctor          # yarn
bun nx g @clearlydev/nx-archweave:doctor           # bun
```

- **Requirements:** Node >= 22.18, plus one of npm, pnpm >= 10, yarn (classic or berry) or bun. All four package managers are first-class. Use the latest patch release of your Node line: the [November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) is 22.23.5, 24.22.3 or 26.13.1.
- Generators detect the workspace's real package manager from its lockfiles.
- Commit the install before you run `init`: it changed `package.json` and the lockfile, and `init` runs only against a clean working tree.
- The examples below use `pnpm nx g`. With another package manager, run the same generator the way the `doctor` commands above show.
- The package ships its own code as a bundle. Its runtime dependencies are `@nx/devkit` and `jsonc-parser`, which nx already depends on at the same version.

## Quick start

Preview the full run first. This writes nothing:

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint --dryRun
```

Then run it for real:

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint
```

- This sets up the `quick-start` preset (the FSD rule as `warn`, agent rules, a PR template) without AI review.
- `--applyEslint` writes the FSD rule into the app's `eslint.config.mjs`. Without it, `init` leaves your ESLint config alone and prints the two lines to paste, so the rule isn't on until you add them. `--preset=team` is for a team repository: the FSD rule as `error`, issue templates, and AI review on (see [Presets](#presets)).
- Only the FSD rule: add `--agentRules=false --githubTemplates=false --review=false`.

- `init` runs the content generators below according to the preset (`quick-start` | `team`; `solo` is an alias of `quick-start`).
- `init` requires a clean git working tree, so a partial run can be undone exactly: the report lists the files it modified (`git restore -- …`) and the files it created.
- `--allowDirty` opts out of the clean-tree check. The report then warns you that the rollback scope is wider.
- `--locale=ko|en` sets the language of generated content. Reports are always in English.

## Generators

| Generator | What it does |
| --- | --- |
| `init` | Runs the five `add-*` generators by preset, plus `add-tailwind` and `add-storybook` when asked |
| `doctor` | Read-only diagnosis; never writes |
| `add-fsd-lite` | Wires in the FSD boundaries ESLint rule |
| `add-agent-rules` | Writes rules into each AI host's file |
| `add-github-templates` | Issue Forms, PR template, CODEOWNERS |
| `add-review` | AI PR review workflow |
| `add-backend` | Wires a backend app in |
| `add-tailwind` | Tailwind CSS v4 for a React (Vite) or Next.js app |
| `add-storybook` | Finishes an app's or a library's Nx Storybook setup for FSD |
| `add-openapi` | Types and a React Query client from an OpenAPI document (the Nest app, a URL or a file) |
| `page` / `widget` / `feature` / `entity` / `shared` | Scaffold an FSD slice or segment |
| `add-integration` | Previews a catalog plugin's install flow |
| `install-integration` | Installs a catalog plugin (with `--apply`) |
| `record-integration` | Records a plugin you installed by hand |
| `allow-builds` | pnpm only: allows skipped build scripts |

In the option lists below:

- \* marks a required option.
- † marks an option that's required until `init` has recorded it in `toolkit.config.json`. After that, if you leave it out, the generator uses the recorded value.

### `init`

A preset-driven pipeline over the five `add-*` generators: `add-fsd-lite`, `add-agent-rules`, `add-github-templates`, `add-review` and `add-backend`. `--tailwind` runs `add-tailwind` for the app, and `--storybook` runs `add-storybook` once Nx's Storybook setup is there (otherwise the report lists its steps); left out, both run again for the projects they recorded. `init` never passes `--tailwind` to `add-storybook`. After the run, `init` does a best-effort validation (actionlint, `nx graph`).

Options: `--preset`†, `--frontend`†, `--backend`, `--packageManager`, `--locale`, `--aiHosts`, `--reviewProvider`, `--fsd`, `--agentRules`, `--githubTemplates`, `--review`, `--tailwind`, `--storybook`, `--steiger`, `--applyEslint`, `--allowDirty`, `--dryRun`

### `doctor`

A read-only diagnosis. `doctor` never writes. It checks:

- workspace, package manager and framework detection
- the nx version range
- whether the boundary tags exist
- FSD-like structure
- review consistency
- drift states
- the Tailwind setup of each app `add-tailwind` recorded
- the Storybook setup of each app and library `add-storybook` recorded

Options: `--liveIntegrations`, `--json`

### `add-fsd-lite`

Wires the `archweave/fsd-boundaries` ESLint rule into the frontend app's config. The rule ships as `@clearlydev/nx-archweave/eslint`.

- With `--applyEslint`, the generator writes the config. Without it, you get a paste-ready snippet.
- An unrecognized config is never edited.
- Prints the layer guide (Next.js: `pages` → `_pages/`).
- Creates no folders.
- `--steiger` adds the official FSD linter as an opt-in `fsd-check` target (Node ≥ 22.18).

Options: `--frontend`†, `--project`, `--enforcement`, `--applyEslint`, `--steiger`, `--locale`, `--dryRun`

### `add-agent-rules`

Writes nx-archweave's rules as one marked block in the file each AI host reads:

- `CLAUDE.md` for Claude Code
- `AGENTS.md` for Codex, Cursor and Gemini CLI

The generator never touches the text around the block, so keep your team's own rules there. A block you edited by hand is kept (the report shows the difference) until `--overwriteBlock` replaces it.

Options: `--hosts`, `--teamRules`, `--overwriteBlock`, `--locale`, `--dryRun`

### `add-github-templates`

Adds GitHub Issue Forms, a PR template and CODEOWNERS. The generator always skips files that already exist.

Options: `--issue`, `--pr`, `--codeowners`, `--locale`, `--dryRun`

### `add-review`

Installs the AI PR review workflow and the `review` field in `toolkit.config.json`.

- `--provider`, `--mode`, `--maxRounds`: if you leave one out, the generator uses the value already recorded
- `--onConflict`, `--locale`, `--dryRun`

### `add-backend`

Wires a backend app in:

- a `shared-types` lib
- `scope:` tags
- boundary constraints (written only with `--applyEslint`)

If the `api` project is missing, the generator refuses and gives you the official commands to copy and paste.

Options: `--backend`\*, `--apiName`, `--frontendProject`, `--applyEslint`, `--dryRun`

### `add-tailwind`

Adds Tailwind CSS v4 to one React (Vite) or Next.js app:

- React (Vite): the `@tailwindcss/vite` plugin and `src/app/styles/index.css`, imported from the app module. If the app already loads Tailwind from a stylesheet, that file is used instead.
- Next.js: a `postcss.config.mjs` with `@tailwindcss/postcss`, and the stylesheet the root layout imports.
- An `@source` line for the workspace libraries, and the missing devDependencies.

Every file gets only the line it needs; a shape the generator doesn't recognise is left alone and the lines to add are reported. It refuses an app on Tailwind v3 or with Sass global styles, and records the app in `toolkit.config.json` so `doctor` can check it.

Options: `--project`, `--dryRun`

### `add-storybook`

Finishes Nx's Storybook setup (`@nx/storybook:configuration`, which runs first) of one React (Vite) or Next.js app for FSD:

- stories reach the whole source root (Nx's React (Vite) glob covers only `src/app/**`)
- `eslint-plugin-storybook` and a `storybook-static` ignore in the app's ESLint config (written only with `--applyEslint`)
- for an app add-tailwind recorded, the preview imports the app's Tailwind stylesheet first
- `--example`: a Button, its story and the `shared/ui` public API

Without Nx's setup it writes nothing and lists the commands, including the pnpm 11 × Next.js core-js-pure step. The app is recorded in `toolkit.config.json` so `doctor` can check it.

A React (Vite) library is taken when named with `--project` (its `.storybook/main` on `@storybook/react-vite`, or naming no framework; `@storybook/nextjs` is refused with the steps that switch it, any other framework is refused). `--tailwind` loads Tailwind in the library's Storybook (the Vite plugin in `viteFinal`, in the Vite config `viteConfigPath` names, or else in the library's one `vite.config`, a `.storybook/tailwind.css`, the preview import) and records it under `storybook.tailwind`; a rerun keeps those lines, so taking Tailwind out is by hand. `--example` is for apps.

Options: `--project`, `--example`, `--tailwind`, `--applyEslint`, `--dryRun`

### `add-openapi`

Generates types into the shared-types lib and a React Query client into one React (Vite) or Next.js app from an OpenAPI 3.0/3.1 JSON document, with orval, and chains them into Nx (`api:build → api:openapi → shared-types:generate-api → the app's build`):

- `--input=nest` (default): the Nest app writes the document without starting a server; `url`: a `fetch-openapi` target reads `OPENAPI_URL` (nothing records it); `file`: `--file=<path>` is copied once
- React (Vite): the fetcher, the query provider and, with `nest`, the `/api` dev proxy; Next.js: the fetcher, a Route Handler proxy in `shared/proxy` that reads `API_URL` per request, and the query provider in `app/query-provider.tsx`
- the api keeps using its own DTOs (a lint rule for `<pkg>/generated`); the frontends import generated types from `<pkg>/generated`
- `orval`, `@tanstack/react-query` and, for `nest`, `@nestjs/swagger` in package.json, with the install command to run; pnpm records `esbuild` and `@scarf/scarf` as not allowed builds

Checked on Nest 12.6.3, Next.js 16.4.6 and orval 8.51.0. See [the generators guide](https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md#add-openapi) for the CI check, the proxy's rules and the refusals.

Options: `--project`, `--input`, `--file`, `--dryRun`

### `page` / `widget` / `feature` / `entity` / `shared`

`page`, `widget`, `feature` and `entity` scaffold a slice: `index.ts` + `model/`, plus `--segments` extras. `shared` scaffolds a purpose-named segment instead. Each generator writes to its own layer in the app:

- `page` → `src/pages` (`_pages` on Next.js)
- `widget` → `src/widgets`
- `feature` → `src/features`
- `entity` → `src/entities`
- `shared` → `src/shared`

All five generators create the layer directory if it's missing, skip slices that have the same name, and check that `--publicApiName` is a usable identifier.

- Options: `--name`\*, `--publicApiName`, `--segments`, `--project`, `--locale`, `--dryRun`
- `--segments` isn't available on `shared`, because there the segment is the name.
- `page` also takes `--frontend`.

### `add-integration`

**Preview only.** Shows a catalog plugin's official install flow: source, license, manual steps and uninstall. `add-integration` installs nothing and writes nothing.

Options: `--tool`\*, `--target`, `--scope`, `--versionRange`, `--dryRun`

### `install-integration`

With `--apply`, `install-integration`:

- runs the host's official CLI install of a catalog plugin (project scope by default)
- re-verifies the install live
- records the manifest entry
- declares the tool in `toolkit.config.json`

Without `--apply`, you get a preview.

Options: `--tool`\*, `--target`, `--scope`, `--versionRange`, `--apply`

### `record-integration`

Verifies a manually completed install live. With `--apply`, it records exactly one entry in `archweave-integrations.json`, and only when the authoritative signal succeeds.

Options: `--tool`\*, `--target`, `--apply`

### `allow-builds`

pnpm only. Allows dependency build scripts that pnpm skipped or was told to deny. With `--apply`, `allow-builds` sets those packages to `true` in `pnpm-workspace.yaml` and runs `pnpm rebuild`. Without `--apply`, you get a preview.

Options: `--packages`\*, `--apply`

## Presets

| | `quick-start` | `team` |
| --- | --- | --- |
| FSD Lite | on | on |
| FSD rule severity | `warn` | `error` |
| Agent rules | the AI hosts' files | the AI hosts' files + Team Rules section |
| GitHub templates | PR only | Issue + PR |
| Review default | off (opt-in) | on |
| Review mode | `fast` | `standard` |

Explicit flags always win over preset defaults. `solo` is an alias of `quick-start`: it still works and gets quick-start's defaults. Turning review off never removes a review workflow a workspace already has; update it with `add-review`.

## AI PR review (optional, beta)

`add-review` adds a GitHub Actions workflow that reviews each pull request with the provider you pick. The feature is in beta; `claude` (default) is the most tested provider.

- Off: no review files at all.
- On: until you register the provider's secret, the `review` check ends green with a notice. After that, it fails on a blocking finding (P0/P1) or when the review leaves no verdict it can read, so it can be a required check.
- It doesn't replace a person's review: keep a person's approval required on pull requests.

Setup step by step, each provider's secret and status, when the check is green or red, and troubleshooting: [Automated PR review](https://github.com/clearlydev/nx-archweave/blob/main/docs/pr-review.md) ([Provider status](https://github.com/clearlydev/nx-archweave/blob/main/docs/pr-review.md#provider-status)).

## Behavioral contracts

Every generator keeps four promises:

- `--dryRun` previews fully and writes nothing.
- Running it again against identical content reports "no change".
- A failed precondition produces a refusal report, not an exception.
- Conflicts are never silently overwritten.

## Optional plugins per AI host (experimental)

Three generators work with plugins from a reviewed **catalog**:

- `add-integration` previews a plugin.
- `install-integration` installs a plugin (with `--apply`).
- `record-integration` records a plugin.

Installs go through the AI host's own official installer, in project scope by default.

- The catalog is data. Claude Code is the only host with an adapter today, and [ponytail](https://github.com/DietrichGebert/ponytail) is its first entry.
- Recording requires the live `claude plugin list --json` signal to confirm that the plugin is installed **and** enabled.
- A disabled plugin, an ambiguous match or a CLI error produces zero writes, never a false "verified".
- `doctor` reports the declared, recorded and detected state of each plugin. `--liveIntegrations` re-verifies live.
- Nothing here runs unless you ask.

## More

Full documentation and the Korean README live in the [repository](https://github.com/clearlydev/nx-archweave).

## Contributing

- `nx build @clearlydev/nx-archweave` runs tsc, for local dev and typecheck.
- `nx test` runs Jest.
- `nx bundle` (depends on `build`) produces the publishable esbuild bundle in `dist/`. Internal workspace packages are inlined, so the tarball carries no `workspace:` deps.
- `prepack` re-runs `bundle` and strips `workspace:` ranges from the packed manifest only. It's interruption-safe: `postpack` restores the on-disk `package.json`.
- To verify a release candidate, run `node tools/verify-tarball.mjs` at the repo root.

## License

MIT
