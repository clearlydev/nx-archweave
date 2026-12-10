# nx-archweave — architecture setup for Nx workspaces

> **Nx, made approachable for JavaScript full-stack developers.**

[![npm: @clearlydev/nx-archweave](https://img.shields.io/npm/v/@clearlydev/nx-archweave?label=%40clearlydev%2Fnx-archweave)](https://www.npmjs.com/package/@clearlydev/nx-archweave) [![npm: create-nx-archweave](https://img.shields.io/npm/v/create-nx-archweave?label=create-nx-archweave)](https://www.npmjs.com/package/create-nx-archweave) [![CI](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml/badge.svg)](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English | [한국어](README.ko-KR.md)

You know React or Next.js, and maybe NestJS or Express; you haven't set up Nx before. nx-archweave sets up the workspace for you: a frontend and a backend kept from importing each other's code, AI agent rule files, and import linting for Feature-Sliced Design (FSD Lite) in the frontend. Optional: a typed API client generated from your backend's OpenAPI document (`add-openapi`), and AI PR review (beta).

Nx's `create-nx-workspace` makes the workspace and Nx's generators add the apps; nx-archweave adds the configuration around them. Checked on Nx 24. Its `@nx/devkit` accepts nx 23–25, and `doctor` reports an nx outside that range. Listed on the [Nx Plugin Registry](https://nx.dev/docs/plugin-registry).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/workspace-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/workspace-light.svg">
  <img alt="A workspace create-nx-archweave made: a Next.js app (apps/web) with FSD layers, a NestJS app (apps/api) and libs/shared-types, which both apps use. Imports go down the FSD layers and from both apps to shared-types. archweave/fsd-boundaries flags an import of a higher layer; importing the other app's code by a relative path is a lint error, and by a deep import or the package name alone it fails the type check and the build." src="docs/assets/workspace-light.svg" width="1000">
</picture>

A workspace `npx create-nx-archweave my-app` made with Next.js, NestJS and pnpm, after `add-openapi` and one slice per FSD layer. The same workspace as text (test files and their setup, TypeScript config, `public/`, editor and formatter settings left out):

```text
my-app/
├── apps/
│   ├── api/                       # NestJS app, scope:backend
│   │   ├── src/
│   │   │   ├── app/               # app.controller.ts, app.module.ts, app.service.ts
│   │   │   ├── assets/
│   │   │   ├── main.ts
│   │   │   └── openapi.ts         # add-openapi
│   │   ├── eslint.config.mjs
│   │   ├── package.json           # depends on shared-types
│   │   └── webpack.config.js
│   └── web/                       # Next.js app, scope:frontend
│       ├── src/
│       │   ├── app/               # Next.js router: layout.tsx, page.tsx, api/
│       │   ├── _pages/home/       # FSD layers, added by the slice generators:
│       │   ├── widgets/header/    #   pages, widgets, features, entities, shared
│       │   ├── features/greet/
│       │   ├── entities/user/
│       │   └── shared/            # ui/; api/ and proxy/ from add-openapi
│       ├── eslint.config.mjs      # the archweave/fsd-boundaries rule
│       ├── next.config.js
│       └── package.json           # depends on shared-types
├── libs/
│   └── shared-types/              # scope:shared, imported by both apps
│       ├── openapi/api.json       # add-openapi
│       ├── src/
│       │   ├── generated.ts       # add-openapi
│       │   ├── index.ts
│       │   └── lib/api-types.ts
│       └── package.json
├── .agents/                       # Nx's own agent files for the AI hosts you chose
├── .claude/
├── .codex/
├── .github/PULL_REQUEST_TEMPLATE.md
├── .gitignore
├── AGENTS.md                      # agent rules block, after Nx's own section
├── CLAUDE.md                      # the same block
├── README.md
├── eslint.config.mjs              # frontend/backend boundary rules
├── nx.json
├── orval.config.mjs               # add-openapi
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── toolkit.config.json            # what create chose; the generators read it
```


## What you get

- **Frontend/backend boundaries** — importing the other app's code by a relative path is a lint error (Nx's `@nx/enforce-module-boundaries`); a deep import or an import by package name alone gets past lint, and the type check and the build fail. `scope:` tags keep the libraries on each side apart. [Boundaries](docs/boundaries.md)
- **FSD Lite import linting** — the `archweave/fsd-boundaries` ESLint rule for the frontend app's layers and slices. [FSD Lite](docs/fsd-lite.md)
- **Slice generators** — add pages, widgets, features, entities and shared segments as you need them. [Slices](docs/generators.md#slices)
- **AI agent rule files** — `CLAUDE.md` and `AGENTS.md`, in a block nx-archweave updates and you can edit around. [Agent rules](docs/getting-started.md#agent-rules)
- **`doctor`** — a read-only check of the workspace and of what the generators set up. [doctor](docs/generators.md#doctor)

Optional, each on its own switch:

- **A typed API client** — `add-openapi` generates types and a React Query client for the frontend from an OpenAPI document: the NestJS app's, a URL or a file. [add-openapi](docs/generators.md#add-openapi)
- **GitHub issue and PR templates** — [add-github-templates](docs/generators.md#add-github-templates)
- **Automated PR review (beta)** — with the AI provider you choose; off unless you ask (the `team` preset turns it on). [Automated PR review](docs/pr-review.md)

## Quick start

### New workspace

1. Create it. The CLI asks for the frontend, the backend and a preset, or takes them as flags:
   ```bash
   npx create-nx-archweave my-app        # or: pnpm dlx create-nx-archweave my-app
   ```
2. Go into it and run the checks Nx set up:
   ```bash
   cd my-app
   npx nx run-many -t lint,build,test
   ```
3. Read the report the CLI printed: it lists what it set up and anything left for you.

### Existing Nx workspace

1. Add the plugin at the workspace root with the workspace's package manager:
   ```bash
   npm install -D @clearlydev/nx-archweave      # pnpm with a pnpm-workspace.yaml: pnpm add -D -w
   ```
2. Commit the install. `init` runs only on a clean working tree.
3. Preview what `init` would write, then run it:
   ```bash
   npx nx g @clearlydev/nx-archweave:init --dryRun
   npx nx g @clearlydev/nx-archweave:init
   ```
4. Check the result. This only reads:
   ```bash
   npx nx g @clearlydev/nx-archweave:doctor
   ```

Not an Nx workspace yet, or using yarn or bun? See [Getting started](docs/getting-started.md#existing-nx-workspace).

## How it runs

```mermaid
flowchart TD
  accTitle: How create-nx-archweave and init run
  accDescr: Both ways in reach init. A new workspace is made by create-nx-workspace and Nx's generators first; in an existing one you install the plugin, commit and preview with --dryRun, and init writes nothing on an uncommitted tree. init runs add-fsd-lite, add-agent-rules and add-github-templates by default, add-backend, add-tailwind, add-storybook and add-review when chosen, then prints a report.
  subgraph NEW["New workspace"]
    N1["npx create-nx-archweave"] --> N2["Create the Nx workspace<br/>create-nx-workspace"]
    N2 --> N3["Create the apps<br/>official Nx generators"]
    N3 --> N4["Install the plugin"]
  end
  subgraph OLD["Existing Nx workspace"]
    E1["Install the plugin"] --> E2["Commit"]
    E2 --> E3["Preview<br/>init --dryRun"]
    E3 --> E4{"Clean<br/>working tree?"}
  end
  N4 --> I["Run init"]
  E4 -- yes --> I
  E4 -- no --> R["Refused<br/>nothing written"]
  I --> CORE
  subgraph CORE["By default"]
    direction LR
    G1["add-fsd-lite"] --> G2["add-agent-rules"] --> G3["add-github-templates"]
  end
  CORE --> CHOSEN
  subgraph CHOSEN["If chosen"]
    direction LR
    O1["add-backend"]
    O2["add-tailwind"]
    O3["add-storybook"]
    O4["add-review"]
    O1 ~~~ O2 ~~~ O3 ~~~ O4
  end
  CHOSEN --> P["Report"]
  P --> L["Later<br/>add-openapi · slices"]
  classDef optional stroke-dasharray:5 5,stroke:#8b949e
  classDef refused stroke:#e5534b,stroke-width:2px
  class O1,O2,O3,O4,L optional
  class R refused
```

Every generator also runs on its own: [Generators](docs/generators.md). How this repository's packages fit together: [Architecture](docs/architecture.md).

| Package | What it is |
| --- | --- |
| [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) | The Nx plugin: the generators, the ESLint rule and `doctor` |
| [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave) | The CLI: one command from nothing to a configured workspace |

**Requirements:** Nx 24 (checked on it; the plugin's `@nx/devkit` accepts nx 23–25), Node >= 22.18, plus one of npm, pnpm >= 10, yarn (classic or berry) or bun. Use the latest patch release of your Node line: the [November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) is 22.23.5, 24.22.3 or 26.13.1.

> [!NOTE]
> The tools print their reports in English. `--locale` sets the language of the *generated content* (agent rules, templates, review prompts), not of the CLI output.

## FAQ

### How is nx-archweave different from Nx?

It runs on top of Nx and doesn't replace it. The workspace comes from Nx's `create-nx-workspace` and the apps from Nx's generators; nx-archweave adds configuration to them. Building, testing and linting still go through Nx.

### How do I enforce Feature-Sliced Design in an Nx workspace?

Run the plugin's `init` generator. It sets up the `archweave/fsd-boundaries` ESLint rule for the frontend app: `warn` with the `quick-start` preset, `error` with `team`. [FSD Lite](docs/fsd-lite.md)

### How do I stop frontend and backend code from importing each other in an Nx monorepo?

Pick a backend (`--backend=nest` or `--backend=express`, or the `add-backend` generator). The apps are tagged `scope:frontend` and `scope:backend`. Nx's `@nx/enforce-module-boundaries` then reports importing one app's code from the other by a relative path as a lint error, and keeps libraries tagged for one side out of the other. A deep import or an import by package name alone gets past lint, but the type check and the build fail on it.

### How do I add AI agent rules (CLAUDE.md, AGENTS.md) to an Nx workspace?

Run `add-agent-rules`. It writes one marked block into `CLAUDE.md` (Claude Code) and `AGENTS.md` (Codex, Cursor, Gemini CLI) and later updates only that block. Preview it with `--dryRun`.

### Can I add nx-archweave to an existing Nx workspace?

Yes — install the plugin, commit, and run `init` (see [Quick start](#existing-nx-workspace)). `init` refuses to run on uncommitted changes, and `--dryRun` previews everything first.

### Do I need an AI provider?

No. AI PR review is optional and in beta, and it doesn't replace a person's review. `quick-start` leaves it off; `team` turns it on.

## Leaving nx-archweave

What nx-archweave writes is ordinary code and configuration. After setup, the package is still loaded by each frontend app's `eslint.config.mjs` (the FSD rule) and, if you set it up, by the AI review workflow. Take those out first, then the package:

1. **The FSD rule.** In each frontend app's `eslint.config.mjs`, delete the `fsdBoundaries` import and its `...fsdBoundaries({…})` entry. The frontend/backend deny rules in the root `eslint.config.mjs` are Nx's own `@nx/enforce-module-boundaries` and can stay.
2. **AI review**, if you set it up: take `review` out of the branch's required checks, then delete the workflow file and its secret. [Switching review off](docs/pr-review.md#switching-review-off)
3. **The package.** Remove `@clearlydev/nx-archweave` with your package manager (`pnpm remove -w @clearlydev/nx-archweave`). With pnpm, also delete its line under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` if pnpm added one when you installed it.
4. **Optional: `toolkit.config.json`.** Nothing reads it without the package. Delete it, and `{workspaceRoot}/toolkit.config.json` from `targetDefaults.lint.inputs` in `nx.json`.
5. **Optional: the agent rules block.** In `CLAUDE.md` / `AGENTS.md`, delete from `<!-- nx-archweave:agent-rules start … -->` to `<!-- nx-archweave:agent-rules end -->`. The text around it is yours.

Steps 1 and 3–5, in this order, were checked on a Next.js + NestJS workspace (pnpm) that also used `add-openapi`: `lint`, `build`, `typecheck` and `test` kept passing after each step, the generated API client included. Details: [Removing nx-archweave](docs/getting-started.md#removing-nx-archweave).


## Why

Starting a full-stack JavaScript project on Nx means making many decisions before the first line of product code: how to lay out folders, how to keep layers from importing each other backwards, what to put in `CLAUDE.md`, which GitHub templates to add, whether to wire up AI code review. nx-archweave answers them with presets you can still run, preview and skip piece by piece.

What shapes it:

1. **AI review is optional, end to end.** With review off, the workspace contains nothing of it, and everything else works without an AI provider.
2. **Generators don't surprise you.** Each one shows what it would do before it writes (`--dryRun`); the ones that run another tool only act with `--apply`. Running one twice changes nothing, and a precondition that isn't met is reported, not thrown. [Behavioral contracts](docs/behavioral-contracts.md)

## Documentation

- **[Getting started](docs/getting-started.md)** — installing, the create CLI's questions and flags, adding the plugin to an existing workspace, removing it
- **[Generators and presets](docs/generators.md)** — every generator and what each preset turns on
- **[Automated PR review](docs/pr-review.md)** — setting it up, providers, when the check is green or red, troubleshooting
- **[FSD Lite](docs/fsd-lite.md)** — the layer rules, the `archweave/fsd-boundaries` ESLint rule, steiger
- **[Enforced boundaries](docs/boundaries.md)** — frontend/backend/shared scope rules for full-stack workspaces
- **[Optional plugins](docs/plugins.md)** — the per-host plugin catalog, installing and verifying a plugin
- **[Behavioral contracts](docs/behavioral-contracts.md)** — what every generator promises: previews, idempotence, refusals
- **[Repository layout](docs/architecture.md)** — how the packages fit together

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the end-to-end script, CI and the release process. To report a security issue, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
