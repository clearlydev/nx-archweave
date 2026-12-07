# Getting started

English | [한국어](ko-KR/getting-started.md)

You can create a new Nx workspace with the `create-nx-archweave` CLI, or add the plugin to a workspace you already have. This page covers installation, requirements, package-manager quirks, the CLI's questions and flags, and the steps the CLI runs.

## Installation

### New workspace

You don't need to install anything first. Run the CLI through `npx`:

```bash
npx create-nx-archweave my-app
```

### Existing Nx workspace

Not an Nx workspace yet? Run `nx init` in the repository first, at the Nx version create-nx-archweave validates — it turns a plain app repository into one (and rewrites some `package.json` scripts to go through Nx). To get the exact commands for the repository's package manager, run `create-nx-archweave` in it: it changes nothing there, and prints `nx init`, the plugin install and a `--dryRun` of `init`. Don't run `create-nx-archweave` inside it: that makes a second, nested workspace, and the CLI stops unless you pass `--allow-nested`.

Add the plugin as a dev dependency at the workspace root. That's where Nx plugins belong. Use the workspace's package manager:

```bash
npm install -D @clearlydev/nx-archweave        # npm
pnpm add -D @clearlydev/nx-archweave           # pnpm (with a pnpm-workspace.yaml: add -D -w)
yarn add -D @clearlydev/nx-archweave           # yarn berry (yarn 1 with workspaces: add -D -W)
bun add -d @clearlydev/nx-archweave            # bun
```

Then check the install. This only reads, it doesn't change anything:

```bash
npm exec nx -- g @clearlydev/nx-archweave:doctor   # npm
pnpm nx g @clearlydev/nx-archweave:doctor          # pnpm
yarn nx g @clearlydev/nx-archweave:doctor          # yarn
bun nx g @clearlydev/nx-archweave:doctor           # bun
```

Commit the install before you run `init`. `init` runs only against a clean working tree, and installing the plugin changed `package.json` and the lockfile:

```bash
git add package.json <lockfile> && git commit -m "chore: add @clearlydev/nx-archweave"
```

The examples below use `pnpm nx g`. With another package manager, run the same generator the way the block above shows.

> [!NOTE]
> The plugin ships its own code as a bundle. Its runtime dependencies are `@nx/devkit` and `jsonc-parser`, which nx itself already depends on at the same version, so adding the plugin doesn't pull a tree of transitive packages into your workspace.

## Requirements

- **Node** >= 22.18. Use the latest patch release of your Node line: the [November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) is 22.23.5, 24.22.3 or 26.13.1.
- **A package manager:** **npm**, **pnpm >= 10**, **yarn** (classic 1.x or berry 2+) or **bun**. All four are first-class, and none of them is the default.

### Which package manager is used

| Situation | Used |
| --- | --- |
| You pass `--package-manager=npm\|pnpm\|yarn\|bun` | That one. It always wins, and you aren't asked. |
| In a terminal | The one you pick when the CLI asks |
| No terminal (CI, agents) | The launching manager, else npm |

- In a terminal, the CLI lists only the managers you have installed.
- It preselects the one you launched it with: `npx` → npm, `pnpm dlx` → pnpm, `yarn dlx` → yarn, `bunx` → bun.
- Without a terminal, it falls back to npm when it can't detect the launching manager.

Every generated command, workspace registration and review workflow then follows that choice. The generators detect the workspace's real package manager from its lockfiles. So even if the package manager recorded in `toolkit.config.json` drifts, the generators still write the right files.

## Package-manager notes

### yarn

- yarn berry workspaces use `nodeLinker: node-modules`, not Plug'n'Play. `create-nx-workspace` writes that setting itself.

> [!NOTE]
> Yarn 4 holds back package versions that are less than a day old (`npmMinimalAgeGate`, 1440 minutes by default). So for the first 24 hours after a release, yarn can't resolve the new version. That applies to `yarn dlx create-nx-archweave` and to the plugin install inside a yarn workspace. Wait a day, or set `YARN_NPM_MINIMAL_AGE_GATE=0` for that one run.

### bun

- bun silently blocks the install scripts of dependencies that aren't on its trusted list.
- In an Nx workspace, that's typically `@swc/core`'s postinstall. The workspace builds without it.
- The CLI's last bun step prints `bun pm untrusted`. The blocked scripts stay blocked.
- With Next.js, the web app's `test` can't start under bun's isolated install (see [Known issues](#known-issues-in-generated-workspaces)).

To allow one of them, run this inside the workspace:

```bash
bun pm trust <package>
```

### pnpm 11

pnpm 11 stops an install when a dependency's build script has no allow/deny decision in `pnpm-workspace.yaml` (`ERR_PNPM_IGNORED_BUILDS`). Nx's next preset hits this during its own install. pnpm 10 isn't affected.

- That's why the CLI runs its pnpm steps with this check turned off.
- In its last step, the CLI records every build script pnpm skipped as **not allowed**. It uses pnpm's own command for that: `pnpm approve-builds '!<package>'`. No third-party install script runs until you say so.
- The success report names those packages.

To allow one of them later, run this inside the workspace:

```bash
pnpm nx g @clearlydev/nx-archweave:allow-builds --packages=<package> --apply
```

The generator sets `<package>: true` under `allowBuilds` and runs `pnpm rebuild <package>`. You need the generator for this because `pnpm approve-builds` no longer lists a package once it's denied.

## AI coding tools

The CLI also asks which **AI coding tools** you use: Claude Code, Codex, Cursor, Gemini CLI, or more than one (`--ai-hosts=claude-code,cursor`). Without a terminal, it picks Claude Code. The tools you pick decide three things:

| Setting | Decided by the picked tools |
| --- | --- |
| Agent-rules files | `CLAUDE.md` for Claude Code, `AGENTS.md` for the others |
| Nx's own AI setup | `create-nx-workspace --aiAgents`: up to Nx 24.1 it also adds a block of Nx guidelines to the same files; from Nx 24.2 it sets up Nx's agent plugins instead, and Nx's migration removes that block |
| Default review provider | The first tool you picked |

With no tool picked, the CLI passes `--aiAgents=none`. Otherwise Nx would add files for whichever agent it detects in the environment.

### Agent rules

- nx-archweave puts its rules into `CLAUDE.md` and/or `AGENTS.md` as one marked block (`<!-- nx-archweave:agent-rules start hash=… -->` … `end -->`).
- The start marker records a hash of the block. If you edit the block (for example, fill in a TODO), a rerun keeps your version and shows what it would have written. Pass `--overwriteBlock` to replace it. Reformatting isn't an edit: the hash covers the block's words and their order, so Prettier or `nx format` adding blank lines or indenting a line leaves the block ours, and a rerun updates it.
- nx-archweave writes only between its own markers: Nx's block, where Nx still writes one, and anything you write around the nx-archweave block stay as they are.
- Write your team's own rules outside the block, above or below its markers. A later run (after an upgrade, say) updates the block and leaves that text alone. An edit inside the block stops those updates: the block stays as you left it until `--overwriteBlock` replaces it, your edit included.
- If a file still has the block but none of your picked hosts reads that file, the block stays until you remove it.

To change the hosts later, run `add-agent-rules`. It records the new hosts in `toolkit.config.json`.

```bash
nx g @clearlydev/nx-archweave:add-agent-rules --hosts=…
```

### Installed tools and catalog plugins

- The question shows which of the four tools are installed on this machine. The CLI checks `claude`, `codex`, `cursor-agent` and `gemini` with `--version`.
- A tool that can't run counts as not found. You can still select all four tools either way.
- The CLI doesn't ask about [catalog plugins](plugins.md). To install one with the workspace, pass `--plugins=ponytail`; each one becomes a final `install-integration --scope=project --apply` step. Or add one later in the workspace with `install-integration`.
- If that step fails, the workspace is still complete, and the report gives you the command to retry.

## Quick start

### A brand-new workspace (CLI)

```bash
npx create-nx-archweave my-app \
  --preset=quick-start --frontend=react-vite --review
```

The CLI prints its steps up front, then runs them with the package manager you chose:

| Step | What it runs |
| --- | --- |
| 1 | `create-nx-workspace --preset=empty` |
| 2 | `nx add @nx/react` |
| 3 | `nx g @nx/react:app apps/web` |
| 4 | The plugin install |
| 5 | The plugin's `init` generator |

With npm, the steps are:

```bash
npx -y create-nx-workspace@24.1.1 my-app \
  --preset=empty --pm=npm --nxCloud=skip --skipGitHubPush --interactive=false
npm exec nx -- add @nx/react
npm exec nx -- g @nx/react:app apps/web --bundler=vite --linter=eslint \
  --style=css --unitTestRunner=vitest --e2eTestRunner=none --routing=false
npm install -D @clearlydev/nx-archweave@^<cli-version>
npm exec nx -- g @clearlydev/nx-archweave:init \
  --preset=… --frontend=… --backend=… --locale=… \
  --allowDirty=true
```

With pnpm, steps 3 and 5 take the same flags as the npm commands above:

```bash
pnpm dlx create-nx-workspace@24.1.1 my-app \
  --preset=empty --pm=pnpm --nxCloud=skip --skipGitHubPush --interactive=false
pnpm nx add @nx/react
pnpm nx g @nx/react:app apps/web …
pnpm add -D -w @clearlydev/nx-archweave@^<cli-version>
pnpm nx g @clearlydev/nx-archweave:init …
```

- For `--frontend=next`, step 1 is `--preset=next --appName=web --e2eTestRunner=none`, which already holds the app, so steps 2 and 3 don't run.
- `--tailwind` adds `--tailwind=true` to step 5: `init` runs `add-tailwind`.
- `--steiger` adds `--steiger=true` to step 5: `init` passes it to `add-fsd-lite`.
- `--storybook` adds three steps after `init`: `nx add @nx/storybook`, `nx g @nx/storybook:configuration <app> --uiFramework=@storybook/react-vite` (Next.js: `@storybook/nextjs`) `--no-interactive`, and `nx g @clearlydev/nx-archweave:add-storybook --project=<app> --example --applyEslint`.
- An install follows each of these three options, right after `init` for `--tailwind` and `--steiger` and right after `add-storybook` for `--storybook` (`pnpm install --no-frozen-lockfile` with pnpm, `install` with the others): each adds dependencies to `package.json` without installing them, and the next `pnpm nx` would otherwise install them itself, which fails in CI.
- With `--backend`, the same install also runs right after `init`: add-backend, inside `init`, adds the shared-types dependency to the apps it wires.
- pnpm adds a last step. It records the dependency build scripts pnpm skipped (see [pnpm 11](#pnpm-11)).
- bun adds a last step too. It lists the install scripts bun blocked, with `bun pm untrusted`.

**Why react-vite starts from the empty preset.**

- `--preset=react-monorepo` turns into a download of Nx's react template whenever `create-nx-workspace` detects an AI agent in the environment (Claude Code, Codex, Cursor, …). That template is a demo shop, and it follows its repository's latest commit, Nx version included.
- `--preset=empty` is never redirected and downloads nothing. The workspace stays on the `create-nx-workspace` version the CLI pins, the one its end-to-end gate validated, and `nx add` installs `@nx/react` at that same version.
- The app comes from Nx's own `@nx/react:app` generator, with every option it would otherwise ask about. It has no e2e project (see [Adding e2e tests](#adding-e2e-tests)).

**What the CLI does and doesn't do:**

- It never re-implements `create-nx-workspace`, and it never commits for you.
- It asks for anything you don't pass as a flag. `quick-start` keeps the questions to a minimum on purpose.
- If a step fails, the CLI stops right away and tells you how to recover. It leaves the created directory in place and never deletes it for you.
- It also prints the remaining steps, from the failed one on, as commands in order. It only prints them: fix the cause, then run them yourself.

### After it's created: the first five minutes

When it finishes, the CLI prints these steps as "Next steps", grouped the same way. `npx nx` works with any package manager; the CLI prints the form for the one you chose (`pnpm nx`, `npm exec nx --`, `yarn nx`, `bun nx`). The web app project is `@<name>/web` and the API `@<name>/api`, where `<name>` is the workspace name (in Nx's backend-only Nest workspace the API is `api`).

1. Go into the workspace.

   ```bash
   cd my-app
   ```

2. Commit what was generated. The CLI never commits for you, so look at the `init` report first.

   ```bash
   git add -A && git commit -m "chore: initial commit"
   ```

3. **Check:** run the lint and the tests. A fresh workspace passes both (with bun and Next.js, see [Known issues](#known-issues-in-generated-workspaces)).

   ```bash
   npx nx run-many -t lint,test
   ```

4. **Start developing:** start the web app's dev server. With a backend, start the API in another terminal; both keep running.

   ```bash
   npx nx run-many -t dev
   npx nx serve @my-app/api
   ```

   Then add your first slice. Slices go into the FSD layers under `apps/web/src`, and the layer folder appears with its first slice:

   ```bash
   npx nx g @clearlydev/nx-archweave:feature --name=counter
   ```

   An import that breaks the layer rules shows up in `nx lint` and in your editor's ESLint, as a warning on `quick-start` and an error on `team`. See [FSD Lite](fsd-lite.md).

5. **Optional:** see how the projects depend on each other, in the browser. `--focus` narrows it to one project and what it touches:

   ```bash
   npx nx graph
   npx nx graph --focus=@my-app/web
   ```

   Add AI PR review later if you want it: [Automated PR review](pr-review.md#set-it-up).

### Security warnings after install

Right after create, `npm install` (or another manager's audit) may report vulnerabilities. Most come from the app framework (Next.js, for example) and from Nx's own tools. What nx-archweave brings is small:

- **The plugin itself** depends on two packages: `@nx/devkit`, which Nx already brings, and `jsonc-parser`.
- **`create-nx-archweave`** adds the Nx plugin for the stack you pick (`@nx/react`, `@nx/express` or `@nx/nest`), through Nx's own commands.
- **Options add what they set up:** `add-fsd-lite --steiger` adds `steiger` and `@feature-sliced/steiger-plugin` as dev dependencies. AI tool plugins (`--plugins`, `install-integration`) go into the AI tool, not into the workspace's dependencies.

To see where a warning comes from:

1. List them.
2. Find which package brought the vulnerable one in.
3. If it's a package your app uses directly (like `next`), upgrade it in the app, within the range your Nx version supports. If Nx brought it, upgrade Nx with `npx nx migrate latest`.

| Package manager | List | Who brought it in |
| --- | --- | --- |
| npm | `npm audit` | `npm explain <package>` (same as `npm why`) |
| pnpm | `pnpm audit` | `pnpm why <package>` |
| yarn 1 | `yarn audit` | `yarn why <package>` |
| yarn 2+ | `yarn npm audit --all --recursive` (all workspaces, and the dependencies of dependencies) | `yarn why <package>` |
| bun | `bun audit` | `bun why <package>` |

> [!WARNING]
> Don't run the automatic fix with its force option. `npm audit fix --force` has proposed moving Nx packages back to an old major version, which breaks the workspace. `bun audit fix --latest` also crosses major versions. Upgrade the packages yourself instead.

### Adding a backend

With `--backend=express|nest`, the plan gets two official steps:

```bash
pnpm add -D -w @nx/<backend>@<the workspace's exact nx version>
pnpm nx g @nx/<backend>:application apps/api --frontendProject=<detected app> --unitTestRunner=vitest --e2eTestRunner=none
```

- Nx still does the generating. After that, init wires shared-types and scope tags, and writes the boundary constraints.
- On this path, `--applyEslint=true`, because the CLI just created the workspace.

- **Either frontend, either backend:** Both official steps run. `apps/api` goes beside `apps/web`, and `--frontendProject` comes from the web app's package name.
- **express:** The api gets express 5, which `@nx/express` installs. Nx 24's `@nx/react` no longer peers on express 4, so every frontend and package manager ends on the same major.

Both frontends put the app in `apps/web` and have no api. That's why both official steps run, whichever backend you pick. If an `apps/api` is somehow there already, the CLI stops and points you at `add-backend`.

### A typed API client

With a backend, `add-openapi` turns the API's OpenAPI document into types in shared-types and a React Query client in the web app:

```sh
pnpm nx g @clearlydev/nx-archweave:add-openapi            # the Nest app's document
pnpm nx g @clearlydev/nx-archweave:add-openapi --input=url # any backend: fetch-openapi reads OPENAPI_URL
```

Then run the install its report prints, wrap the app in the provider it names, and run `pnpm nx run <shared-types>:generate-api`. From then on the app's build regenerates the client when the document changes. The details are in [add-openapi](generators.md#add-openapi).

### Adding e2e tests

The CLI creates no e2e project on any path, because Nx's Playwright setup downloads browsers to your machine, outside the workspace. When you want browser tests, add them with Nx's own generator, as [Nx's Playwright guide](https://nx.dev/docs/technologies/test-tools/playwright/introduction) shows:

```bash
pnpm nx add @nx/playwright
pnpm nx g @nx/playwright:configuration --project=<web project> \
  --webServerCommand="npx nx run <web project>:preview" \
  --webServerAddress=http://localhost:4300 --skipInstall
pnpm exec playwright install   # downloads the browsers, when you choose to
```

- `<web project>` is the `name` in `apps/web/package.json`, for example `@my-app/web`. On Next.js, use `<web project>:dev` and `http://localhost:3000`, the server Nx's own Next.js e2e setup points at.
- `--skipInstall` keeps the generator from downloading browsers. The last command does that when you're ready.

Measured on a React + Vite app with Nx 24.0.1, the generated setup needs one edit before `lint` passes: in `apps/web/eslint.config.mjs`, limit Playwright's rules to the e2e folder. Replace `playwright.configs['flat/recommended'],` with `{ ...playwright.configs['flat/recommended'], files: ['e2e/**/*.ts'] },`. Otherwise they also lint the app's own unit tests.

For the api, Nx 24.0 has no public generator that adds an e2e project to an existing app. Its backend generators create one only together with the app.

### Known issues in generated workspaces

The first two come from Nx's generated setup, not from nx-archweave. They show up on create-nx-workspace 23.3.0 and 24.0.1 alike (measured 2026-10-25).

- **`typecheck` and `build` in one run can fail with TS6305.** Nx's generated app tsconfigs keep the typecheck output (`.d.ts` files and `tsbuildinfo`) in the app's `dist`, which `build` empties. When both run at once, typecheck can find its output gone: `TS6305: Output file '…/dist/….d.ts' has not been built from source file`. It's intermittent. Run them in two steps, `nx run-many -t build` and then `nx run-many -t typecheck`, or rerun. Related Nx issue: [nrwl/nx#36744](https://github.com/nrwl/nx/issues/36744).
- **bun + Next.js: the web app's `test` can't start.** Its jest config transforms with `@nx/react/plugins/jest`, and bun's default isolated install doesn't put `@nx/react` at the root, because it only arrives through `@nx/next`. Jest then reports `Module @nx/react/plugins/jest in the transform option was not found`. No Nx issue was found for it. In our measurement, installing with bun's hoisted linker (`bun install --linker hoisted`) avoided it.
- **A Next.js app can't import a value from shared-types whose entry re-exports by relative path.** Turbopack can't resolve that path: a value export (an enum or a `const`) fails the build with `Can't resolve './lib/api-types.js'`; types are fine. Two kinds of workspace have that entry:
  - Made with 0.7: run `add-backend` again (or `init`, which runs it). It rewrites the entry while the entry and its package.json `exports` are still the 0.7 template. Otherwise `doctor`'s `shared-types-entry` check gives the lines to change.
  - Linked through `tsconfig.base.json` paths (classic and integrated layouts): the entry keeps relative re-exports, because the package's subpaths aren't in that alias, so importing a value into a Next.js app isn't supported there. Keep shared-types to types, or import them with `import type`.

  Workspaces made with 0.8.0 or later in the workspace-package layout re-export through package subpaths and aren't affected.

### Backend-only workspaces

Use `--frontend=none --backend=express|nest`. The frontend question offers `none` too.

- Nx's own preset builds the api (`create-nx-workspace --preset=<backend> --appName=api --e2eTestRunner=none --unitTestRunner=vitest` → `apps/api`). So you don't need the two official steps above.
- init skips FSD, because there's no frontend to structure.
- `add-backend` wires the api alone: `scope:backend`, `libs/shared-types` and the same deny rules. Those deny rules then guard whichever frontend joins later.

The two presets differ:

| Preset | Workspace | What wires `shared-types` |
| --- | --- | --- |
| express | package-based | the workspace link |
| nest | integrated (no workspace packages) | a `tsconfig.base.json` paths alias |

If you run `add-backend` by hand on such a workspace, you get the same result.

### CLI flags

| Flag | Values |
| --- | --- |
| `<name>` | Positional: the workspace directory name |
| `--preset` | `quick-start` \| `team` (`solo`: the same as `quick-start`) |
| `--frontend` | `react-vite` \| `next` \| `none` |
| `--backend` | `express` \| `nest` \| `none` |
| `--locale` | `ko` \| `en` |
| `--review` / `--no-review` | — |
| `--review-provider` | `claude` \| `gemini` \| `gpt` \| `cursor` (beta; not offered in the questions) |
| `--tailwind` / `--no-tailwind` | — (React + Vite or Next.js) |
| `--storybook` / `--no-storybook` | — (React + Vite or Next.js) |
| `--steiger` / `--no-steiger` | — (React + Vite or Next.js) |
| `--plugin-source` | Package spec, path, or tarball |
| `--allow-nested` | Create the workspace even inside a git repository or a folder with a `package.json`. Without it the CLI stops there and points you to `nx init` for an existing repository |
| `--ai-hosts` | `claude-code`, `codex`, `cursor`, `gemini-cli` |
| `--plugins` | Catalog ids (`ponytail`), or `none` |
| `--package-manager` | `npm` \| `pnpm` \| `yarn` \| `bun` |
| `-h`, `--help` / `-v`, `--version` | — |

Each question you leave to the CLI is a numbered list with a short description per option and the default in brackets: type the number or the name, or press Enter for the default. A wrong answer shows `Type a number or a name from the list.` and the same question again. Pressing Enter all the way gives `quick-start`, `react-vite`, no backend and `en`.

When stdin isn't a TTY and a required input is missing, the CLI fails fast with a clear message. It doesn't hang, and it doesn't silently exit with success.

#### `--preset`

- If you leave it out, the CLI asks. Enter means `quick-start`.
- `quick-start` — to try it out or for a project of your own. The FSD rule warns, agent rules, a PR template; AI review only if you answer "y".
- `team` — a shared repository. The FSD rule fails the lint, agent rules with a Team Rules section, issue and PR templates, and AI review on (`standard` mode).
- Not sure? Start with `quick-start`: you can change any of it later with the generators. The full table is in [Presets](generators.md#presets).

#### `--frontend`

- If you leave it out, the CLI asks. Enter means `react-vite`.
- `none` means a backend-only workspace. It needs `--backend`.

#### `--backend`

- If you leave it out, the CLI asks. Enter means no backend; for a backend-only workspace there is no default.
- A backend adds `apps/api`, plus shared-types and **enforced** boundaries.

#### `--locale`

- If you leave it out, the CLI asks. Enter means `en`.
- With `quick-start` and no terminal it is `en` without asking.

#### `--review` / `--no-review`

If you pass neither flag:

- `quick-start` asks y/N, and Enter means no. Without a terminal, review stays off.
- `team` turns review on.

AI review needs a provider API key and a repository secret, so it is off unless you ask for it. Add it to the workspace later with `npx nx g @clearlydev/nx-archweave:add-review` (preview with `--dryRun` first); the CLI prints the same hint when review is off.

#### `--review-provider`

- The CLI asks when review is on. Pick by number.
- Enter picks the provider of the first AI tool you chose, for example Codex → GPT. Cursor maps to Claude: the `cursor` provider is picked only with `--review-provider=cursor`.
- Without a terminal, the CLI uses that same default.
- The CLI refuses this flag when review ends up off.

#### `--tailwind` / `--no-tailwind`

- Tailwind CSS v4 for the app: `init` runs `add-tailwind` (the Vite plugin or PostCSS config, the stylesheet, one `@source` for the libraries) and records the app in `toolkit.config.json`.
- Only for `react-vite` and `next`. With `--frontend=none` the CLI refuses the flag.
- If you pass neither flag, the CLI asks y/N, and Enter means no. Without a terminal it stays off.

#### `--storybook` / `--no-storybook`

- Storybook for the app. After `init`, the CLI runs Nx's own setup (`nx add @nx/storybook`, then `@nx/storybook:configuration` with `@storybook/react-vite` or `@storybook/nextjs`), then `add-storybook` with an example story in `shared/ui` and the ESLint lines, and installs what they added.
- With `--tailwind` too, the Storybook preview imports the app's Tailwind stylesheet.
- Only for `react-vite` and `next`, asked y/N like `--tailwind`.

#### `--steiger` / `--no-steiger`

- steiger, the official FSD linter, as the app's `fsd-check` target: `init` passes `--steiger` to `add-fsd-lite`, which writes `steiger.config.mjs`, the target and two devDependencies, and the CLI installs them. See [Optional: steiger](fsd-lite.md#optional-steiger).
- The printed next steps then include `nx run-many -t fsd-check`. On a new workspace it reports 0 errors; the `insignificant-slice` warnings on new slices (nothing imports them yet) are expected.
- Only for `react-vite` and `next`, asked y/N like `--tailwind`.

#### `--plugin-source`

- Overrides what step 2 installs.
- The default is the plugin release this CLI matches, `^<CLI version>`.
- Use it to pin a version (`@clearlydev/nx-archweave@1.2.3`) or to point at a local build.

#### `--ai-hosts`

- Takes a comma-separated list.
- If you leave it out, the CLI asks. Pick by number. Enter picks Claude Code.
- Without a terminal, the CLI uses Claude Code.

#### `--plugins`

- Takes a comma-separated list of catalog ids, or `none`.
- If you leave it out, the CLI asks once for each picked host that's installed. Pick by number. Enter picks none.
- Without a terminal, the CLI installs none.
- Each plugin must belong to a host you picked.

#### `--package-manager`

- If you leave it out, the CLI asks. It lists the installed managers that can create the workspace and preselects the launcher.
- Without a terminal, the CLI uses the launcher, else npm.

### An existing workspace (plugin)

Read-only diagnosis:

```bash
pnpm nx g @clearlydev/nx-archweave:doctor
```

CI gate:

```bash
pnpm --silent nx g @clearlydev/nx-archweave:doctor --json --quiet |
  jq -e '.overallStatus == "safe" or .overallStatus == "manual-review-required"'
```

> [!TIP]
> - `--silent` keeps the package manager's own messages off stdout, so `jq` reads only the report. pnpm 11 can print a dependency check before `pnpm nx` runs (seen in Nx's backend-only Nest workspace), and yarn 1 prints a banner. Use `yarn --silent nx g …` on yarn 1. In workspaces created by create-nx-archweave, yarn berry, npm (`npm exec nx --`) and bun print nothing extra.
> - If the gate fails with no output, run the same command without `--silent` to see why (pnpm prints its own errors, like an outdated lockfile, on stdout).

Preview `init` with `--dryRun`, then run it. This sets up the `quick-start` preset (the FSD rule as `warn`, agent rules, a PR template) without AI review:

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint --dryRun
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint
```

- `--applyEslint` writes the FSD rule into the app's `eslint.config.mjs`. Without it, `init` leaves your ESLint config alone and prints the two lines to paste, so the rule isn't on until you add them. A config shape it doesn't recognize is never edited; you get the lines to paste then too.

- `--preset=team` is for a team repository: the FSD rule as `error`, issue templates, and AI review on. See [Presets](generators.md#presets).
- Only the FSD rule: add `--agentRules=false --githubTemplates=false --review=false`.
- Add AI review later with `add-review` (see [Automated PR review](pr-review.md#set-it-up)).

Your layout doesn't need to be Nx's default. `init` and `doctor` read the projects from your Nx configuration: a frontend in `web/`, at the workspace root, or one whose `sourceRoot` is the project folder itself all work. With more than one frontend, name them, and pass `--frontend` too (init reads the framework from the workspace only when it has one frontend app):

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=team --frontend=next --project=web,admin --strict
```

If the app already follows its own FSD conventions (slice groups like `features/mypage/order`, files imported directly from `shared`, its own boundary tags), describe them in `toolkit.config.json` before you turn on enforcement — see [FSD Lite](fsd-lite.md#policy-how-strictly-the-tree-is-read) and [Boundaries](boundaries.md). `doctor` suggests the `sharedPublicApi` value that fits your imports. For violations that already exist, ESLint's bulk suppressions (`eslint --suppress-all`) keep them out of the way while new ones fail. The steps are in [Adopting it in an existing app](fsd-lite.md#adopting-it-in-an-existing-app).

> [!IMPORTANT]
> `init` needs a clean git working tree, so a partial run can be undone exactly. On a dirty tree it lists the uncommitted files and exits non-zero. Right after the plugin install, when only `package.json` and the lockfile changed, it also prints the command that commits them. When a section aborts, init exits non-zero and the report lists what the run wrote: a `git restore -- <files>` line for the files it modified, and the files it created, which you delete yourself (`git clean -n` lists them first). Pass `--allowDirty` to skip the clean-tree check. The report then warns you that restoring a modified file also reverts the changes you had made to it before.

## Removing nx-archweave

What nx-archweave generates is ordinary code and configuration: slices, `shared-types`, boundary tags and deny rules, templates. After setup, two places still load the package:

- each frontend app's `eslint.config.mjs` imports `fsdBoundaries` from `@clearlydev/nx-archweave/eslint`, so lint fails once the package is gone.
- the AI review workflow's `review` job runs the package's `archweave-review-verdict`. Without it, the job reports `The verdict tool is not installed in this workspace` and the check fails.

So take those two out first, then the package:

1. **The FSD rule.** In each app's `eslint.config.mjs`, delete the `fsdBoundaries` import and its `...fsdBoundaries({...})` entry. The boundary deny rules `add-backend` wrote are Nx's own `@nx/enforce-module-boundaries` and can stay.
2. **AI review**, if you set it up. First take `review` out of the branch ruleset's required checks: a required check that no workflow reports keeps every pull request waiting. Then delete the workflow file (`.github/workflows/<provider>-code-review.yml`), its secret, and the `ARCHWEAVE_REVIEW_DISABLED` variable if you set one. See [Automated PR review](pr-review.md#switching-review-off).
3. **The package.** Run `pnpm remove -w @clearlydev/nx-archweave` (or your package manager's remove command) and install. Drop a CI step that runs `doctor`, if you added one.
4. **Optional: `toolkit.config.json`.** Nothing reads it without the package. Delete it, and the `{workspaceRoot}/toolkit.config.json` entry in `nx.json`'s `targetDefaults.lint.inputs`.
5. **Optional: agent rules.** Delete the block from `<!-- nx-archweave:agent-rules start … -->` to `end -->` in `CLAUDE.md` / `AGENTS.md`. The text around it is yours.

In this order, lint, build, typecheck and (with steiger) `fsd-check` keep passing after every step. That was checked on a React (Vite) × Nest workspace with steiger; the review step is written from the workflow's code.

steiger (`--steiger`) doesn't depend on nx-archweave: `steiger.config.mjs` imports only `steiger` and `@feature-sliced/steiger-plugin`, so `fsd-check` keeps working and can stay. To remove it too, delete the app's `steiger.config.mjs`, its `fsd-check` target and the two devDependencies. The `nx-archweave:` comment in the config is only a comment.
