# nx-archweave — Nx 워크스페이스의 아키텍처 규칙을 대신 설정해 주는 플러그인

> **Nx, JavaScript 풀스택 개발자가 쉽게 쓸 수 있도록.**

[![npm: @clearlydev/nx-archweave](https://img.shields.io/npm/v/@clearlydev/nx-archweave?label=%40clearlydev%2Fnx-archweave)](https://www.npmjs.com/package/@clearlydev/nx-archweave) [![npm: create-nx-archweave](https://img.shields.io/npm/v/create-nx-archweave?label=create-nx-archweave)](https://www.npmjs.com/package/create-nx-archweave) [![CI](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml/badge.svg)](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | 한국어

React나 Next.js, 그리고 NestJS나 Express는 알지만 Nx는 처음 설정해 보는 분을 위한 도구예요. nx-archweave가 워크스페이스를 대신 설정해 줘요. 프론트엔드와 백엔드가 서로의 코드를 import하지 못하게 하고, AI 에이전트 규칙 파일을 두고, 프론트엔드에는 Feature-Sliced Design(FSD Lite) import 린트를 걸어요. 백엔드의 OpenAPI 문서로 만드는 타입 있는 API 클라이언트(`add-openapi`)와 AI PR 리뷰(beta)는 선택 기능이에요.

워크스페이스는 Nx의 `create-nx-workspace`가 만들고, 앱은 Nx 제너레이터가 추가해요. nx-archweave는 그 주변 설정을 더해요. Nx 24에서 확인했어요. 플러그인의 `@nx/devkit`은 nx 23–25를 허용하고, 그 밖의 nx는 `doctor`가 알려 줘요. [Nx 플러그인 레지스트리](https://nx.dev/docs/plugin-registry)에 등록돼 있어요.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/workspace-ko-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/workspace-ko-light.svg">
  <img alt="create-nx-archweave가 만든 워크스페이스: FSD 레이어가 있는 Next.js 앱(apps/web), NestJS 앱(apps/api), 두 앱이 함께 쓰는 libs/shared-types. import는 FSD 레이어 아래로, 그리고 두 앱에서 shared-types로 가요. 위 레이어를 import하면 archweave/fsd-boundaries가 알려 주고, 다른 앱 코드를 상대 경로로 import하면 린트 에러, 패키지 내부 파일이나 패키지 이름만으로 import하면 타입 검사와 빌드가 실패해요." src="docs/assets/workspace-ko-light.svg" width="1000">
</picture>

`npx create-nx-archweave my-app`에 Next.js, NestJS, pnpm을 고른 워크스페이스에 `add-openapi`를 돌리고 FSD 레이어마다 슬라이스를 하나씩 만든 모습이에요. 같은 워크스페이스를 글로 보면 이래요(테스트 파일과 테스트 설정, TypeScript 설정, `public/`, 에디터·포매터 설정은 뺐어요).

```text
my-app/
├── apps/
│   ├── api/                       # NestJS 앱, scope:backend
│   │   ├── src/
│   │   │   ├── app/               # app.controller.ts, app.module.ts, app.service.ts
│   │   │   ├── assets/
│   │   │   ├── main.ts
│   │   │   └── openapi.ts         # add-openapi
│   │   ├── eslint.config.mjs
│   │   ├── package.json           # shared-types를 의존성으로 둬요
│   │   └── webpack.config.js
│   └── web/                       # Next.js 앱, scope:frontend
│       ├── src/
│       │   ├── app/               # Next.js 라우터: layout.tsx, page.tsx, api/
│       │   ├── _pages/home/       # FSD 레이어, 슬라이스 제너레이터가 만들어요:
│       │   ├── widgets/header/    #   pages, widgets, features, entities, shared
│       │   ├── features/greet/
│       │   ├── entities/user/
│       │   └── shared/            # ui/, 그리고 add-openapi의 api/와 proxy/
│       ├── eslint.config.mjs      # archweave/fsd-boundaries 규칙
│       ├── next.config.js
│       └── package.json           # shared-types를 의존성으로 둬요
├── libs/
│   └── shared-types/              # scope:shared, 두 앱이 import해요
│       ├── openapi/api.json       # add-openapi
│       ├── src/
│       │   ├── generated.ts       # add-openapi
│       │   ├── index.ts
│       │   └── lib/api-types.ts
│       └── package.json
├── .agents/                       # 고른 AI 호스트용으로 Nx가 만드는 에이전트 파일
├── .claude/
├── .codex/
├── .github/PULL_REQUEST_TEMPLATE.md
├── .gitignore
├── AGENTS.md                      # 에이전트 규칙 블록(Nx 섹션 뒤)
├── CLAUDE.md                      # 같은 블록
├── README.md
├── eslint.config.mjs              # 프론트엔드/백엔드 경계 규칙
├── nx.json
├── orval.config.mjs               # add-openapi
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── toolkit.config.json            # create가 고른 설정, 제너레이터가 읽어요
```


## 제공하는 것

- **프론트엔드/백엔드 경계** — 다른 앱의 코드를 상대 경로로 import하면 린트 에러예요(Nx의 `@nx/enforce-module-boundaries`). 패키지 내부 파일(deep import)이나 패키지 이름만으로 import하면 린트는 통과하지만 타입 검사와 빌드가 실패해요. `scope:` 태그가 양쪽 라이브러리를 갈라놔요. [경계](docs/ko-KR/boundaries.md)
- **FSD Lite import 린트** — 프론트엔드 앱의 레이어와 슬라이스를 검사하는 `archweave/fsd-boundaries` ESLint 규칙이에요. [FSD Lite](docs/ko-KR/fsd-lite.md)
- **슬라이스 제너레이터** — 필요할 때 page, widget, feature, entity, shared 세그먼트를 추가해요. [슬라이스](docs/ko-KR/generators.md#슬라이스)
- **AI 에이전트 규칙 파일** — `CLAUDE.md`와 `AGENTS.md`. nx-archweave는 표시된 블록만 갱신하고, 주변은 자유롭게 고칠 수 있어요. [에이전트 규칙](docs/ko-KR/getting-started.md#에이전트-규칙)
- **`doctor`** — 워크스페이스와 제너레이터가 설정한 것을 읽기만 하며 점검해요. [doctor](docs/ko-KR/generators.md#doctor)

각각 따로 켜고 끌 수 있는 선택 기능:

- **타입이 있는 API 클라이언트** — `add-openapi`가 OpenAPI 문서(NestJS 앱, URL 또는 파일)로 프론트엔드용 타입과 React Query 클라이언트를 만들어요. [add-openapi](docs/ko-KR/generators.md#add-openapi)
- **GitHub 이슈/PR 템플릿** — [add-github-templates](docs/ko-KR/generators.md#add-github-templates)
- **자동 PR 리뷰(beta)** — 고른 AI 프로바이더로 동작해요. 요청하지 않으면 꺼져 있어요(`team` 프리셋은 켜요). [자동 PR 리뷰](docs/ko-KR/pr-review.md)

## 빠른 시작

### 새 워크스페이스

1. 만들어요. CLI가 프론트엔드, 백엔드, 프리셋을 묻고, 플래그로 줘도 돼요.
   ```bash
   npx create-nx-archweave my-app        # 또는: pnpm dlx create-nx-archweave my-app
   ```
2. 들어가서 Nx가 설정한 검사를 돌려요.
   ```bash
   cd my-app
   npx nx run-many -t lint,build,test
   ```
3. CLI가 출력한 리포트를 읽어요. 설정한 것과 직접 해야 할 일을 알려 줘요.

### 기존 Nx 워크스페이스

1. 워크스페이스의 패키지 매니저로 루트에 플러그인을 추가해요.
   ```bash
   npm install -D @clearlydev/nx-archweave      # pnpm-workspace.yaml이 있는 pnpm: pnpm add -D -w
   ```
2. 설치를 커밋해요. `init`은 깨끗한 작업 트리에서만 돌아요.
3. `init`이 쓸 내용을 미리 본 뒤 실행해요.
   ```bash
   npx nx g @clearlydev/nx-archweave:init --dryRun
   npx nx g @clearlydev/nx-archweave:init
   ```
4. 결과를 점검해요. 읽기만 해요.
   ```bash
   npx nx g @clearlydev/nx-archweave:doctor
   ```

아직 Nx 워크스페이스가 아니거나 yarn·bun을 쓴다면 [시작하기](docs/ko-KR/getting-started.md#기존-nx-워크스페이스)를 보세요.

## 실행하면 일어나는 일

```mermaid
flowchart TD
  accTitle: create-nx-archweave와 init이 실행되는 순서
  accDescr: 두 입구 모두 init으로 모여요. 새 워크스페이스는 create-nx-workspace와 Nx 제너레이터가 먼저 만들고, 기존 워크스페이스는 플러그인 설치, 커밋, --dryRun 미리보기를 거쳐요. 커밋하지 않은 변경이 있으면 init은 아무것도 쓰지 않아요. init은 기본으로 add-fsd-lite, add-agent-rules, add-github-templates를, 선택한 경우 add-backend, add-tailwind, add-storybook, add-review를 돌리고 리포트를 찍어요.
  subgraph NEW["새 워크스페이스"]
    N1["npx create-nx-archweave"] --> N2["Nx 워크스페이스 만들기<br/>create-nx-workspace"]
    N2 --> N3["앱 만들기<br/>Nx 공식 제너레이터"]
    N3 --> N4["플러그인 설치"]
  end
  subgraph OLD["기존 Nx 워크스페이스"]
    E1["플러그인 설치"] --> E2["커밋"]
    E2 --> E3["미리보기<br/>init --dryRun"]
    E3 --> E4{"작업 트리가<br/>깨끗한가?"}
  end
  N4 --> I["init 실행"]
  E4 -- 예 --> I
  E4 -- 아니오 --> R["거절<br/>아무것도 쓰지 않음"]
  I --> CORE
  subgraph CORE["기본으로 실행"]
    direction LR
    G1["add-fsd-lite"] --> G2["add-agent-rules"] --> G3["add-github-templates"]
  end
  CORE --> CHOSEN
  subgraph CHOSEN["선택한 경우"]
    direction LR
    O1["add-backend"]
    O2["add-tailwind"]
    O3["add-storybook"]
    O4["add-review"]
    O1 ~~~ O2 ~~~ O3 ~~~ O4
  end
  CHOSEN --> P["리포트"]
  P --> L["나중에<br/>add-openapi · 슬라이스"]
  classDef optional stroke-dasharray:5 5,stroke:#8b949e
  classDef refused stroke:#e5534b,stroke-width:2px
  class O1,O2,O3,O4,L optional
  class R refused
```

제너레이터는 하나씩 따로 돌릴 수도 있어요: [제너레이터](docs/ko-KR/generators.md). 이 레포의 패키지 구성은 [아키텍처](docs/ko-KR/architecture.md)를 보세요.

| 패키지 | 설명 |
| --- | --- |
| [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) | Nx 플러그인: 제너레이터, ESLint 규칙, `doctor` |
| [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave) | CLI: 빈 디렉터리에서 설정 완료된 워크스페이스까지 한 번에 |

**요구 사항:** Nx 24(확인한 버전. 플러그인의 `@nx/devkit`은 nx 23–25를 허용해요), Node >= 22.18, 그리고 npm, pnpm >= 10, yarn(classic·berry), bun 중 하나. 쓰는 Node 줄의 최신 패치 버전을 쓰세요. [2026년 11월 보안 릴리스](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)는 22.23.5, 24.22.3, 26.13.1이에요.

> [!NOTE]
> 도구의 리포트는 영어로 출력돼요. `--locale`은 *생성되는 콘텐츠*(에이전트 규칙, 템플릿, 리뷰 프롬프트)의 언어를 정하고, CLI 출력은 바꾸지 않아요.

## 자주 묻는 질문

### nx-archweave는 Nx와 무엇이 다른가요?

Nx 위에서 동작하고, Nx를 대신하지 않아요. 워크스페이스는 Nx의 `create-nx-workspace`가, 앱은 Nx 제너레이터가 만들고, nx-archweave는 거기에 설정을 더해요. 빌드, 테스트, 린트는 그대로 Nx로 돌려요.

### Nx 워크스페이스에서 Feature-Sliced Design을 강제하려면?

플러그인의 `init` 제너레이터를 실행하세요. 프론트엔드 앱에 `archweave/fsd-boundaries` ESLint 규칙을 설정해요. `quick-start` 프리셋은 `warn`, `team`은 `error`예요. [FSD Lite](docs/ko-KR/fsd-lite.md)

### Nx 모노레포에서 프론트엔드와 백엔드가 서로 import하지 못하게 하려면?

백엔드를 고르세요(`--backend=nest`나 `--backend=express`, 또는 `add-backend` 제너레이터). 앱에 `scope:frontend`, `scope:backend` 태그가 붙어요. 그러면 Nx의 `@nx/enforce-module-boundaries`가 한 앱에서 다른 앱의 코드를 상대 경로로 import하는 것을 린트 에러로 보고하고, 한쪽 태그가 붙은 라이브러리를 다른 쪽에서 쓰지 못하게 해요. 패키지 내부 파일(deep import)이나 패키지 이름만으로 import하면 린트는 통과하지만 타입 검사와 빌드가 실패해요.

### AI 에이전트 규칙(CLAUDE.md, AGENTS.md)을 추가하려면?

`add-agent-rules`를 실행하세요. `CLAUDE.md`(Claude Code)와 `AGENTS.md`(Codex, Cursor, Gemini CLI)에 표시된 블록 하나를 쓰고, 이후에는 그 블록만 갱신해요. `--dryRun`으로 미리 볼 수 있어요.

### 기존 Nx 워크스페이스에도 쓸 수 있나요?

네. 플러그인을 설치하고 커밋한 뒤 `init`을 실행하세요([빠른 시작](#기존-nx-워크스페이스)). 커밋하지 않은 변경이 있으면 `init`은 실행을 거절하고, `--dryRun`으로 먼저 미리 볼 수 있어요.

### AI 프로바이더가 꼭 있어야 하나요?

아니요. AI PR 리뷰는 선택 기능이고 beta이며, 사람의 리뷰를 대신하지 않아요. `quick-start`는 꺼 두고 `team`은 켜요.

## nx-archweave 걷어내기

nx-archweave가 쓰는 건 평범한 코드와 설정이에요. 설정한 뒤에도 패키지를 불러오는 곳은 각 프론트엔드 앱의 `eslint.config.mjs`(FSD 규칙)와, 설정했다면 AI 리뷰 워크플로예요. 이것들을 먼저 빼고 패키지를 지워요.

1. **FSD 규칙.** 각 프론트엔드 앱의 `eslint.config.mjs`에서 `fsdBoundaries` import와 `...fsdBoundaries({…})` 항목을 지워요. 루트 `eslint.config.mjs`의 프론트엔드/백엔드 금지 규칙은 Nx 자체의 `@nx/enforce-module-boundaries`라서 남겨도 돼요.
2. **AI 리뷰**를 설정했다면: 브랜치의 필수 체크에서 `review`를 뺀 뒤, 워크플로 파일과 시크릿을 지워요. [리뷰 끄기](docs/ko-KR/pr-review.md#리뷰-끄기)
3. **패키지.** 패키지 매니저로 `@clearlydev/nx-archweave`를 지워요(`pnpm remove -w @clearlydev/nx-archweave`). pnpm이라면 설치할 때 pnpm이 `pnpm-workspace.yaml`의 `minimumReleaseAgeExclude`에 이 패키지 줄을 넣었는지 보고, 있으면 지워요.
4. **선택: `toolkit.config.json`.** 패키지가 없으면 아무것도 읽지 않아요. 지우고, `nx.json`의 `targetDefaults.lint.inputs`에서 `{workspaceRoot}/toolkit.config.json`도 지워요.
5. **선택: 에이전트 규칙 블록.** `CLAUDE.md` / `AGENTS.md`에서 `<!-- nx-archweave:agent-rules start … -->`부터 `<!-- nx-archweave:agent-rules end -->`까지 지워요. 그 주변 글은 그대로 두면 돼요.

`add-openapi`까지 쓴 Next.js + NestJS 워크스페이스(pnpm)에서 1단계와 3–5단계를 이 순서로 확인했어요. 단계마다 `lint`, `build`, `typecheck`, `test`가 계속 통과했고, 생성된 API 클라이언트도 마찬가지였어요. 자세한 내용: [nx-archweave 제거](docs/ko-KR/getting-started.md#nx-archweave-제거하기)


## 왜 만들었나

Nx로 풀스택 JavaScript 프로젝트를 시작하면, 제품 코드를 한 줄 쓰기 전에 정할 게 많아요. 폴더를 어떻게 나눌지, 레이어가 거꾸로 import하는 걸 어떻게 막을지, `CLAUDE.md`에 무엇을 넣을지, 어떤 GitHub 템플릿을 둘지, AI 코드 리뷰를 붙일지. nx-archweave는 이 질문들에 프리셋으로 답하고, 각 조각은 따로 실행하고 미리 보고 건너뛸 수 있어요.

설계의 바탕:

1. **AI 리뷰는 처음부터 끝까지 선택 사항이에요.** 리뷰를 끄면 워크스페이스에 리뷰 관련 산출물이 하나도 없고, 나머지는 AI 프로바이더 없이 온전히 동작해요.
2. **제너레이터는 예고 없이 바꾸지 않아요.** 쓰기 전에 무엇을 할지 보여 주고(`--dryRun`), 다른 도구를 실행하는 제너레이터는 `--apply`를 줄 때만 동작해요. 두 번 실행해도 달라지는 게 없고, 전제 조건이 맞지 않으면 예외 대신 이유를 알려 줘요. [동작 계약](docs/ko-KR/behavioral-contracts.md)

## 문서

- **[시작하기](docs/ko-KR/getting-started.md)** — 설치, create CLI의 질문과 플래그, 기존 워크스페이스에 플러그인 추가, 제거
- **[제너레이터와 프리셋](docs/ko-KR/generators.md)** — 모든 제너레이터와 프리셋별로 켜지는 것
- **[자동 PR 리뷰](docs/ko-KR/pr-review.md)** — 설정하기, 프로바이더, 체크가 초록·빨강이 되는 경우, 문제 해결
- **[FSD Lite](docs/ko-KR/fsd-lite.md)** — 레이어 규칙, `archweave/fsd-boundaries` ESLint 규칙, steiger
- **[강제되는 경계](docs/ko-KR/boundaries.md)** — 풀스택 워크스페이스의 프론트엔드·백엔드·shared 범위 규칙
- **[선택형 플러그인](docs/ko-KR/plugins.md)** — 호스트별 플러그인 카탈로그, 설치와 검증
- **[동작 계약](docs/ko-KR/behavioral-contracts.md)** — 모든 제너레이터가 지키는 약속: 미리보기, 멱등성, 거부 보고
- **[리포지토리 구조](docs/ko-KR/architecture.md)** — 패키지들이 어떻게 맞물리는지

## 기여하기

개발 환경, 엔드투엔드 스크립트, CI, 릴리스 절차는 [CONTRIBUTING.md](CONTRIBUTING.md)에 있어요. 보안 문제는 [SECURITY.md](SECURITY.md)의 절차대로 알려 주세요.

## 라이선스

[MIT](LICENSE)
