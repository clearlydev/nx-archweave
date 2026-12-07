# create-nx-archweave

Create an Nx workspace with Feature-Sliced Design (FSD) import linting, frontend/backend module boundaries and AI agent rule files in one command. AI PR review is optional (beta).

It sets up the Nx plugin [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave), and the full documentation is in the [repository](https://github.com/clearlydev/nx-archweave).

One command takes you from an empty directory to a configured Nx workspace with:

- an FSD Lite lint rule for the frontend app's layers (`warn` or `error` by preset), plus slice generators
- frontend/backend boundaries as lint errors between the projects it tags, when you pick a backend

and, each one optional:

- AI agent rules
- GitHub templates
- AI PR review (beta) with the provider you choose, off unless you ask for it (`team` turns it on); Claude is the most tested provider

```bash
# npm
npx create-nx-archweave my-app

# pnpm
pnpm dlx create-nx-archweave my-app

# yarn berry (yarn 1 has no dlx: use npx … --package-manager=yarn)
yarn dlx create-nx-archweave my-app

# bun
bunx create-nx-archweave my-app
```

Anything you don't pass as a flag, the CLI asks you interactively. The `quick-start` preset deliberately keeps the questions to a minimum.

## Requirements

- Node >= 22.18. Use the latest patch release of your Node line: the [November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) is 22.23.5, 24.22.3 or 26.13.1.
- npm, pnpm >= 10, yarn (classic or berry) or bun

## Choosing a package manager

The CLI asks for the package manager too:

- It only offers package managers that are installed.
- It preselects the one that launched the CLI: `npx` → npm, `pnpm dlx` → pnpm, `yarn dlx` → yarn, `bunx` → bun.
- Without a terminal, it uses the launching package manager, else npm.

A few things to know for specific package managers:

- **Yarn 4** holds back versions younger than a day (`npmMinimalAgeGate`). So in a yarn workspace, a new release resolves only after 24 hours. Wait, or set `YARN_NPM_MINIMAL_AGE_GATE=0` for that one run.
- **pnpm 11** records the dependency build scripts it skipped as not allowed, at the end. To allow one, run `pnpm nx g @clearlydev/nx-archweave:allow-builds --packages=<package> --apply` inside the workspace. That command sets `<package>: true` under `allowBuilds` and runs `pnpm rebuild <package>`.
- **bun:** the last step prints the install scripts bun blocked (`bun pm untrusted`). Those scripts stay blocked. To allow one, run `bun pm trust <package>` inside the workspace.

## What it runs

The CLI prints its plan up front. Then it runs the steps below with the package manager you chose.

- It never re-implements `create-nx-workspace` or Nx's generators.
- It never commits for you.
- `--frontend=next` creates the workspace with `--preset=next --appName=web --e2eTestRunner=none` instead, which already holds the app.
- No path creates an e2e project. See the [getting-started guide](https://github.com/clearlydev/nx-archweave/blob/main/docs/getting-started.md#adding-e2e-tests) to add one with Nx's own generator.
- pnpm adds a last step that records the build scripts pnpm skipped. bun adds one that lists the install scripts bun blocked (`bun pm untrusted`).

Here are the steps for npm and pnpm.

**Step 1: create the workspace, then the React app**

```bash
# npm
npx -y create-nx-workspace@24.1.1 <name> \
  --preset=empty --pm=npm --nxCloud=skip --skipGitHubPush --interactive=false
npm exec nx -- add @nx/react
npm exec nx -- g @nx/react:app apps/web --bundler=vite --linter=eslint \
  --style=css --unitTestRunner=vitest --e2eTestRunner=none --routing=false

# pnpm
pnpm dlx create-nx-workspace@24.1.1 <name> \
  --preset=empty --pm=pnpm --nxCloud=skip --skipGitHubPush --interactive=false
pnpm nx add @nx/react
pnpm nx g @nx/react:app apps/web …   (same flags)
```

`--preset=empty` downloads nothing and keeps the workspace on that create-nx-workspace's Nx version. `nx add` installs `@nx/react` at the same version.

**Step 2: install the plugin**

```bash
# npm
npm install -D @clearlydev/nx-archweave@^<cli-version>

# pnpm
pnpm add -D -w @clearlydev/nx-archweave@^<cli-version>
```

**Step 3: run `init`**

```bash
# npm
npm exec nx -- g @clearlydev/nx-archweave:init \
  --preset=… --frontend=… --backend=… --locale=… --allowDirty=true

# pnpm (same flags)
pnpm nx g @clearlydev/nx-archweave:init …
```

With `--backend=express|nest`, the CLI inserts two official steps before init:

1. `@nx/<backend>`, pinned to the workspace's exact nx version
2. `nx g @nx/<backend>:application apps/api --frontendProject=<detected app> --unitTestRunner=vitest --e2eTestRunner=none` (vitest like the frontend; the generator would otherwise ask)

init then wires `shared-types` and `scope:` tags, and writes the boundary constraints (`--applyEslint=true` on this path). An install follows init (`pnpm install --no-frozen-lockfile` with pnpm, `install` with the others), since add-backend adds the shared-types dependency to the apps.

With `--tailwind`, init gets `--tailwind=true` and runs `add-tailwind`. With `--steiger`, init gets `--steiger=true` and passes it to `add-fsd-lite`. With `--storybook`, the CLI adds three steps after init: `nx add @nx/storybook`, `nx g @nx/storybook:configuration <app> --uiFramework=@storybook/react-vite` (Next.js: `@storybook/nextjs`) `--no-interactive`, and `nx g @clearlydev/nx-archweave:add-storybook --project=<app> --example --applyEslint`. An install follows each of them, right after init for `--tailwind` and `--steiger` and right after add-storybook for `--storybook` (`pnpm install --no-frozen-lockfile` with pnpm, `install` with the others), since these generators add dependencies to `package.json` without installing them.

When something goes wrong:

- If a step fails, the CLI stops right away. It leaves the created directory in place (it never auto-deletes), tells you how to recover, and prints the failed step and every step after it as commands you can run yourself. It never re-runs them for you.
- Each question is a numbered list with the default in brackets: type a number or a name, or press Enter. Enter all the way gives `quick-start`, `react-vite`, no backend and `en`.
- When stdin isn't a TTY and a required input is missing, the CLI fails fast instead of hanging.

## Options

| Flag | Values |
| --- | --- |
| `<name>` | positional: the workspace directory name |
| `--preset` | `quick-start` \| `team` (`solo`: the same as `quick-start`) |
| `--frontend` | `react-vite` \| `next` \| `none` |
| `--backend` | `express` \| `nest` \| `none` |
| `--locale` | `ko` \| `en` |
| `--review` / `--no-review` | — |
| `--review-provider` | `claude` \| `gemini` \| `gpt` \| `cursor` (beta; not offered in the questions) |
| `--tailwind` / `--no-tailwind` | — (React + Vite or Next.js) |
| `--storybook` / `--no-storybook` | — (React + Vite or Next.js) |
| `--steiger` / `--no-steiger` | — (React + Vite or Next.js) |
| `--plugin-source` | package spec, path, or tarball |
| `--ai-hosts` | `claude-code`, `codex`, `cursor`, `gemini-cli` |
| `--plugins` | catalog ids (`ponytail`), or `none` |
| `--package-manager` | `npm` \| `pnpm` \| `yarn` \| `bun` |
| `--allow-nested` | create the workspace even inside a git repository or a folder with a `package.json` (refused otherwise) |
| `-h`, `--help` / `-v`, `--version` | — |

### `--preset`

Asked if omitted; Enter means `quick-start`.

- `quick-start`: to try it out or for a project of your own. FSD rule as a warning, agent rules, a PR template; AI review only if you answer "y".
- `team`: a shared repository. FSD rule as an error, Team Rules, issue and PR templates, AI review on.

Not sure? Start with `quick-start`. The full table is in [Presets](https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md#presets).

### `--frontend`

- Asked if omitted; Enter means `react-vite`.
- `none` means a backend-only workspace. It needs `--backend`.

### `--backend`

- Asked if omitted; Enter means no backend (no default for a backend-only workspace).
- Adds `apps/api`, `shared-types` and enforced boundaries.

### `--locale`

- Sets the language of generated content.
- Asked if omitted; Enter means `en`. With `quick-start` and no terminal it is `en`.

### `--review` / `--no-review`

If you pass neither flag:

- `quick-start` asks y/N (Enter means no). Without a terminal, review stays off.
- `team` turns review on.

AI review needs a provider API key and a repository secret, so it is off unless you ask for it. Add it later with `npx nx g @clearlydev/nx-archweave:add-review` (preview with `--dryRun` first).

### `--review-provider`

- Asked when review is on. Enter picks the first AI tool's provider (e.g. Codex → GPT; Cursor → Claude, since the `cursor` provider is picked only with `--review-provider=cursor`).
- Without a terminal, the CLI uses that default.
- Refused when review ends up off.

### `--tailwind` / `--no-tailwind`

- Tailwind CSS v4 for the app, through `init` (`add-tailwind`). Asked y/N if omitted (Enter means no); off without a terminal. React + Vite or Next.js only.

### `--storybook` / `--no-storybook`

- Storybook for the app: Nx's own setup (`nx add @nx/storybook`, `@nx/storybook:configuration`), then `add-storybook` with an example story and the ESLint lines. With `--tailwind` too, the preview imports the app's Tailwind stylesheet. Asked y/N like `--tailwind`.

### `--steiger` / `--no-steiger`

- steiger, the official FSD linter, as the app's `fsd-check` target, through `init` (`add-fsd-lite --steiger`). The printed next steps include `nx run-many -t fsd-check`. On a new workspace it reports 0 errors; the `insignificant-slice` warnings on new slices (nothing imports them yet) are expected. Asked y/N like `--tailwind`.

### `--plugin-source`

- Overrides what step 2 installs. The default is the plugin release this CLI matches, `^<CLI version>`.
- Use it to pin a version or to point at a local build.

### `--ai-hosts`

- A comma-separated list.
- Asked if omitted. You pick by number, and Enter picks Claude Code. Without a terminal, the CLI uses Claude Code.
- Decides the agent-rules files, Nx's `--aiAgents` and the default review provider.

### `--plugins`

- Comma-separated catalog ids (`ponytail`), or `none`.
- Never asked: without the flag, none. Add one later in the workspace with `install-integration`.
- Each plugin becomes a last, optional `install-integration --scope=project --apply` step. If that step fails, the workspace is still complete, and the report gives you the retry command.

### `--package-manager`

- Asked if omitted. The CLI offers the installed package managers that can create the workspace, with the launcher preselected.
- Without a terminal, the CLI uses the launcher, else npm.

## After it finishes

The printed next steps cover the first commit. If review is enabled, they also cover registering the provider secret named in the init report.

- See [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) for the generators the created workspace now has.
- See the [repository](https://github.com/clearlydev/nx-archweave) for full documentation.

## Contributing

- `nx build create-nx-archweave` runs tsc, for local dev and typecheck.
- `nx test` runs Jest.
- `nx bundle` (depends on `build`) uses esbuild to bundle `src/index.ts` and `src/bin.ts` into `dist/`. The `bin.js` shebang is preserved, and the CLI has no runtime dependencies.
- The CLI has no runtime import of the plugin. It only names the plugin as an install spec.

## License

MIT
