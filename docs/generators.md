# Generators and presets

English | [한국어](ko-KR/generators.md)

This page covers all 19 generators and their options, plus the two presets (`quick-start` and `team`) that `init` turns into concrete defaults. `solo` is an alias of `quick-start`.

## Generators

The 19 generators are grouped by what they do. Each group starts with a short table, then gives each generator its own section with its options.

The commands the generators print use the workspace's package manager (`pnpm nx`, `npm exec nx --`, `yarn nx`, `bun nx`), read from its lockfile or from `toolkit.config.json`. When neither says, nx commands are printed as `npx nx`, and install commands in pnpm's form with a note to use your package manager's. The install command add-tailwind, add-storybook, add-fsd-lite, add-backend and add-openapi print after changing dependencies lets the lockfile update even in CI: pnpm's is `pnpm install --no-frozen-lockfile` and yarn 2+'s is `yarn install --no-immutable` (both lock the file when `CI=true`); npm, bun and yarn 1 install as they are.

### Setup and diagnosis

| Generator | What it does |
| --- | --- |
| `init` | Sets up the workspace from a preset |
| `doctor` | Read-only diagnosis; never writes anything |

#### `init`

A preset-driven pipeline. It runs `add-fsd-lite`, `add-agent-rules`, `add-github-templates`, `add-review` and `add-backend` according to the preset and the stack axes, and `add-tailwind` and `add-storybook` when asked. Then it runs a best-effort validation.

- `--preset`, `--frontend`, `--backend`, `--packageManager`, `--locale`
- `--aiHosts`, `--reviewProvider`
- `--fsd`, `--agentRules`, `--githubTemplates`, `--review`
- `--applyEslint`, `--allowDirty`, `--dryRun`
- `--tailwind` — runs `add-tailwind` for the frontend app (each app `--project` names). Left out, init runs it again for the apps `tailwind.projects` records, so a rerun keeps them set up; `--tailwind=false` skips it and removes nothing. `add-tailwind` records each app.
- `--storybook` — runs `add-storybook` for the frontend app (each app `--project` names), with init's `--applyEslint`. It needs Nx's Storybook setup first: without `.storybook/`, nothing is written and the report lists Nx's setup steps as a step left for you (exit 0; `--strict` fails). Left out, init runs it again for the projects `storybook.projects` records; `--storybook=false` skips it. init never passes `--tailwind` to `add-storybook` (that flag is for a library's Storybook): with `--tailwind` too, the app's Storybook preview imports the app's Tailwind stylesheet through the `tailwind.projects` record.
- `--steiger` — passes `--steiger` to `add-fsd-lite` for the frontend app (each app `--project` names): steiger's config, the `fsd-check` target and its devDependencies. Left out or `--steiger=false`, it isn't added, and an existing setup is never removed. On a backend-only workspace the FSD section says there is no app for it.
- `--project=web,admin` — the frontend app(s) the FSD section sets up. Needed with more than one frontend. Each app gets the rule with the framework found in it (`--frontend` only for an app nx-archweave does not recognise) and is recorded in `toolkit.config.json`'s `frontends`. With exactly one, it is also the frontend `add-backend` wires. With more than one, pass `--frontend` too, and leave `--backend` out: add-backend would refuse to pick a frontend, which aborts the run; run `add-backend --frontendProject=<name>` afterwards.
- `--strict` — also fail when init couldn't do something you asked for: a file it kept to protect your changes, or a step left for you to do by hand (both listed at the end of the report). A setting you chose, such as an FSD severity you set by hand, is listed under "Left as you set them" and doesn't count. For CI. A refused run or an aborted section exits non-zero without it, and the files the other sections wrote stay. See [How `init` exits](behavioral-contracts.md#how-init-exits).
- Without `--frontend`, `init` uses the framework of the workspace's one frontend app when it recognises it.
- On the run that sets a workspace up (no `toolkit.config.json` yet), the FSD section adds `{workspaceRoot}/toolkit.config.json` to lint's inputs in `nx.json` (`targetDefaults.lint.inputs = ["...", "{workspaceRoot}/toolkit.config.json"]`; `"..."` needs Nx 23 or later), so Nx re-runs lint after a change to the `fsd` policy. It writes this only when `@nx/eslint/plugin` infers every lint target and nothing in `targetDefaults` decides lint's inputs first: existing lint inputs, a list of entries, an `nx:run-commands` key, or a glob key that matches lint. Otherwise it prints the snippet to add, with the reason. A rerun only prints it. On a workspace set up before, `nx migrate @clearlydev/nx-archweave@latest` adds it with the same checks.

Here's how `init` resolves the five options that have a fallback:

| `init` option | When you leave it out |
| --- | --- |
| `--frontend` | Required until init has recorded it (see below) |
| `--backend` | The recorded value, else none |
| `--packageManager` | The lockfile, then the recorded value, then pnpm |
| `--locale` | The recorded value, else `en` |
| `--reviewProvider` | The recorded value, else the first AI host's (see below) |

- `--frontend`: `none` means backend-only, and FSD is skipped.
- `--preset` and `--frontend` are both required until init has recorded them. After that, leaving them out uses the values init recorded.
- `--locale` is recorded in `toolkit.config.json`.
- `--reviewProvider`: if `--aiHosts` changes the first host, init skips the recorded value and uses the first AI host's provider.

#### `doctor`

Runs read-only checks. It never writes anything.

- `--liveIntegrations`, `--json`

`doctor` runs the 7 checks below. Together they also cover the nx version range, whether boundary tags exist, FSD-like structure and drift states.

- Nx workspace detection
- package manager
- workspace root
- Nx version
- framework detection
- review setup consistency
- integration state

It reads the workspace's projects from its Nx configuration, so a frontend at the workspace root or in `web/` is checked like one in `apps/web`. A workspace counts as set up by init when `toolkit.config.json` records a `preset`; a file with only other keys (written by `add-review`, `add-agent-rules` or by hand) doesn't. The FSD-like structure check scans every project except backends and e2e projects. A backend is told apart the way init tells it apart, by the name `api` or the backend tag (`scope:backend` by default), so a backend with another name and no tag is still scanned. It also reports:

- the frontend app it found (or the candidates, with `--project`), its framework, and where its FSD layers live
- the slice groups the FSD rule will see, and the test runner the slice generators will find
- imports into `shared` that reach past a segment's index, with the `sharedPublicApi` setting that fits them
- an FSD rule wired without `cwd` (an editor or a root-level `eslint` would check nothing)
- whether `toolkit.config.json` is among the lint inputs of the projects that wire the FSD rule (`fsd-lint-cache`). Without it, Nx can replay a cached lint result after you change the `fsd` policy. The check never changes the overall status. It prints the snippet that fits: `targetDefaults` with `"..."` when every lint target is inferred by `@nx/eslint/plugin`, or the project's own lint target when some project writes its own (there `"..."` has nothing to keep)
- a lint target a project writes itself without inputs (in `project.json`, `package.json`'s `nx.targets`, or as a `package.json` lint script), while `targetDefaults` gives lint inputs with `"..."` in them (`lint-inputs-spread`), as a warning: the project's files drop out of its lint inputs, so a source change can come back from the cache. This is how Nx merges `"..."` (checked on Nx 23.3.1 and 24.0.1)
- projects that carry none of the frontend, backend or shared tags, which the boundary rules therefore don't cover
- whether each rules file holds the block `add-agent-rules` would write now (`agent-rules-block`). It runs add-agent-rules' own comparison without writing, and names a file whose block is out of date (a setting or the plugin changed since), edited by hand, or has broken markers, a file without the block, one missing for a host in `aiHosts`, and one holding a block no host in `aiHosts` reads
- for the apps `add-openapi` recorded, the pieces it wires (`openapi-wiring`): the app's orval entry, the api's `openapi` target and webpack entry (with `--input=nest`), shared-types' `./generated` export, and the app's `build` (and `typecheck`) waiting for `^generate-api`. Generated files older than the API aren't checked here; the CI check add-openapi prints catches those
- an installed nx outside the majors the plugin's own `@nx/devkit` supports, as an error: the generators may not even load there. `@nx/devkit` supports its own major, one before and one after ([Nx's plugin publishing guide](https://nx.dev/docs/kb/publish-plugin)), so the plugin's devkit 24 means nx 23 to 25 (from 0.6.0; Nx 22 needs 0.5.x)
- a review workflow nx-archweave did not generate, review workflows of two providers, and a pinned pnpm version next to a `packageManager` field
- a review workflow generated before 0.2.2, as an error: its `review` check passes when the AI review posts no summary (fail-open). Re-run `add-review --onConflict=overwrite`
- for each app `add-tailwind` recorded (`tailwind.projects`): the Vite plugin or the PostCSS config, a stylesheet the app loads with `@import "tailwindcss"` (for React + Vite, any stylesheet a module imports or `index.html` links counts, so Tailwind set up by hand passes), and an `@source` line in it for each workspace library the app uses that lives outside the app (`tailwind-setup`). A recorded app that no longer exists is a warning, and the other apps are still checked. Doctor finds the libraries an app uses from its `package.json` dependencies only, so a library reached only through tsconfig `paths` is not checked, even when no `@source` covers it
- for each app or library `add-storybook` recorded (`storybook.projects`): Nx's `.storybook/main`, stories that reach the whole source root, `eslint-plugin-storybook` and the `storybook-static` ignore in the project's ESLint config, and — when `add-tailwind` recorded the app too — the preview importing the app's Tailwind stylesheet. A library must be on `@storybook/react-vite`; one in `storybook.tailwind` also needs Tailwind's Vite plugin where its Storybook takes Vite plugins from (`viteFinal`, the Vite config `viteConfigPath` names, or else the library's one `vite.config`), `.storybook/tailwind.css` scanning `../src`, and the preview importing it (`storybook-setup`). A recorded project that no longer exists is a warning, and the others are still checked

### Wiring

| Generator | What it does |
| --- | --- |
| `add-fsd-lite` | Wires the FSD boundary rule into the frontend app |
| `add-agent-rules` | Writes nx-archweave's rules for each AI host |
| `add-github-templates` | Generates Issue Forms, a PR template, CODEOWNERS |
| `add-review` | Installs the automated PR review workflow |
| `add-backend` | Wires a backend app into the workspace |
| `add-tailwind` | Adds Tailwind CSS v4 to a React (Vite) or Next.js app |
| `add-storybook` | Finishes an app's or a library's Nx Storybook setup for FSD |
| `add-openapi` | Generates types and a React Query client from an OpenAPI document |

#### `add-fsd-lite`

Wires the `archweave/fsd-boundaries` ESLint rule into the frontend app's config and prints the layer guide. It doesn't create any folders.

- `--frontend` — when you leave it out: the value in `toolkit.config.json`, which init records
- `--project` — when you leave it out: the one frontend app
- `--enforcement`, `--applyEslint`, `--steiger`, `--locale`, `--dryRun`

With `--applyEslint`, `add-fsd-lite` writes the ESLint config. Without it, you get a paste-ready snippet. `--steiger` adds the official FSD linter as an opt-in `fsd-check` target.

#### `add-agent-rules`

Writes nx-archweave's rules as one marked block into the file each AI host reads. That's `CLAUDE.md` for Claude Code and `AGENTS.md` for the other hosts.

- `--hosts` — a checkbox prompt. Default: `aiHosts` in `toolkit.config.json`, else Claude Code
- `--teamRules`, `--locale`, `--dryRun`
- `--overwriteBlock` — replace a block you edited by hand

`add-agent-rules` creates the file, appends the block, or updates only the block. It never touches the text around the block. A block you edited is kept, and the report shows the difference. A `--hosts` or `--teamRules` you pass is recorded in `toolkit.config.json` (`aiHosts`, `agentRules.teamRules`) only when every file got this run's block: a kept edit or unplaceable markers leave the record as it was.

#### `add-github-templates`

Generates GitHub Issue Forms, a PR template and CODEOWNERS.

- `--issue`, `--pr`, `--codeowners`, `--locale`, `--dryRun`

#### `add-review`

Installs the automated PR review workflow and the `review` field in `toolkit.config.json`. When it writes the workflow and `.github/dependabot.yml` doesn't exist yet, it also writes that file for the workflow's pinned actions. A run that leaves the workflow as it is (a proposed change, `--onConflict=skip`, or an unchanged workflow) doesn't create it and shows the file to add instead; an existing file is left alone and the report shows the entry to add. `--dependabot=false` (also on `init`) skips the file and records `review.dependabot: false`, so later runs keep it off; an existing file is still left alone. `--dependabot=true` clears the record and creates the file next to a workflow that is already up to date.

- `--provider`, `--mode`, `--maxRounds` — when you leave one out: the value already recorded, else `claude` / `standard` / `3`
- `--onConflict`, `--locale`, `--dryRun`

#### `add-backend`

Wires a backend app in: a `shared-types` lib, `scope:` tags and boundary constraints.

- `--backend` (required), `--apiName`, `--frontendProject`, `--applyEslint`, `--dryRun`

Creating the app itself stays with the official tools. If the `api` project is missing, `add-backend` refuses and prints copy-paste `@nx` commands. An `api` with no frontend (a backend-only workspace) is wired on its own. A Nest or Express app (its `src/main.ts` imports `@nestjs/core` or `express`) is never taken for the frontend; when none sits in the `api` folder but one sits in another, `add-backend` refuses, names it, and points to `--apiName=<its folder name>`.

add-backend records the api's folder in `toolkit.config.json` (`"api": { "root": "apps/api" }`). Without `--apiName`, a later run, and `init`, which runs add-backend, use the recorded app; `--apiName` wires the app it names and records that one instead. A recorded root that holds no application, or that isn't a folder inside the workspace (an absolute path, or one with a `..` segment), is refused: fix it, or pass `--apiName`. In a workspace without the record, add-backend looks in the `api` folder as before and records what it wires.

It also adds the shared-types package to the dependencies of the apps it wires (`workspace:*`, or `*` with npm and yarn 1), so pnpm and bun link it; run the install it prints. In an integrated layout, where `tsconfig.base.json` paths link the lib, it adds none. An app without a `package.json` is named in the report with the line to add.

The shared-types entry, `src/index.ts`, re-exports through the package's own subpaths (`export * from '@<scope>/shared-types/lib/api-types'`), and its `exports` list `.` and `./lib/*`. `add-openapi` adds `./generated` when it sets up the generated types; a lib from 0.8 that already has it keeps it. So a Next.js app can import values from it, not only types. When you add a file under `src/lib/`, add one line for it to `src/index.ts`. The entry opens with an `eslint-disable` comment: Nx's module-boundaries rule reports a package importing itself by name and suggests a relative import, which is exactly what Turbopack can't resolve, so keep the comment and don't switch to relative imports. In a workspace whose ESLint config doesn't load `@nx/eslint-plugin`, ESLint reports that comment as unused — a warning, which fails a lint run with `--max-warnings=0`. Where `tsconfig.base.json` paths link the lib, the entry keeps the relative re-export, because the package's subpaths aren't in that alias, so importing a value into a Next.js app isn't supported there. On a workspace made with 0.7, add-backend rewrites the entry if the entry and its package.json `exports` are still the 0.7 template; `--dryRun` writes nothing. It leaves an edited entry as it is, and the report gives the whole entry as it should read and the `exports` entries to add. `init` runs add-backend, so re-running `init` on a 0.7 workspace does the same, under the same rule.

What goes in shared-types:

- API request and response types come from the api's contract. With [`add-openapi`](#add-openapi), they are generated from the api's OpenAPI document into `src/generated.ts`, and the frontend imports them from `<pkg>/generated`; don't write them into `src/lib/` by hand. The api keeps its own DTOs.
- `src/lib/` is for shared types that aren't part of the API: enums, constants, domain values both sides use.
- Without add-openapi, a hand-written API shape in `src/lib/` (like the `ApiHealthResponse` example in `src/lib/api-types.ts`) is how both sides share it.
- The lint rules don't enforce this split. The deny rules keep the frontend and the backend apart; nothing limits which project imports `src/lib/` or `<pkg>/generated`, apart from the api rule add-openapi adds (below).

#### `add-tailwind`

Adds Tailwind CSS v4 to one React (Vite) or Next.js app.

- `--project` — when you leave it out: the one frontend app (recorded in `frontends`, else detected)
- `--dryRun`

What it writes:

| | React (Vite) | Next.js |
| --- | --- | --- |
| Build | `tailwindcss()` after `react()` in the Vite config's `plugins`, and its import | `postcss.config.mjs` with `@tailwindcss/postcss` |
| Stylesheet | `src/app/styles/index.css` (the FSD `app` layer), imported at the top of `src/app/app.tsx` | the one local stylesheet the root layout imports (Nx's `global.css`) |
| devDependencies | `tailwindcss`, `@tailwindcss/vite` | `tailwindcss`, `@tailwindcss/postcss`, `postcss` |

- The stylesheet gets `@import "tailwindcss";` and one `@source` line for the libraries folder (`workspaceLayout.libsDir` in `nx.json`, else `libs`), so classes in workspace libraries are generated too. A library outside that folder needs its own `@source` line; `doctor` names it.
- React (Vite): if the app already loads Tailwind from a stylesheet (one a module imports or `index.html` links), that file gets the `@source` line instead. No second stylesheet is created and the app module is left alone, wherever that file is.
- Every file gets only the line it needs. A dependency that the root or the app's own `package.json` already declares is not added again. A second run changes nothing.
- A shape it doesn't recognise (no `plugins` array, more than one Vite config, an existing PostCSS config without Tailwind, a root layout importing two stylesheets, no `src/app/app.tsx`) is left alone, and the report shows the lines to add.
- It refuses, and writes and records nothing, when the app is on Tailwind v3 (a `tailwindcss` range below 4 or a `tailwind.config.*` file; upgrade with `npx @tailwindcss/upgrade` first) or its global styles are Sass ([Tailwind v4 is not designed to be used with Sass](https://tailwindcss.com/docs/compatibility#sass-less-and-stylus)).
- The app is recorded in `toolkit.config.json` (`tailwind.projects`) even when some lines are left to you. `add-agent-rules` records only when every file got its block; here the record is what lets `doctor` report the lines that are still missing.

#### `add-storybook`

Finishes Nx's Storybook setup of one React (Vite) or Next.js app, or of a React (Vite) library, for FSD. Nx's own setup comes first; add-storybook doesn't re-implement it.

- `--project` — when you leave it out: the one frontend app (recorded in `frontends`, else detected). A library is taken only when named here
- `--example` — also add an example Button, its story and the `shared/ui` public API (apps only; default: off)
- `--tailwind` — for a library: load Tailwind in its Storybook (default: off; apps follow `tailwind.projects`, so for an app it writes nothing and the report says so)
- `--applyEslint` — write the ESLint lines (without it they are shown to paste)
- `--dryRun`

Without `.storybook/main` it writes nothing and lists Nx's steps with the app's full project name: `nx add @nx/storybook`, then `nx g @nx/storybook:configuration <project> --uiFramework=<@storybook/react-vite | @storybook/nextjs>`, then add-storybook again. On pnpm 11 with Next.js, the configuration step can stop with `ERR_PNPM_IGNORED_BUILDS: core-js-pure` (its postinstall only prints a banner); the report then gives `pnpm approve-builds '!core-js-pure'` and `pnpm install`.

What it does after Nx's setup:

- Stories: Nx's React (Vite) glob covers only `src/app/**`; add-storybook widens it to `src/**` so stories next to `shared/ui` and the other layers are found. Next.js's glob already covers them.
- ESLint (`--applyEslint`): `eslint-plugin-storybook`, `{ ignores: ['storybook-static'] }` and its recommended configs, after the FSD entry. build-storybook writes `storybook-static/` inside the app, and ESLint doesn't read `.gitignore`, so lint fails on the bundle without the ignore. `eslint-plugin-storybook` is added at the range `storybook` has.
- Tailwind: for an app in `tailwind.projects`, the preview imports the stylesheet the app loads Tailwind from, as its first import (above any other stylesheet, so Preflight can't override it), also when the preview has code. If Tailwind comes later, `add-tailwind` adds the same line, so the order doesn't matter.
- `--example`: `shared/ui/button/button.tsx`, its CSF3 story (titled `shared/ui/Button`) and `shared/ui/index.ts`; if any of them exists, none is written and the report lists them.
- The app is recorded in `toolkit.config.json` (`storybook.projects`), and doctor's `storybook-setup` checks it.

Every file gets only the line it needs; a shape it doesn't recognise is left alone with the lines to add, and a second run changes nothing. Nx's interaction tests stay at Nx's default (on); the `test-storybook` target they add is not part of `test`.

A library (`--project=<lib>`) is taken when it is not a backend and its `.storybook/main` names `@storybook/react-vite` — or names no framework at all; `toolkit.config.json`'s `frontends` doesn't limit it. Without `.storybook/main`, the report lists Nx's setup with `--uiFramework=@storybook/react-vite` and the rerun with `--project`. For a library it does the stories and ESLint steps above, and:

- Stories: Nx's library glob covers only `src/lib/**`; add-storybook widens it to `src/**`.
- `--tailwind`: `tailwindcss()` after `react()` (with its import) where the library's Storybook takes Vite plugins from — `viteFinal`'s plugins in `.storybook/main` (Nx's setup for a library without a bundler), or the library's own Vite config that `.storybook/main` names as `viteConfigPath` (Nx's setup for a library built with Vite; the library's build is unaffected, since only `.storybook/tailwind.css` imports Tailwind), or else the library's one `vite.config`, which Storybook loads when `.storybook/main` names neither. With no `vite.config` or several, the report lists the lines to add — a `.storybook/tailwind.css` with `@import "tailwindcss";` and `@source "../src";`, the preview importing `./tailwind.css` first, `tailwindcss` and `@tailwindcss/vite` in the root devDependencies, and the library recorded in `storybook.tailwind`. A rerun without `--tailwind` keeps these lines and puts back any that are missing. To take Tailwind out of a library's Storybook, remove them by hand: `tailwindcss()` and its import (in `viteFinal` or the Vite config), `.storybook/tailwind.css`, the preview's `import './tailwind.css';`, and the library in `storybook.tailwind`.
- `@vitejs/plugin-react`: Nx's library setup in a Next.js workspace imports it in `.storybook/main` without adding it; when no package.json declares it, add-storybook adds `^5.2.0` (6.x needs Vite 8, and Nx installs Vite 6 there).
- A library on another Storybook framework is refused. For `@storybook/nextjs`, rerunning Nx's setup over an existing `.storybook/` changes nothing, so the report lists the switch: copy anything you changed in `.storybook/`, delete `<lib>/.storybook/` and `<lib>/tsconfig.storybook.json`, run `nx g @nx/storybook:configuration <lib> --uiFramework=@storybook/react-vite`, remove the second `./tsconfig.storybook.json` Nx adds to `<lib>/tsconfig.json`'s references (typecheck fails until you do), type the stories from `@storybook/react-vite`, and rerun add-storybook.

#### `add-openapi`

Generates TypeScript types into the shared-types lib and a React Query client into one React (Vite) or Next.js app from an OpenAPI document, with [orval](https://orval.dev), and chains both into Nx so a build follows the document.

- `--project` — when you leave it out: the one frontend app (recorded in `frontends`, else detected)
- `--input=nest|url|file` — where the document comes from (default `nest`)
- `--file=<path>` — with `--input=file`: the OpenAPI JSON document to copy
- `--dryRun`

Run it after `create-nx-archweave` with a backend (or `add-backend`): it needs the shared-types lib in the workspace package layout. Then install what its report prints and run `nx run <shared-types>:generate-api`. Checked on Nest 12.6.3, Next.js 16.4.6 and orval 8.51.0.

Where the document comes from:

- `nest` — the Nest app add-backend recorded (`api.root` in `toolkit.config.json`; without a record, the one in a folder named `api`) writes it without starting a server: `src/openapi.ts`, built next to `main.ts` by webpack with the Swagger CLI plugin, scans the modules only, so providers that open connections or read secrets are never built. `openapi.ts` imports `AppModule` the way `main.ts` does; when `main.ts` imports it some other way (renamed, or not as `import { AppModule } from '…'`), add-openapi writes neither openapi.ts nor the webpack lines, and the report gives both to add. Its `openapi` target writes `libs/shared-types/openapi/api.json`, and `generate-api` runs after it. If `main.ts` sets the global prefix in a way add-openapi can't read, openapi.ts is written without it and the report starts with a warning: repeat that setting in `src/openapi.ts`, or the document's paths lack the prefix, the generated client calls the wrong paths, and the dev proxy's `/api` no longer matches.
- `url` — any backend: the `fetch-openapi` target fetches the document from `OPENAPI_URL` (with `OPENAPI_AUTHORIZATION` as the Authorization header when it needs one) and writes the snapshot; Nx never caches it, and nothing records the URL. Set the variables in your shell or CI secrets, then run `nx run <shared-types>:fetch-openapi` and `nx run <shared-types>:generate-api`, and commit the snapshot. Redirects are not followed. What it prints:
  - `fetch-openapi: set OPENAPI_URL (and OPENAPI_AUTHORIZATION if the document needs it).`
  - `fetch-openapi: could not reach OPENAPI_URL (<code>).` — the error code only (`ECONNREFUSED`, `ENOTFOUND`, …), never the address; with no code: `fetch-openapi: could not reach OPENAPI_URL (no error code; check the host and port in OPENAPI_URL).`
  - `fetch-openapi: OPENAPI_URL answered <status>.`
  - `fetch-openapi: OPENAPI_URL did not answer with an OpenAPI 3.0 or 3.1 JSON document.`
  - `fetch-openapi: wrote <snapshot> (<n> paths).`
- `file` — a document you have: add-openapi copies it into the snapshot once and records its path nowhere. To refresh it, copy the new document over `libs/shared-types/openapi/api.json` and run `generate-api` again.

Every input takes OpenAPI 3.0 or 3.1 JSON. YAML is refused (add-openapi adds no YAML parser) — convert it to JSON first; Swagger 2.0 is refused. `servers` is dropped at every level, so the client calls whatever origin the app gives it.

What it writes:

| | |
| --- | --- |
| api (`nest`) | `src/openapi.ts`, `tsconfig.webpack.json`, three lines in `webpack.config.js` (the `openapi` entry, its tsconfig, the Swagger plugin), the `openapi` target, and a `no-restricted-imports` rule for `<pkg>/generated` in its ESLint config |
| shared-types | `generate-api` (and `fetch-openapi` for `url`); `src/generated.ts` (written by orval); the entry re-exports through the package's subpaths (a 0.7 entry is rewritten, an edited one is reported) and `exports` gets `./generated` (an `exports` that isn't a map of subpaths is reported) |
| workspace root | `orval.config.mjs` with one entry per app (appended to an existing config when it is an object literal); `orval`, `@tanstack/react-query` and, for `nest`, `@nestjs/swagger` in package.json |
| React (Vite) | `src/shared/api/fetcher.ts` (`apiFetch`, `ApiError`, `ErrorType`; `VITE_API_URL`, else the page's own origin), `src/shared/api/index.ts`, `src/app/query-provider.tsx`, and for `nest` the `/api` dev proxy in the Vite config's `server` block |
| Next.js | `src/shared/api/fetcher.ts` (`API_URL` on the server, the page's own origin in the browser), `src/shared/api/index.ts`, `src/shared/proxy/`, `app/api/[[...path]]/route.ts` and `app/query-provider.tsx` |

- The app's `build` and `typecheck` wait for `generate-api` (`dependsOn: ["...", "^generate-api"]`, keeping what Nx infers). A Next.js app gets no `typecheck` target; `next build` checks types.
- Wrap the app in the provider yourself, as the report shows: `<QueryProvider><App /></QueryProvider>` in `main.tsx`, or `<QueryProvider>{children}</QueryProvider>` in the root layout.
- Import generated types from `<pkg>/generated`; the shared-types entry doesn't re-export them. The client in `shared/api` already does.
- The api keeps using its own DTOs: `<pkg>/generated` is built from the api's own document, after the api builds, so using it in the api breaks one run late or blocks the build. With `nest` input, a `no-restricted-imports` rule in the api's ESLint config reports `<pkg>/generated` there. Stuck on a type that doesn't exist yet? Remove the use, build, then put it back.
- That rule matches the import name only. A relative path to the file (`../../../../libs/shared-types/src/generated` from `apps/api/src/app/`) gets past it; Nx's `@nx/enforce-module-boundaries` rule reports that one instead ("Projects cannot be imported by a relative or absolute path"), and typecheck fails on it. That rule is in the root ESLint config Nx writes, and add-backend's deny rules go into it. In a workspace whose ESLint config doesn't have it, only typecheck catches the relative path; the api's webpack build passes. A path into the package (`<pkg>/src/generated`) isn't in its `exports`, so typecheck and the build fail.
- After you change the API, the next build may run the api's build, its `openapi` and the app's build once more; after that they come from the cache. While `dev` runs, a DTO change isn't picked up: run `generate-api` yourself.
- How the fetcher reads a response: An empty body is `undefined`; a body is parsed as JSON only when its Content-Type is `application/json` or `+json` (broken JSON fails the call), and any other body is its text. A `FormData`, `Blob` or `URLSearchParams` body is sent with the Content-Type fetch gives it; any other body gets `application/json` unless the call sets one.
- An existing `fetcher.ts`, `shared/api/index.ts` or provider is kept, and the report says what it must export. `shared/proxy/proxy.ts` is replaced on a re-run only while it is the proxy an earlier version wrote, line endings aside (the report says `updated (the previous template, unchanged)`; a CRLF checkout counts, and the new file is written with LF); one you changed is kept, and the report says it differs from the proxy this version writes. A file add-openapi created that differs only in line endings counts as unchanged. If the app's `shared/api/generated` already holds files that add-openapi didn't write there, it refuses: orval empties that folder every time it generates the client. A shape add-openapi doesn't recognise (a webpack, Vite, ESLint or orval config) is left alone, and the report shows the lines to add. A second run changes nothing.
- The app and the input are recorded in `toolkit.config.json` (`openapi.input`, `openapi.projects`); a second app takes the same input.

Dev and production addresses:

- React (Vite) with `nest`: the dev proxy sends `/api` to `http://localhost:3000`. It assumes Nx's Nest template (port 3000 and the global prefix `/api`); if `main.ts` changed either, change that line. With `url` or `file` no proxy is written: add `proxy: { '/api': '<API origin>' }` to the `server` block yourself, or set `VITE_API_URL` when you build or serve the app — the browser then calls the API directly, so the API needs CORS for the app's origin.
- Next.js: the browser calls `/api` on the app's own origin, and the Route Handler passes it on to `API_URL`, read on every request, so a new address needs a restart, not a rebuild; no CORS is needed. A path in `API_URL` is ignored: only its origin is used. The server-side fetcher calls the same origin. An absolute `Location` on `API_URL`'s origin is rewritten to the same path on the app only when the proxy would forward that path (`/api` or plain segments under it), so a redirect or a 201 doesn't show the API's address; any other `Location` is left as the API sent it. Next.js's `basePath` isn't supported: the route answers under it, but the generated client in the browser and a rewritten `Location` use `/api` without it. A trailing slash is forwarded as it came; which `next.config.js` setting an API needs is [below](#trailing-slashes-with-nextjs). Only `/api` and plain paths under it are forwarded, always to `API_URL`'s origin. Each path segment is decoded once and checked up to its first `;`, which servers like Tomcat and Jetty read as the start of a path parameter: `/api/items;v=2` is forwarded, `/api/..;/x` isn't. Path segments holding an encoded `/` or `\` are refused, as are empty, `.` and `..` segments and segments that still hold `%2e`, `%2f`, `%5c` or `%3b` after that one decoding — an API that puts `%2F` in its IDs can't be reached through the proxy. Incoming `x-forwarded-*` and `forwarded` headers are dropped, as are `x-real-ip`, `true-client-ip`, `cf-connecting-ip`, `x-client-ip`, `x-original-url` and `x-rewrite-url`, and `x-forwarded-host` and `x-forwarded-proto` are set from the request URL. Under `next start` that URL's host is the one Next.js serves on, but its scheme follows an `X-Forwarded-Proto` the client sent, so the API can't take `x-forwarded-proto` as proof that the client used HTTPS. A status outside 200–599 from the API becomes a 502, and the API's reason phrase isn't passed on. Other response headers pass as the API sent them, including `Content-Location`, `Link` and `Refresh` that name the API's address, and a `Set-Cookie` with the API's `Domain`, which the browser drops on the app's origin. The proxy sits in `shared/proxy`, apart from `shared/api`: don't import it from client code. A route that already catches what `app/api/[[...path]]` would (`app/api/[...x]`, `app/api/route.ts`, `pages/api/[...x]`, `pages/api/index.ts`) is not overwritten: add-openapi refuses and names it. Other routes under `/api`, like Nx's `api/hello`, keep answering themselves; the report lists them.
- The `/api` proxy is a Next.js Route Handler, so every browser call to the API passes through the Next.js server first. On one computer, with small responses and 300 requests in a row, that added about 0.55 ms at the median and 0.9 ms at p95; server load wasn't measured. The request body is passed on as it arrives rather than read whole first.
- The proxy doesn't send `x-forwarded-for`, because a Route Handler can't tell a real client address from one the client made up. If another proxy you trust sits in front of Next.js and sets the client address, you can change that line in `shared/proxy/proxy.ts` to pass it on.

##### Trailing slashes with Next.js

Next.js's `trailingSlash: true` now works with the `/api` proxy: a path ending in one slash is forwarded as it came (`/api/items/` reaches the API as `/api/items/`). Before, every call through the proxy answered 404 with it. Nest and Express answer a route with or without its trailing slash, so their calls work with the default setting, `trailingSlash: true` and `skipTrailingSlashRedirect: true` alike.

**An API outside the workspace** (`--input=url` or `--input=file`) that redirects to add a trailing slash needs `skipTrailingSlashRedirect: true` in `next.config.js`: with Next.js's default setting, Next.js removes the slash again before the route sees it, so the browser loops or is sent to the API's own address. Set it, and call the routes with their slash, as the generated client does. add-openapi doesn't set it, because it can't tell how the API's routes end, and the setting changes pages too: `/about/` answers 200 with the same page as `/about` instead of redirecting to it, with or without `trailingSlash: true`. Each page then has two addresses, and a relative link resolves differently on each: `href="team"` is `/about/team` from `/about/` and `/team` from `/about`. If search engines should see one address, give the pages a canonical link.

Dependencies: it adds `orval@^8.51.0`, `@tanstack/react-query@^5.108.4` and, for `nest`, `@nestjs/swagger@^12.1.3` — the lower bounds are the versions it was checked on. One already installed below them is reported with the command to raise it; add-openapi doesn't change versions. With pnpm, the build scripts nothing decided are recorded as not allowed in `pnpm-workspace.yaml`: `esbuild` (orval's; its binary comes from `@esbuild/<platform>`) and, for `nest`, `@scarf/scarf` (it reports the install of `@nestjs/swagger`). Under bun, scarf's script runs; to turn it off, set `"scarfSettings": { "enabled": false }` in package.json or `SCARF_ANALYTICS=false`.

In CI, check that the generated files are committed:

```sh
nx run <shared-types>:generate-api --skip-nx-cache
git diff --exit-code
```

It refuses, and writes nothing, for an Expo or other app, `sharedTypes: false`, a workspace that links shared-types through tsconfig paths, `--input=nest` without the Nest app (use `--input=url` or `--input=file`), a recorded `api.root` with no Nest app there or that isn't a folder inside the workspace, `--input=file` without `--file` or with a document it doesn't read, an existing route as above, and an input other than the one `toolkit.config.json` records.

### Slices

| Generator | What it does |
| --- | --- |
| `page` | Scaffolds a page slice under `src/pages` |
| `widget` | Scaffolds a widget slice under `src/widgets` |
| `feature` | Scaffolds a feature slice under `src/features` |
| `entity` | Scaffolds an entity slice under `src/entities` |
| `shared` | Scaffolds a shared segment under `src/shared` |

All five also take the name first (`nx g @clearlydev/nx-archweave:feature checkout`) and `--unitTestRunner=auto|jest|vitest|none` (default `auto`: a `.spec.ts` only when the app or workspace has jest or vitest). The four slice generators take `--group=<name>` to put the slice in a slice group (`src/features/<group>/<name>`). `src` stands for the app's source root. See [FSD Lite](fsd-lite.md#policy-how-strictly-the-tree-is-read).

#### `page`

Scaffolds a page slice under the app's `src/pages`. On Next.js, it uses `src/_pages` instead.

- `--name` (required), `--publicApiName`, `--segments`, `--project`
- `--frontend`, `--locale`, `--dryRun`

#### `widget`

Scaffolds a widget slice under the app's `src/widgets`. The Lite default leaves this layer out, so you're one command away from adding it.

- Same options as `page`, minus `--frontend`

#### `feature`

Scaffolds a feature slice (`index.ts` + `model/`) under the app's `src/features`. It creates the layer directory on the way if it's missing.

- `--name` (required), `--publicApiName`, `--project`, `--locale`, `--dryRun`
- `--segments` — extra segments, e.g. `ui,api`

#### `entity`

Scaffolds an entity slice under the app's `src/entities`.

- Same options as `feature`

#### `shared`

Scaffolds a shared segment under the app's `src/shared`. You name it by purpose: `ui`, `api`, `model`, `lib` or `config`.

- Same options as `feature`, minus `--segments`. The segment is the name.

### Integrations

| Generator | What it does |
| --- | --- |
| `add-integration` | Previews a catalog plugin's official install flow |
| `install-integration` | Installs a catalog plugin with the host's CLI |
| `record-integration` | Verifies and records an install done elsewhere |

#### `add-integration`

**Preview only.** It shows the official install flow for a catalog plugin. It installs nothing and writes nothing.

- `--tool` (required), `--target`, `--scope`, `--versionRange`, `--dryRun`

The preview shows the source, the license, the exact install command, the manual alternative, and how to uninstall.

#### `install-integration`

With `--apply`, it runs the host's official CLI install of a catalog plugin. Without `--apply`, you get a preview.

- `--tool` (required), `--target`, `--scope`, `--versionRange`, `--apply`

`install-integration --apply` installs at project scope by default. Then it re-verifies the plugin live, records the manifest entry and declares the plugin in `toolkit.config.json`.

#### `record-integration`

Verifies an install done outside nx-archweave. With `--apply`, it also records the verified state in `archweave-integrations.json`.

- `--tool` (required), `--target`, `--apply`

### pnpm builds

#### `allow-builds`

pnpm only. Allows dependency build scripts that pnpm skipped or was told to deny. Without `--apply`, you get a preview.

- `--packages` (required, comma-separated), `--apply`

With `--apply`, `allow-builds` sets those packages to `true` in `pnpm-workspace.yaml` and runs `pnpm rebuild` for them. It writes to `allowBuilds`, or to pnpm 10's `onlyBuiltDependencies` list.

> [!NOTE]
> **Unknown file shapes are left alone.** If `allow-builds` doesn't recognize a file's shape, it tells you and doesn't edit the file.

## Presets

`init` turns each preset into concrete defaults for the sub-generators it runs.

> [!IMPORTANT]
> Flags you pass explicitly always win over preset defaults.

| | `quick-start` | `team` |
| --- | --- | --- |
| FSD Lite | on | on |
| FSD rule severity (`fsd.enforcement`) | `warn` | `error` |
| Agent rules | the AI hosts' files | the AI hosts' files + Team Rules section |
| Team Rules section | — | yes |
| GitHub templates | PR only | Issue + PR |
| Review enabled by default | **no** (opt-in) | yes |
| Review mode | `fast` | `standard` |
| Max review rounds | 3 | 3 |
| Conflict policy | `merge-proposal` | `merge-proposal` |
| Integrations | none (always user-driven) | none |

> [!NOTE]
> - **`frontend`/`backend` aren't in the table above.** They're axes, not preset policy. Both presets ask you for the stack.
> - **Verdict behavior is the same in both presets.** It's a fixed algorithm, not a configuration value.
> - **`solo` is an alias of `quick-start`.** It used to differ only in turning review on. `--preset=solo` still works and gets quick-start's defaults, and a workspace that recorded `solo` keeps it.
> - **Turning review off never removes it.** When `init` runs with review off in a workspace that already has a review workflow, it leaves the workflow and the review field as they are and names them in the report. Update them with `add-review`.
