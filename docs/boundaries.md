# Enforced boundaries (full-stack)

English | [한국어](ko-KR/boundaries.md)

When you pick a backend, the workspace comes out in this shape. The arrows are the imports that are allowed. Other imports between the two apps end like this in a workspace create-nx-archweave made (checked on 0.10.1 with Next.js, NestJS and pnpm): importing the other app's code by a relative path is a lint error (`@nx/enforce-module-boundaries`); a deep import (`@my-org/api/src/…`) or an import by package name alone gets past lint, and the type check and the build fail on it ([#89](https://github.com/clearlydev/nx-archweave/issues/89)).

```
apps/
  web    (React/Next, FSD Lite rule)    ──┐
                                          ├──▶  libs/shared-types (scope:shared)
  api    (Express/Nest, official shape) ──┘
```

## The rules

The rules work as a deny list:

| Tag | Rule |
| --- | --- |
| `scope:frontend` | may never depend on `scope:backend` |
| `scope:backend` | may never depend on `scope:frontend` |
| `scope:shared` | stays side-free |

- **Your graph keeps working.** Nx generates an allow-all baseline, and these three rules sit on top of it. A dependency has to pass both. So your existing project graph keeps working untouched. Only imports between tagged frontend and backend projects are checked (between the two apps, lint reports a relative-path import; see above). A project with none of the three tags isn't covered, so tag the libraries you add (see below).
- **The apps are tagged for you.** To extend the net, tag backend-only libraries `scope:backend` and frontend-only libraries `scope:frontend`. The same rules then cover those libraries too.
- **Your AI agents know the tags.** With a backend, the agent-rules block gets a "Module Boundaries" section. It names these three tags (or the ones you set in `toolkit.config.json`) and tells the agent to tag a new library right away, for example `nx g @nx/js:lib libs/<name> --tags=scope:shared`.
- **`doctor` keeps watching.** If your config is still on the bare allow-all default, the `boundary-constraints-applied` check reports "boundaries are NOT enforced". The `boundary-untagged-projects` check lists every project (e2e projects aside) that carries none of the three tags, because the rules don't cover it. The `shared-types-dependency` check lists the projects that import the shared-types package without declaring it in their package.json, with the line to add and the install to run (pnpm and bun don't link it otherwise). It never edits package.json. The `shared-types-entry` check warns when a Next.js app sits next to a shared-types entry that re-exports by relative path, as in workspaces made before 0.8.0. Turbopack can't resolve that path, so importing a value from shared-types fails the app's build. The check says how to rewrite the entry, and running add-backend again rewrites it while it is still the 0.7 template. It also warns when the rewritten entry has lost its `eslint-disable` comment in a workspace whose ESLint config loads `@nx/eslint-plugin`, and shows the line to put back. Keep the subpath re-exports: switching to relative imports brings the Turbopack failure back.

> [!NOTE]
> **nx-archweave never rewrites your ESLint config blindly.** If it doesn't recognize something in your ESLint config, it leaves that part byte-for-byte untouched and gives you a paste-ready snippet instead.

## Existing workspaces

- `add-backend` finds the frontend app and the `api` app by their declared `projectType`. If a project doesn't declare one, it uses the type Nx infers.
- That means it also works in workspaces made with the classic `react-monorepo` preset, whose apps are plain `package.json` projects.
- If the `api` app is missing, `add-backend` refuses and prints the official commands to create it next to the frontend (`apps/api`).
- **Your own tags.** If the workspace already has a tag scheme, name the role tags in `toolkit.config.json`. `add-backend` then tags the apps, writes the deny rules, and `doctor` checks them with those names. A tag already present is never added twice, and existing tags are never removed.
- **Your own shared-types location, or none.** `sharedTypes` moves the lib and its import path, or turns it off.
- **More than one frontend.** `add-backend` wires one frontend app. With several it refuses and lists them, so pick one with `--frontendProject=<name>`. `init` passes the app `--project` names only when it names exactly one; with `--project=web,admin`, leave `--backend` out of `init` (add-backend would refuse, and `init` exits non-zero when a section aborts) and run `add-backend --frontendProject=<name>` afterwards. Then add the frontend tag (`scope:frontend`, or your own) to the other frontend apps' `tags`: the same deny rules cover them.
- **Constraints you already wrote.** `add-backend` writes its rules into the root ESLint config only while `depConstraints` is still Nx's allow-all default. If you have entries of your own (a second tag axis such as `type:` next to `scope:`, for example), it leaves the file as it is and prints the entries to merge. Rules for your other tag axes stay yours to write.

```jsonc
{
  "boundaries": { "tags": { "frontend": "type:web", "backend": "type:api", "shared": "type:shared" } },
  "sharedTypes": { "path": "packages/types", "importPath": "@acme/types" }  // or false
}
```

> [!NOTE]
> **Express 4.** Say you pick Express in a workspace whose `@nx/react` expects Express 4. The printed commands first declare `express` in that range, so npm doesn't reject the generated app.
