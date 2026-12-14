## 0.10.2 (2026-12-14)

### 🩹 Fixes

- exit with a non-zero code when a generator refuses ([#93](https://github.com/clearlydev/nx-archweave/pull/93), [#92](https://github.com/clearlydev/nx-archweave/issues/92))

## 0.10.1 (2026-12-10)

### 🩹 Fixes

- change the FSD rule's severity when the preset changes ([#90](https://github.com/clearlydev/nx-archweave/pull/90), [#88](https://github.com/clearlydev/nx-archweave/issues/88))

## 0.10.0 (2026-12-08)

### 🚀 Features

- support trailingSlash in the Next.js /api proxy, record the api folder and add doctor checks ([#87](https://github.com/clearlydev/nx-archweave/pull/87))

### 🩹 Fixes

- correct the Expo refusal wording and the README's Nx version range ([#86](https://github.com/clearlydev/nx-archweave/pull/86))

## 0.9.4 (2026-12-08)

### 🩹 Fixes

- point add-backend to --apiName and wrap long FSD ESLint entries ([#84](https://github.com/clearlydev/nx-archweave/pull/84))

## 0.9.3 (2026-12-08)

### 🩹 Fixes

- refuse '..;' segments and stream request bodies in the Next.js /api proxy ([#83](https://github.com/clearlydev/nx-archweave/pull/83))

## 0.9.2 (2026-12-07)

### 🩹 Fixes

- write the deny rules and the api lint rule into double-quoted ESLint configs ([#82](https://github.com/clearlydev/nx-archweave/pull/82))

## 0.9.1 (2026-12-07)

### 🩹 Fixes

- keep the agent-rules block through reformatting and create with Nx 24.1.1 ([#81](https://github.com/clearlydev/nx-archweave/pull/81))

## 0.9.0 (2026-12-06)

### 🚀 Features

- ask for steiger in create and init (--steiger) ([#78](https://github.com/clearlydev/nx-archweave/pull/78))

### 🩹 Fixes

- add ./generated in add-openapi and point shared-types guidance at the contract ([#79](https://github.com/clearlydev/nx-archweave/pull/79))

## 0.8.0 (2026-12-06)

### 🚀 Features

- add the add-openapi generator for Nest with React (Vite) and Next.js ([#77](https://github.com/clearlydev/nx-archweave/pull/77))

### 🩹 Fixes

- resolve shared-types values in Next.js builds ([#76](https://github.com/clearlydev/nx-archweave/pull/76))

## 0.7.1 (2026-12-04)

### 🩹 Fixes

- make printed install commands pass under CI ([#74](https://github.com/clearlydev/nx-archweave/pull/74))
- declare shared-types in the apps add-backend wires so imports resolve on pnpm and bun ([#75](https://github.com/clearlydev/nx-archweave/pull/75))

## 0.7.0 (2026-12-03)

### 🚀 Features

- add the add-tailwind generator, and validate on Nx 24 only ([#69](https://github.com/clearlydev/nx-archweave/pull/69))
- add the add-storybook generator for apps ([#70](https://github.com/clearlydev/nx-archweave/pull/70))
- let add-storybook finish a library's Storybook ([#71](https://github.com/clearlydev/nx-archweave/pull/71))
- add Tailwind and Storybook to create and init ([#73](https://github.com/clearlydev/nx-archweave/pull/73))

### 🩹 Fixes

- re-read a slice folder listed in the same clock tick as its last change ([#72](https://github.com/clearlydev/nx-archweave/pull/72))

## 0.6.1 (2026-12-02)

### 🩹 Fixes

- record agent-rules choices only when they apply, and tidy init's reports ([#66](https://github.com/clearlydev/nx-archweave/pull/66))
- tell init's setup by its preset in doctor, and skip backends in the FSD-like scan ([#67](https://github.com/clearlydev/nx-archweave/pull/67))

## 0.6.0 (2026-11-30)

### 🚀 Features

- support Nx 23 to 25 by moving @nx/devkit to ^24 ([#62](https://github.com/clearlydev/nx-archweave/pull/62))
- add --dependabot=false to add-review and init ([#63](https://github.com/clearlydev/nx-archweave/pull/63))

## 0.5.3 (2026-11-30)

### 🩹 Fixes

- write dependabot.yml only when add-review writes the review workflow ([#59](https://github.com/clearlydev/nx-archweave/pull/59))
- drop the "Pass --verbose" line from missing-input errors ([#60](https://github.com/clearlydev/nx-archweave/pull/60))
- resolve lint's targetDefaults key the way Nx does and migrate existing workspaces ([#61](https://github.com/clearlydev/nx-archweave/pull/61))

## 0.5.2 (2026-11-29)

### 🩹 Fixes

- report what to add instead of failing when nx.json lists lint target defaults ([#54](https://github.com/clearlydev/nx-archweave/pull/54))
- stop doctor reporting React + Vite in a Next.js workspace ([#55](https://github.com/clearlydev/nx-archweave/pull/55))
- mark AI PR review as beta in create's questions and add-review's report ([#56](https://github.com/clearlydev/nx-archweave/pull/56))

## 0.5.1 (2026-11-28)

### 🩹 Fixes

- create new workspaces with Nx 24.1.0 ([#51](https://github.com/clearlydev/nx-archweave/pull/51))
- bump anthropics/claude-code-action from 1.0.281 to 1.0.290 ([#50](https://github.com/clearlydev/nx-archweave/pull/50))

## 0.5.0 (2026-11-22)

### 🚀 Features

- merge the solo preset into quick-start ([#33](https://github.com/clearlydev/nx-archweave/pull/33))
- number the create questions and give each a default ([#34](https://github.com/clearlydev/nx-archweave/pull/34))
- show what to run next after create ([#35](https://github.com/clearlydev/nx-archweave/pull/35))
- exit non-zero when init refuses or a section aborts ([#37](https://github.com/clearlydev/nx-archweave/pull/37))
- add doctor checks for lint inputs and the FSD policy file ([#38](https://github.com/clearlydev/nx-archweave/pull/38))

### 🩹 Fixes

- add toolkit.config.json to lint's inputs when init sets a workspace up ([#39](https://github.com/clearlydev/nx-archweave/pull/39))
- print npx nx when the package manager is unknown ([#41](https://github.com/clearlydev/nx-archweave/pull/41))
- stop asking about AI tool plugins in create ([#45](https://github.com/clearlydev/nx-archweave/pull/45))
- bump anthropics/claude-code-action from 1.0.271 to 1.0.281 ([#42](https://github.com/clearlydev/nx-archweave/pull/42))
- bump openai/codex-action from 1.13 to 1.14 ([#43](https://github.com/clearlydev/nx-archweave/pull/43))
- correct the preset and fsd wording in agent rules, doctor and docs ([#46](https://github.com/clearlydev/nx-archweave/pull/46))

## 0.4.5 (2026-11-20)

### 🩹 Fixes

- treat files that differ only in CRLF line endings as unchanged ([#32](https://github.com/clearlydev/nx-archweave/pull/32))

## 0.4.4 (2026-11-19)

### 🩹 Fixes

- run the review workflow on the latest Node patch release ([#30](https://github.com/clearlydev/nx-archweave/pull/30))

## 0.4.3 (2026-11-18)

### 🩹 Fixes

- leave AI review off by default in create-nx-archweave ([#27](https://github.com/clearlydev/nx-archweave/pull/27))

## 0.4.2 (2026-11-18)

### 🩹 Fixes

- bump anthropics/claude-code-action from 1.0.268 to 1.0.271 ([#23](https://github.com/clearlydev/nx-archweave/pull/23))
- tighten the generated review workflow ([#25](https://github.com/clearlydev/nx-archweave/pull/25))

## 0.4.1 (2026-11-11)

### 🩹 Fixes

- print working setup commands for an existing repo ([47a4e1e](https://github.com/clearlydev/nx-archweave/commit/47a4e1e))

## 0.4.0 (2026-11-07)

### 🚀 Features

- fail the review check when a commit has no AI verdict ([#18](https://github.com/clearlydev/nx-archweave/pull/18))

### 🩹 Fixes

- update claude-code-action to v1.0.268 ([#17](https://github.com/clearlydev/nx-archweave/pull/17))

## 0.3.3 (2026-10-29)

### 🩹 Fixes

- ship shared code once instead of in every generator bundle ([#14](https://github.com/clearlydev/nx-archweave/pull/14))

## 0.3.2 (2026-10-29)

### 🩹 Fixes

- point the npm homepage at the repository README ([#13](https://github.com/clearlydev/nx-archweave/pull/13))

## 0.3.1 (2026-10-29)

### 🩹 Fixes

- clearer review check failures, shorter package descriptions and create step timings ([#12](https://github.com/clearlydev/nx-archweave/pull/12))

## 0.3.0 (2026-10-28)

### 🚀 Features

- fail-closed review check, Nx 24 workspaces, and beta labels for gemini, gpt and cursor ([#11](https://github.com/clearlydev/nx-archweave/pull/11))

## 0.2.2 (2026-10-24)

### 🩹 Fixes

- split the review workflow so dependency code never runs with the provider secret ([#10](https://github.com/clearlydev/nx-archweave/pull/10))

## 0.2.1 (2026-10-24)

### 🩹 Fixes

- update the review workflow's pinned actions to their Node 24 versions ([#9](https://github.com/clearlydev/nx-archweave/pull/9))

## 0.2.0 (2026-10-24)

### 🚀 Features

- support existing Nx workspaces ([#4](https://github.com/clearlydev/nx-archweave/pull/4))

## 0.1.1 (2026-10-18)

### 🩹 Fixes

- add-integration preview now works offline and behind proxies ([#2](https://github.com/clearlydev/nx-archweave/pull/2))

## 0.1.0 (2026-10-18)

The first public release. Both packages require Node >= 22.18.

### `create-nx-archweave`

- One command from an empty directory to a configured Nx workspace: preset (`quick-start`,
  `solo`, `team`), frontend (`react-vite`, `next`, or none for a backend-only workspace),
  backend (`express`, `nest`, or none), locale (`en`, `ko`), AI hosts, AI PR review and its
  provider, and optional AI host plugins — each asked, or passed as a flag.
- Prints its plan first, then runs the official tools only: a pinned `create-nx-workspace`,
  the plugin install, the official `@nx/express` / `@nx/nest` application generators, and
  `init`. It never commits for you and never deletes a directory it created.
- npm, pnpm (10 and 11), yarn (classic and berry) and bun are all supported. Combinations known
  to fail upstream (npm 10 or yarn 1 with react-vite) are not offered. pnpm 11's skipped build
  scripts and bun's blocked install scripts are reported at the end.
- Windows: `.cmd` shims (npm, pnpm, yarn, an npm-installed `claude`) run through `cmd.exe` with
  every argument escaped.
- Installs the plugin release it was built with (`@clearlydev/nx-archweave@^0.1.0`);
  `--plugin-source` overrides it.

### `@clearlydev/nx-archweave` (16 generators)

- `init` — a preset-driven pipeline over `add-fsd-lite`, `add-agent-rules`,
  `add-github-templates`, `add-review` and `add-backend`. It needs a clean git tree, so one
  `git restore .` undoes it. It records the preset, frontend, backend, locale, package manager
  and AI hosts in `toolkit.config.json`, so a bare rerun uses them.
- **FSD Lite** — a subset of canonical Feature-Sliced Design, never a variant:
  - The `archweave/fsd-boundaries` ESLint rule ships inside the plugin
    (`@clearlydev/nx-archweave/eslint`). It reports upward imports, cross-slice imports (with the
    `@x` exception) and imports that sidestep a slice's public API. It reads import aliases from
    the app's tsconfig `paths`.
  - Presets differ only in severity: `error` on `team`, `warn` on `solo` and `quick-start`.
  - Next.js apps use `_pages`.
  - `add-fsd-lite --steiger` adds the official FSD linter as an opt-in `fsd-check` target.
  - `page`, `widget`, `feature`, `entity` and `shared` scaffold slices and segments inside the
    frontend app. `--segments` adds extra segments.
- `add-backend` — wires an Express or NestJS app in: a `shared-types` library, `scope:` tags
  and enforced module boundaries. A backend-only workspace is supported too.
- `add-agent-rules` — writes nx-archweave's rules as one marked block into the file each AI
  host reads: `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex, Cursor and Gemini CLI. Text
  around the block is never touched.
- `add-github-templates` — Issue Forms, a PR template and CODEOWNERS.
- `add-review` — an automated PR review workflow:
  - Four providers: Claude, Gemini, GPT and Cursor.
  - Three modes: `fast`, `standard` and `thorough`.
  - It green-skips until the provider secret exists, and a round limit caps reviews per PR.
  - A verdict gate fails a required check only on `BLOCK`.
- `doctor` — a read-only diagnosis with a `--json` report for CI.
- `add-integration`, `install-integration`, `record-integration` — optional AI host plugins
  from a reviewed catalog. The catalog's first entry is ponytail, for Claude Code.
  - Installs use the host's official CLI only and are verified live before anything is
    recorded.
  - Project scope also declares the plugin's marketplace for teammates.
- `allow-builds` — re-allows a dependency build script that pnpm skipped or denied.
- Every generator previews with `--dryRun`, reports "no change" on an identical rerun, and
  returns refusals as reports, not exceptions.
