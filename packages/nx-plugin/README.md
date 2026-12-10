# @clearlydev/nx-archweave

> **Nx, made approachable for JavaScript full-stack developers.**

You know React or Next.js, and maybe NestJS or Express; you haven't set up Nx before. This Nx plugin sets up the workspace for you: a frontend and a backend kept from importing each other's code, AI agent rule files, and import linting for Feature-Sliced Design (FSD Lite) in the frontend. Optional: a typed API client generated from your backend's OpenAPI document (`add-openapi`), and AI PR review (beta).

Starting a brand-new workspace? Use [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave): one command creates the workspace, installs this plugin and runs `init`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-light.svg">
  <img alt="A workspace create-nx-archweave made: a Next.js app (apps/web) with FSD layers, a NestJS app (apps/api) and libs/shared-types, which both apps use. Imports go down the FSD layers and from both apps to shared-types. archweave/fsd-boundaries flags an import of a higher layer; importing the other app's code by a relative path is a lint error, and by a deep import or the package name alone it fails the type check and the build." src="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-light.svg" width="1000">
</picture>

## How it runs in an existing Nx workspace

1. Install the plugin at the workspace root and commit the install.
2. Preview with `init --dryRun`. Nothing is written.
3. Run `init`. With uncommitted changes in the working tree it refuses, writes nothing and says why.
4. `init` runs `add-fsd-lite`, `add-agent-rules` and `add-github-templates` by default, and `add-backend`, `add-tailwind`, `add-storybook` and `add-review` when you choose them.
5. Read its report: what was set up and what is left for you.

Later, as you need them: `add-openapi` and the slice generators.

## Install

Run one of these at the workspace root, with the workspace's package manager:

```bash
npm install -D @clearlydev/nx-archweave        # npm
pnpm add -D @clearlydev/nx-archweave           # pnpm (with a pnpm-workspace.yaml: add -D -w)
yarn add -D @clearlydev/nx-archweave           # yarn berry (yarn 1 with workspaces: add -D -W)
bun add -d @clearlydev/nx-archweave            # bun
```

Commit the install, then preview and run `init` (pnpm shown; the others run `nx` the way they always do):

```bash
pnpm nx g @clearlydev/nx-archweave:init --dryRun
pnpm nx g @clearlydev/nx-archweave:init
pnpm nx g @clearlydev/nx-archweave:doctor      # read-only check
```

**Requirements:** Nx 24 (checked on it; the plugin's `@nx/devkit` accepts nx 23–25), Node >= 22.18, plus one of npm, pnpm >= 10, yarn (classic or berry) or bun. Flags, presets and package-manager notes: [Getting started](https://github.com/clearlydev/nx-archweave/blob/main/docs/getting-started.md#an-existing-workspace-plugin).

## Generators

| Generator | What it does |
| --- | --- |
| `init` | Runs the `add-*` generators by preset and by the options you pass |
| `doctor` | Read-only diagnosis; never writes |
| `add-fsd-lite` | Wires in the FSD boundaries ESLint rule |
| `add-agent-rules` | Writes rules into each AI host's file |
| `add-github-templates` | Issue Forms, PR template, CODEOWNERS |
| `add-review` | AI PR review workflow (beta) |
| `add-backend` | Wires a backend app in |
| `add-tailwind` | Tailwind CSS v4 for a React (Vite) or Next.js app |
| `add-storybook` | Finishes an app's or a library's Nx Storybook setup for FSD |
| `add-openapi` | Types and a React Query client from an OpenAPI document (the Nest app, a URL or a file) |
| `page` / `widget` / `feature` / `entity` / `shared` | Scaffold an FSD slice or segment |
| `add-integration` | Previews a catalog plugin's install flow |
| `install-integration` | Installs a catalog plugin (with `--apply`) |
| `record-integration` | Records a plugin you installed by hand |
| `allow-builds` | pnpm only: allows skipped build scripts |

Options and reports for each: [Generators](https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md). Presets: [Presets](https://github.com/clearlydev/nx-archweave/blob/main/docs/generators.md#presets).

## More

- [Repository README](https://github.com/clearlydev/nx-archweave#readme), in English and Korean
- [Boundaries](https://github.com/clearlydev/nx-archweave/blob/main/docs/boundaries.md) · [FSD Lite](https://github.com/clearlydev/nx-archweave/blob/main/docs/fsd-lite.md) · [Automated PR review](https://github.com/clearlydev/nx-archweave/blob/main/docs/pr-review.md) · [Behavioral contracts](https://github.com/clearlydev/nx-archweave/blob/main/docs/behavioral-contracts.md)
- [Contributing](https://github.com/clearlydev/nx-archweave/blob/main/CONTRIBUTING.md)

## License

MIT
