# nx-archweave — architecture setup for Nx workspaces

[![npm: @clearlydev/nx-archweave](https://img.shields.io/npm/v/@clearlydev/nx-archweave?label=%40clearlydev%2Fnx-archweave)](https://www.npmjs.com/package/@clearlydev/nx-archweave) [![npm: create-nx-archweave](https://img.shields.io/npm/v/create-nx-archweave?label=create-nx-archweave)](https://www.npmjs.com/package/create-nx-archweave) [![CI](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml/badge.svg)](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

English | [한국어](README.ko-KR.md)

Nx plugin and CLI that set up Feature-Sliced Design (FSD) import linting, frontend/backend module boundaries and AI agent rule files. AI PR review is optional (beta).

> Nx, made approachable for JavaScript full-stack developers.

**For** JavaScript and TypeScript teams building a React (Vite) or Next.js frontend, with or without an Express or NestJS backend, in an Nx workspace. Checked on Nx 24 (CI and the workspaces the create CLI makes run on it). Its `@nx/devkit` accepts nx 23–25, and `doctor` reports an nx outside that range. Listed on the [Nx Plugin Registry](https://nx.dev/docs/plugin-registry).

**Start:** `npx create-nx-archweave my-app` for a new workspace, or [add the plugin to an existing one](#quick-start).

**nx-archweave** is an Nx plugin plus a `create-*` CLI. Together they set up the parts of an Nx workspace that most teams end up building by hand.

## What you get

- **`archweave/fsd-boundaries` ESLint rule** for Feature-Sliced Design (FSD Lite) in your frontend app (`warn` on quick-start, `error` on team). It reports an import from a higher layer, an import of a sibling slice, an import of an internal file instead of a slice's public API (`index.ts`), and an import of a group of slices. It checks imports only: `add-fsd-lite --steiger` adds steiger, the Feature-Sliced Design project's linter, as an opt-in `fsd-check` target.
- **Frontend/backend module boundaries** when you pick a backend: nx-archweave tags the apps, and Nx's `@nx/enforce-module-boundaries` rule turns imports between the frontend and backend projects into lint errors
- **Generators** that add FSD slices and segments as you need them

Optional, each one on its own switch:

- **AI agent rule files** for the AI coding tools you use
- **GitHub issue and PR templates**
- **Automated PR review (beta)** with the AI provider you choose. Claude is the most tested provider; Gemini, GPT and Cursor less so (see [Provider status](docs/pr-review.md#provider-status)). The create CLI leaves it off unless you ask (the `team` preset turns it on)

## Quick start

```bash
# New workspace, configured end to end (npm)
npx create-nx-archweave my-app

# The same with pnpm
pnpm dlx create-nx-archweave my-app

# Or add the plugin to an existing workspace (pnpm with a pnpm-workspace.yaml: add -D -w)
npm install -D @clearlydev/nx-archweave
# then commit the install before running init: init needs a clean working tree
```

| Package | What it is |
| --- | --- |
| [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) | The Nx plugin, with 19 generators |
| [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave) | The CLI: one command from nothing to a configured workspace |

**Requirements:** Nx 24 (checked on it; the plugin's `@nx/devkit` accepts nx 23–25), Node >= 22.18, plus one of npm, pnpm >= 10, yarn (classic or berry) or bun. Use the latest patch release of your Node line: the [November 2026 security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) is 22.23.5, 24.22.3 or 26.13.1.

> [!NOTE]
> The tools always print their reports in English. The `--locale` option sets the language of *generated content* (agent rules, templates, review prompts). It doesn't change the CLI output.

## FAQ

### How is nx-archweave different from Nx?

nx-archweave runs on top of Nx and doesn't replace it. create-nx-archweave creates the workspace with Nx's own `create-nx-workspace` and adds the apps with Nx's generators; the plugin's generators then add configuration to that workspace: an ESLint rule for FSD imports, project tags and rules for Nx's `@nx/enforce-module-boundaries`, agent rule files, GitHub templates and, optionally, an AI PR review workflow. Building, testing and linting still go through Nx (`nx run-many -t build,lint`).

### How do I enforce Feature-Sliced Design in an Nx workspace?

Add `@clearlydev/nx-archweave` and run its `init` generator. It sets up the `archweave/fsd-boundaries` ESLint rule, which checks imports between FSD layers and slices in the frontend app: with `--applyEslint` it writes the rule into the app's `eslint.config.mjs`, otherwise it prints the lines to paste (create-nx-archweave passes `--applyEslint` for you). The `quick-start` preset reports violations as warnings, `team` as errors.

### How do I stop frontend and backend code from importing each other in an Nx monorepo?

Pick a backend: `--backend=express` or `--backend=nest` in create-nx-archweave, or the `add-backend` generator. The nx-archweave Nx plugin tags the frontend app `scope:frontend` and the api `scope:backend`, and Nx's `@nx/enforce-module-boundaries` rule reports an import between the two as a lint error.

### How do I add AI agent rules (CLAUDE.md, AGENTS.md) to an Nx workspace?

Run the `add-agent-rules` generator. It writes one marked block into `CLAUDE.md` for Claude Code and `AGENTS.md` for Codex, Cursor and Gemini CLI, and updates only that block, never the text around it. Preview it with `--dryRun`.

### Can I add nx-archweave to an existing Nx workspace?

Yes. Install `@clearlydev/nx-archweave` with the workspace's package manager, commit the install, then run `init`: it refuses to run on a working tree with uncommitted changes, and `--dryRun` previews everything first. Checked on Nx 24 (CI runs on it). Its `@nx/devkit` accepts nx 23–25, and `doctor` reports an nx outside that range.

### Do I need an AI provider?

No. AI PR review is optional and in beta: `quick-start` leaves it off and `team` turns it on. Claude is its most tested provider. It doesn't replace a person's review.

## Why

Nx is powerful. Still, when you start a new full-stack JS project, you have to make a long list of decisions before you write a line of product code:

- how to lay out folders
- how to stop layers from importing each other backwards
- what to put in `CLAUDE.md`
- which GitHub templates to add
- whether to wire up AI code review at all

nx-archweave answers those five questions with opinionated, **preset-driven** generators. You can still run, preview and skip each piece on its own. Two invariants shape the whole design:

1. **AI review is optional, end to end.** If you turn review off, the generated workspace contains zero review artifacts, and the library still works fully without any AI provider. If you turn review on, the generated workflow ends green with a notice until you register the provider secret. After that, the `review` check fails on a blocking finding, or when the AI review leaves no verdict it can read.
2. **Generators never surprise you.** Every generator shows you what it would do before it writes anything. The workspace generators preview with `--dryRun`. Three generators only preview until you pass `--apply`, because they run another tool or record what it did: `install-integration` runs the AI host's own install command (project and local scope write the workspace's `.claude/` settings, user scope writes outside the workspace), `record-integration` records an install it has verified, and `allow-builds` edits `pnpm-workspace.yaml` and runs `pnpm rebuild`. Nx's own `--dry-run` still wins over `--apply`. Running a generator twice changes nothing. If a precondition isn't met, the generator tells you why instead of throwing.

## Documentation

- **[Getting started](docs/getting-started.md)** — installing, the create CLI's questions and flags, adding the plugin to an existing workspace
- **[Generators and presets](docs/generators.md)** — all 19 generators and what each preset turns on
- **[Automated PR review](docs/pr-review.md)** — setting it up, providers, when the check is green or red, troubleshooting
- **[FSD Lite](docs/fsd-lite.md)** — the layer rules, the `archweave/fsd-boundaries` ESLint rule, Steiger
- **[Enforced boundaries](docs/boundaries.md)** — frontend/backend/shared scope rules for full-stack workspaces
- **[Optional plugins](docs/plugins.md)** — the per-host plugin catalog, installing and verifying a plugin
- **[Behavioral contracts](docs/behavioral-contracts.md)** — what every generator promises: previews, idempotence, refusals
- **[Repository layout](docs/architecture.md)** — how the packages fit together

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the end-to-end script, CI and the release process. To report a security issue, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
