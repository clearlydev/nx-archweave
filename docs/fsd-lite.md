# FSD Lite

English | [한국어](ko-KR/fsd-lite.md)

The nx-archweave Nx plugin checks your frontend app against canonical [Feature-Sliced Design](https://feature-sliced.design): a lint rule that knows the FSD layers reports imports that break FSD's rules, and generators add slices when you need them. It creates no layer folders up front. This page covers the layers, the `add-fsd-lite` setup, the boundary lint rule, the slice generators and the optional steiger check.

> [!NOTE]
> **"Lite" means a subset, never a variant.** The rules, the folder shape and the public-API convention are the canonical ones. Only the default scope is smaller.

## Canonical FSD vs. FSD Lite

| | Canonical FSD | FSD Lite |
| --- | --- | --- |
| Layers the rule knows | app, pages, widgets, features, entities, shared | 5 (4 on Next.js, whose own `app/` is the entry point) |
| Slices | segments (`ui/`, `model/`, `api/`, `lib/`, `config/`) | same |
| Public API | one `index.ts` per slice; no layer-level barrels | same |
| Imports | downward only; a slice only through its index | same, as one rule |
| Enforcement | up to the tooling | `error` or `warn`, set by the preset |
| Empty layers | a layer appears with its first slice | same, no placeholder folders |

What the short cells leave out:

- **Layers** — FSD Lite's default scope is five layers, four on Next.js (see Layers below, per framework). You get `widgets` only when you ask for it with the `widget` generator. The lint rule knows all six layers.
- **Slices** — Each slice holds its segments. The `page`/`widget`/`feature`/`entity` generators scaffold `index.ts` + `model/`, and you can add more with `--segments`.
- **Imports** — A slice never imports a sibling slice, except through `@x/<consumer>`. One lint rule checks all of these import rules inside the frontend app's source root. Imports of other workspace projects are left to Nx's module boundaries.
- **Enforcement** — The severity is `error` for `team` and `warn` for `quick-start`. The severity is the only preset-specific thing.

## Layers

Which layers the rule knows, and the generators create, depends on the **framework**, never on the preset:

| Framework | Layers |
| --- | --- |
| `react-vite` | `app`, `pages`, `features`, `entities`, `shared` |
| `next` | `pages` (in `_pages/`), `features`, `entities`, `shared` |
| `expo` | `app` (in `_app/` with expo-router), `pages`, `features`, `entities`, `shared`; `index.ios.tsx`-style platform files count as the index |
| `generic` | `app`, `pages`, `features`, `entities`, `shared` — any framework nx-archweave does not recognise; the report says so |

On Next.js, the pages layer lives in `_pages/`. Next.js owns `app/` and reads `src/pages` as its Pages Router, so FSD's own Next.js guide names the layer `_pages`.

Where the layers live:

- **Folder** — the frontend app's source root (`apps/<app>/src`, or the project's `sourceRoot`).
- **Which app** — the workspace's one frontend application, or the app that `--project` names. E2e projects and the backend `api` aren't candidates.
- **More than one candidate** — the run stops and lists the candidates.
- **React + Vite** — `src/app`, where Nx's React generator puts `app.tsx`, is the app layer. `src/main.tsx` sits outside every layer and isn't checked.

## Setup: `add-fsd-lite`

> [!NOTE]
> **`add-fsd-lite` creates no folders.** A layer appears when you add its first slice.

`add-fsd-lite` does three things:

1. It picks the app.
2. It wires the `archweave/fsd-boundaries` ESLint rule into the app's `eslint.config.mjs`. The rule ships inside the plugin as `@clearlydev/nx-archweave/eslint`, so you don't need an extra dependency.
3. It prints the layer guide.

Writing `eslint.config.mjs` follows the same contract as `add-backend`:

| Workspace | What happens to `eslint.config.mjs` |
| --- | --- |
| just created by the CLI | written for real (`--applyEslint`) |
| existing | a paste-ready snippet, unless you pass `--applyEslint` |
| a config shape it doesn't recognize | never touched |

Recognised shapes: `export default [...]` (Nx's templates) and an array exported by name — `const eslintConfig = [...]` or `defineConfig([...])`, then `export default eslintConfig` (create-next-app).

The change is two lines:

```js
import { fsdBoundaries } from '@clearlydev/nx-archweave/eslint';
export default [...baseConfig, ...fsdBoundaries({ severity: 'error', cwd: import.meta.dirname, root: 'src' })];
```

- `root` is the app's source root, relative to the config file: `src` for Nx's templates, `.` when the app keeps its code at its own root (a `sourceRoot` equal to the project root). `add-fsd-lite` writes the right one.
- `cwd: import.meta.dirname` anchors `root` and the aliases to the config file. Without it they are read from the directory ESLint starts in, so an editor or an `eslint` run from the workspace root would check nothing.

## The boundary rule

The rule reports four kinds of problems:

- an import from a higher layer
- an import of a sibling slice
- a sidestep of a public API: importing another slice's or a shared segment's internal file
- an import of a group of slices instead of one of its slices (see Slice groups below)

Which imports the rule checks:

- **Relative imports** — The rule resolves the path. So `../model/x` inside your own slice is fine, but `../sign-in` from a sibling slice isn't.
- **Aliases** — The rule checks `@/`, which Nx's Next.js template ships. It also checks every `"<prefix>*": ["<dir>/*"]` entry in the app's tsconfig `paths`, including its `extends` chain. Pass `aliases` to replace this whole alias list, or `tsconfig: false` to skip the tsconfig lookup.
- **Package specifiers** — never checked.

Severity:

- `--enforcement=error|warn` overrides `fsd.enforcement` in `toolkit.config.json`. `init` records that value from the preset.
- When the rule is already in the app's config at the value `toolkit.config.json` records and this run asks for the other preset value, `--applyEslint` changes it and the report says so (`severity warn → error`). Without `--applyEslint` the file stays as it is, the report says what differs, and `init` keeps the old value recorded.
- A severity you set yourself is left as it is and reported: a value that differs from the record (such as `'error'` raised by hand in a `quick-start` workspace), a value no preset writes (`'off'`, a number, a variable, no `severity` key), or any value when nothing is recorded.

## Policy: how strictly the tree is read

The rule's defaults are canonical FSD (the `basic` preset). Existing apps often use a few common variants; set them under `fsd` in `toolkit.config.json`. The rule reads that file at or above the app's ESLint config, so editing it changes what the rule reports, with no change to `eslint.config.mjs`. Options passed to `fsdBoundaries({...})` win over the file.

```jsonc
"fsd": {
  "preset": "basic",             // basic | practical
  "sliceGroups": "auto",         // "auto" | false | { "auto": true, "include": [], "exclude": [] }
  "sharedPublicApi": "segment",  // segment | component | file
  "testFiles": false,            // false | globs, relative to the source root
  "segments": [],                // extra folder names that are segments, never slices
  "platformSuffixes": [],        // index.<suffix>.<ext> is a public API too (React Native)
  "routerDirs": [],              // folders a framework's router owns, read as the app layer
  "unitTestRunner": "auto"       // auto | jest | vitest | none — for the slice generators
}
```

| Option | `basic` | `practical` |
| --- | --- | --- |
| `sliceGroups` | `auto` | `auto` |
| `sharedPublicApi` | `segment` | `file` |
| `testFiles` | `false` | `**/*.{spec,test}.*`, `**/__tests__/**` |

- **Slice groups** — A folder on a sliced layer that only groups slices (`features/mypage/order`, `features/mypage/claims`). The rule treats it as a group when it has no files of its own (so no `index.ts`), none of its folders is a segment (`ui`, `model`, `api`, `lib`, `config`, plus `segments`), and at least one of its folders has an `index.ts`. Slices in one group never import each other, and the group folder itself is not importable. Force a folder with `include`, rule one out with `exclude` (both as `<layer dir>/<name>`), or turn groups off with `false`. A slice generated by nx-archweave always has an `index.ts`, so it is never mistaken for a group.
- **`sharedPublicApi`** — `segment`: import `shared/ui`, never a file inside it. `component`: each component is its own public API (`shared/ui/button`), as FSD recommends to keep bundles small. `file`: any file inside `shared` may be imported directly; `shared` still may not import a layer above it.
- **`testFiles`** — Test files may import another slice's internals. Upward imports are reported in them too.
- **`platformSuffixes`** — With `["ios"]`, `index.ios.tsx` (any `index.<suffix>.<ext>`) is a slice's public API too. Empty in both presets. For an Expo app, `add-fsd-lite` passes `["ios", "android", "native", "web"]` to `fsdBoundaries({...})`.
- **`routerDirs`** — Folders a framework's router owns. The rule reads them as the composition root (the app layer), so they may re-export any layer below. Empty in both presets. For a Next.js app, `add-fsd-lite` passes `["pages"]`: the Pages Router's `pages/` re-exports page slices from `_pages/`.
- For an Expo or Next.js app, those values are options in its `eslint.config.mjs`, which win over the file; change them there.
- **Caching** — The group check reads the app's folders and notices changes while ESLint keeps running (an editor). `eslint --cache` (lint-staged, some editors) caches per file, so a group that appeared in another folder can show up only after that cache is cleared. `nx lint` doesn't use that per-file cache; its own task cache is covered in the next section.

### Adopting it in an existing app

1. **Describe the conventions the app already follows.** Set `fsd` in `toolkit.config.json` before you look at the report: `"preset": "practical"` when the app imports files from `shared` directly and its tests reach into other slices, plus `sliceGroups` and `segments` for its own folders. `doctor` suggests the `sharedPublicApi` value that fits your imports.
2. **Start with warnings.** `add-fsd-lite --enforcement=warn` puts `severity: 'warn'` in the app's `eslint.config.mjs` (with `--applyEslint`, or in the snippet it prints). Change it to `'error'` there once the count is down. To see the count, run `nx lint <app>`: `nx run-many` hides the output of tasks that pass, warnings included (add `--output-style=static` to see it).
3. **Keep existing violations out of the way.** ESLint's bulk suppressions (`eslint --suppress-all`) record the violations already there, so only new ones are reported. They need ESLint 9.24.0 or later and keep the record in `eslint-suppressions.json`.
4. **Skip Nx's cache after a policy change.** Nx caches `nx lint` by the project's files and its ESLint config. A `toolkit.config.json` outside the project folder isn't one of them, so after you edit `fsd` there, run `nx lint <app> --skip-nx-cache` to see the new result. A workspace `init` set up from 0.5.0 on usually has it among lint's inputs already (see [init](generators.md#init)). Otherwise, doctor's `fsd-lint-cache` check prints the snippet that fits your workspace.

## Generators

| Generator | Scaffolds |
| --- | --- |
| `page`, `widget`, `feature`, `entity` | a slice in `<src>/<layer>/<name>/` |
| `shared` | a segment in `<src>/shared/<name>/` |

The files each generator writes:

- **Slice** — `<src>/<layer>/<name>/index.ts`, `model/<name>.ts` and `model/<name>.spec.ts`. You also get an `index.ts` for each extra segment you ask for with `--segments=ui,api`. With `--group=mypage` the slice goes in `<src>/<layer>/mypage/<name>/`.
- **Segment** — `<src>/shared/<name>/index.ts`, `<name>.ts` and `<name>.spec.ts`.

How the generators behave:

- The slice generators create the layer folder on the way if it's missing.
- The name can come first: `nx g @clearlydev/nx-archweave:feature checkout`.
- The `.spec.ts` stub is written only when the app or workspace has jest or vitest (a test target, a runner config, a `test` block in a Vite config, or the dependency). Otherwise the report says it was skipped. `--unitTestRunner=jest|vitest|none` decides instead, and `fsd.unitTestRunner` in `toolkit.config.json` does it for every run.
- On Next.js, `page` lands in `_pages/`. To tell the framework, `page` uses `--frontend`, else the recorded frontend, else what it finds in the app (a `next.config` or Vite config, the targets' executors, the `react` dependency). An app it does not recognise is `generic`: no layer is renamed.
- Name `shared` segments by purpose: `ui`, `api`, `model`, `lib`, `config`. The `shared` generator refuses names that say what a thing is (`components`, `hooks`, `utils`, `types`, …).
- If a slice with the same name already exists, the generator skips it instead of overwriting it.
- The generators check that `--publicApiName` is a usable TypeScript identifier.

## Around it

- Whenever FSD is on, the agent-rules block gets a "Frontend Structure (FSD Lite)" section.
- doctor's `fsd-enforcement-applied` check warns you when no ESLint config imports the boundary rule.
- doctor's `fsd-lint-cache` check tells you when `toolkit.config.json` is not among lint's inputs.

## Storybook

`create-nx-archweave --storybook` sets it up for the app. In an existing workspace, run Nx's own setup, then `add-storybook`, which fits it to FSD: stories that reach every layer, `eslint-plugin-storybook` with the `storybook-static` ignore (with `--applyEslint`), and the app's Tailwind stylesheet in the preview when `add-tailwind` recorded the app. See [`add-storybook`](generators.md#add-storybook).

```bash
npx nx add @nx/storybook
npx nx g @nx/storybook:configuration @my-app/web --uiFramework=@storybook/react-vite   # Next.js: @storybook/nextjs
npx nx g @clearlydev/nx-archweave:add-storybook --applyEslint
```

Keep the stories next to their components:

- **Where stories go:** next to the component, like `src/shared/ui/button/button.stories.tsx` or `src/features/sign-in/ui/form.stories.tsx`.
- **The boundary rule treats a story like any file in its slice or segment.** A story may import its component, the rest of its own slice, and the layers below through their public API. An upward import is reported, and so is another slice's internal file.
- **Mocks from another slice:** to let stories import them, add stories to `testFiles` in `toolkit.config.json`. `testFiles` replaces the preset's list, so keep the test patterns you rely on. Upward imports are still reported in stories.

  ```jsonc
  {
    "fsd": {
      "testFiles": ["**/*.{spec,test}.*", "**/__tests__/**", "**/*.stories.*"]
    }
  }
  ```

- **Storybook's own lint rules:** `add-storybook --applyEslint` adds `eslint-plugin-storybook` to the app's `eslint.config.mjs`, next to the FSD rule. Without `--applyEslint` its report shows the lines, which look like this:

  ```js
  import storybook from 'eslint-plugin-storybook';

  export default [
    // ...the existing config, with fsdBoundaries(...)
    { ignores: ['storybook-static'] },
    ...storybook.configs['flat/recommended'],
  ];
  ```

`.storybook/` sits outside the source root, so the boundary rule doesn't check it.

## Optional: steiger

[steiger](https://github.com/feature-sliced/steiger) is the official FSD linter. The slice generators write canonical FSD, so steiger's recommended rules apply to them as is. Run `add-fsd-lite --steiger` to opt in, or answer yes to steiger in `create-nx-archweave` (`--steiger`; `init --steiger` passes it on). It adds three things:

- the app's `steiger.config.mjs` with the recommended rules. It sets `insignificant-slice` to a warning, because a fresh slice has no references yet. On Next.js, it also turns off the `_pages` typo rule.
- an `fsd-check` target on the app
- the two devDependencies in the root `package.json`. You run the install command it prints. A steiger already there below `^0.10.0` is left as it is: the report says why (steiger 0.7 pulls in zod 3.25.x, which the advisory GHSA-mrhx-c7xc-m3w5 covers) and prints the command that raises it.

The steiger check isn't part of `nx lint`, so run it on its own:

```sh
nx run <app>:fsd-check
```

On a new workspace it reports 0 errors; the `insignificant-slice` warnings on new slices (nothing imports them yet) are expected.

> [!IMPORTANT]
> steiger needs **Node ≥ 22.18**.
