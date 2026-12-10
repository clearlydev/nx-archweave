# create-nx-archweave

> **Nx, made approachable for JavaScript full-stack developers.**

You know React or Next.js, and maybe NestJS or Express; you haven't set up Nx before. This CLI creates an Nx workspace and sets it up for you in one command: a frontend and a backend kept from importing each other's code, AI agent rule files, and import linting for Feature-Sliced Design (FSD Lite) in the frontend. Optional: a typed API client generated from your backend's OpenAPI document (`add-openapi`), and AI PR review (beta).

It installs the Nx plugin [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) into the new workspace.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-light.svg">
  <img alt="A workspace create-nx-archweave made: a Next.js app (apps/web) with FSD layers, a NestJS app (apps/api) and libs/shared-types, which both apps use. Imports go down the FSD layers and from both apps to shared-types. archweave/fsd-boundaries flags an import of a higher layer; importing the other app's code by a relative path is a lint error, and by a deep import or the package name alone it fails the type check and the build." src="https://raw.githubusercontent.com/clearlydev/nx-archweave/main/docs/assets/workspace-light.svg" width="1000">
</picture>

```bash
npx create-nx-archweave my-app          # npm
pnpm dlx create-nx-archweave my-app     # pnpm
yarn dlx create-nx-archweave my-app     # yarn berry (yarn 1 has no dlx: npx … --package-manager=yarn)
bunx create-nx-archweave my-app         # bun
```

Anything you don't pass as a flag, the CLI asks.

Presets (`--preset`):

- `quick-start`: the FSD rule as a warning, agent rules and a PR template; AI review stays off unless you pass `--review`.
- `team`: the FSD rule as an error, agent rules with a Team Rules section, issue and PR templates, and AI review on.

## How it runs

1. It prints the steps it will run, then runs them in order.
2. Nx's `create-nx-workspace` creates the workspace, and Nx's official generators create the apps.
3. It installs `@clearlydev/nx-archweave`.
4. It runs `init`: `add-fsd-lite`, `add-agent-rules` and `add-github-templates` by default, and `add-backend`, `add-tailwind` and `add-review` when you choose them. Storybook, when chosen, is set up after `init` with Nx's own generator and then `add-storybook`.
5. It installs the dependencies those generators added, when they added any, and prints a report with the next steps.

If a step fails, it stops, keeps the directory and prints the remaining steps as commands. It never commits for you.

## Requirements

Node >= 22.18, plus one of npm, pnpm >= 10, yarn (classic or berry) or bun. Package-manager notes: [Getting started](https://github.com/clearlydev/nx-archweave/blob/main/docs/getting-started.md#package-manager-notes).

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

What each flag does and the exact commands each step runs: [CLI flags](https://github.com/clearlydev/nx-archweave/blob/main/docs/getting-started.md#cli-flags).

## More

- [Repository README](https://github.com/clearlydev/nx-archweave#readme), in English and Korean
- [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) for the generators the new workspace has
- [Contributing](https://github.com/clearlydev/nx-archweave/blob/main/CONTRIBUTING.md)

## License

MIT
