# nx-archweave — Nx 워크스페이스의 아키텍처 규칙을 대신 설정해 주는 플러그인

[![npm: @clearlydev/nx-archweave](https://img.shields.io/npm/v/@clearlydev/nx-archweave?label=%40clearlydev%2Fnx-archweave)](https://www.npmjs.com/package/@clearlydev/nx-archweave) [![npm: create-nx-archweave](https://img.shields.io/npm/v/create-nx-archweave?label=create-nx-archweave)](https://www.npmjs.com/package/create-nx-archweave) [![CI](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml/badge.svg)](https://github.com/clearlydev/nx-archweave/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) | 한국어

Feature-Sliced Design(FSD) import 린트, 프론트엔드·백엔드 모듈 경계, AI 에이전트 규칙 파일을 설정해요. AI PR 리뷰는 선택 기능이에요(beta).

> Nx, JavaScript 풀스택 개발자가 쉽게 쓸 수 있도록.

**대상:** Nx 워크스페이스에서 React(Vite)나 Next.js 프론트엔드를, Express·NestJS 백엔드와 함께 또는 없이 만드는 JavaScript·TypeScript 팀. Nx 24에서 확인했어요(CI와 create CLI가 만드는 워크스페이스가 Nx 24예요). 플러그인의 `@nx/devkit`은 nx 23–25를 허용하고, 그 밖의 nx는 `doctor`가 알려 줘요. [Nx 플러그인 레지스트리](https://nx.dev/docs/plugin-registry)에 등록된 커뮤니티 플러그인이에요.

**시작:** 새 워크스페이스는 `npx create-nx-archweave my-app`, 기존 워크스페이스는 [플러그인 추가](#빠른-시작).

**nx-archweave**는 Nx 플러그인과 `create-*` CLI예요. 대부분의 팀이 결국 손으로 만들게 되는 Nx 워크스페이스 설정을 대신 해 줘요.

## 제공하는 것

- 프론트엔드 앱을 위한 Feature-Sliced Design(FSD Lite) **`archweave/fsd-boundaries` ESLint 규칙**(quick-start는 `warn`, team은 `error`). 위 레이어 import, 형제 슬라이스 import, 공개 API(`index.ts`) 대신 내부 파일 import, 슬라이스 그룹 import를 보고해요. import만 검사해요. `add-fsd-lite --steiger`는 Feature-Sliced Design 프로젝트의 린터인 steiger를 선택형 `fsd-check` 타깃으로 추가해요.
- 백엔드를 고르면 **프론트엔드/백엔드 모듈 경계**: nx-archweave가 앱에 태그를 붙이고, Nx의 `@nx/enforce-module-boundaries` 규칙이 프론트엔드·백엔드 프로젝트 사이의 import를 린트 에러로 만들어요
- 필요할 때 FSD 슬라이스와 세그먼트를 만드는 **제너레이터**

각각 따로 켜고 끌 수 있는 선택 기능:

- 사용하는 AI 코딩 도구를 위한 **AI 에이전트 규칙 파일**
- **GitHub 이슈/PR 템플릿**
- 원하는 AI 프로바이더로 동작하는 **자동 PR 리뷰(beta)**. 가장 많이 검증된 프로바이더는 Claude이고, Gemini·GPT·Cursor는 그보다 덜 검증됐어요([프로바이더 상태](docs/ko-KR/pr-review.md#프로바이더-상태)). create CLI는 요청하지 않으면 꺼 둬요(`team` 프리셋은 켜요)

## 빠른 시작

```bash
# 새 워크스페이스, 설정까지 한 번에 (npm)
npx create-nx-archweave my-app

# pnpm으로 같은 작업
pnpm dlx create-nx-archweave my-app

# 또는 기존 워크스페이스에 플러그인 추가 (pnpm-workspace.yaml이 있는 pnpm: add -D -w)
npm install -D @clearlydev/nx-archweave
# init은 깨끗한 작업 트리에서만 돌아요: 설치를 먼저 커밋한 뒤 init을 실행하세요
```

| 패키지 | 설명 |
| --- | --- |
| [`@clearlydev/nx-archweave`](https://www.npmjs.com/package/@clearlydev/nx-archweave) | Nx 플러그인, 제너레이터 19종 |
| [`create-nx-archweave`](https://www.npmjs.com/package/create-nx-archweave) | CLI: 빈 디렉터리에서 설정 완료된 워크스페이스까지 한 번에 |

**요구 사항:** Nx 24(확인한 버전. 플러그인의 `@nx/devkit`은 nx 23–25를 허용해요), Node >= 22.18, 그리고 npm, pnpm >= 10, yarn(classic·berry), bun 중 하나. 쓰는 Node 줄의 최신 패치 버전을 쓰세요. [2026년 11월 보안 릴리스](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)는 22.23.5, 24.22.3, 26.13.1이에요.

> [!NOTE]
> 도구의 리포트는 항상 영어로 출력돼요. `--locale` 옵션은 *생성되는 콘텐츠*(에이전트 규칙, 템플릿, 리뷰 프롬프트)의 언어를 정해요. CLI 출력은 바뀌지 않아요.

## 자주 묻는 질문

### nx-archweave는 Nx와 무엇이 다른가요?

nx-archweave는 Nx 위에서 동작하고, Nx를 대신하지 않아요. create-nx-archweave는 Nx의 `create-nx-workspace`로 워크스페이스를 만들고 Nx 제너레이터로 앱을 추가해요. 그다음 플러그인의 제너레이터가 그 워크스페이스에 설정을 더해요. FSD import ESLint 규칙, Nx의 `@nx/enforce-module-boundaries`가 쓰는 프로젝트 태그와 규칙, 에이전트 규칙 파일, GitHub 템플릿, 그리고 선택으로 AI PR 리뷰 워크플로예요. 빌드, 테스트, 린트는 그대로 Nx로 돌려요(`nx run-many -t build,lint`).

### Nx 워크스페이스에서 Feature-Sliced Design을 강제하려면?

`@clearlydev/nx-archweave`를 설치하고 `init` 제너레이터를 실행하세요. 프론트엔드 앱에서 FSD 레이어·슬라이스 사이 import를 검사하는 `archweave/fsd-boundaries` ESLint 규칙을 설정해요. `--applyEslint`를 주면 앱의 `eslint.config.mjs`에 직접 쓰고, 아니면 붙여 넣을 줄을 출력해요(create-nx-archweave는 `--applyEslint`를 대신 넘겨요). `quick-start` 프리셋은 위반을 경고로, `team`은 에러로 보고해요.

### Nx 모노레포에서 프론트엔드와 백엔드가 서로 import하지 못하게 하려면?

백엔드를 고르세요. create-nx-archweave의 `--backend=express`나 `--backend=nest`, 또는 `add-backend` 제너레이터예요. nx-archweave Nx 플러그인이 프론트엔드 앱에 `scope:frontend`, api에 `scope:backend` 태그를 붙이고, Nx의 `@nx/enforce-module-boundaries` 규칙이 둘 사이의 import를 린트 에러로 보고해요.

### AI 에이전트 규칙(CLAUDE.md, AGENTS.md)을 추가하려면?

`add-agent-rules` 제너레이터를 실행하세요. Claude Code용 `CLAUDE.md`, Codex·Cursor·Gemini CLI용 `AGENTS.md`에 표시된 블록 하나를 쓰고, 그 블록만 갱신해요. 주변 글은 건드리지 않아요. `--dryRun`으로 미리 볼 수 있어요.

### 기존 Nx 워크스페이스에도 쓸 수 있나요?

네. 워크스페이스의 패키지 매니저로 `@clearlydev/nx-archweave`를 설치하고 커밋한 뒤 `init`을 실행하세요. 커밋하지 않은 변경이 있으면 `init`은 실행을 거절하고, `--dryRun`으로 먼저 미리 볼 수 있어요. Nx 24에서 확인했어요(CI가 Nx 24로 돌아요). 플러그인의 `@nx/devkit`은 nx 23–25를 허용하고, 그 밖의 nx는 `doctor`가 알려 줘요.

### AI 프로바이더가 꼭 있어야 하나요?

아니요. AI PR 리뷰는 선택 기능이고 beta예요. `quick-start`는 꺼 두고 `team`은 켜요. 가장 많이 검증된 프로바이더는 Claude예요. 사람의 리뷰를 대신하지는 않아요.

## 왜 만들었나

Nx는 강력해요. 그래도 풀스택 JS 개발자가 새 프로젝트를 시작하면, 제품 코드를 한 줄 쓰기 전에 정할 게 많아요.

- 폴더를 어떻게 나눌지
- 레이어가 거꾸로 import 하는 걸 어떻게 막을지
- `CLAUDE.md`에 무엇을 넣을지
- 어떤 GitHub 템플릿을 둘지
- AI 코드 리뷰를 붙일지 말지

nx-archweave는 이 5가지 질문에 **프리셋 기반** 제너레이터로 답해요. 그러면서도 각 조각을 따로 실행하고, 미리 보고, 건너뛸 수 있어요. 설계 전체를 이끄는 불변식은 2가지예요.

1. **AI 리뷰는 처음부터 끝까지 선택 사항이에요.** 리뷰를 끄고 생성한 워크스페이스에는 리뷰 관련 산출물이 하나도 없어요. AI 프로바이더가 없어도 라이브러리는 온전히 동작해요. 리뷰를 켜면, 생성된 워크플로는 프로바이더 시크릿을 등록하기 전까지 안내만 남기고 초록으로 끝나요. 등록한 뒤에는 막아야 할 발견 항목이 있거나, AI 리뷰가 읽을 수 있는 판정을 남기지 않으면 `review` 체크가 실패해요.
2. **제너레이터는 예고 없이 아무것도 바꾸지 않아요.** 모든 제너레이터는 파일을 쓰기 전에 무엇을 할지 먼저 보여 줘요. 워크스페이스 제너레이터는 `--dryRun`으로 미리 봐요. `--apply`를 줄 때까지 미리보기만 하는 제너레이터는 셋이에요. 다른 도구를 실행하거나 그 결과를 기록하기 때문이에요. `install-integration`은 AI 호스트의 공식 설치 명령을 실행해요(project·local 범위는 워크스페이스의 `.claude/` 설정에, user 범위는 워크스페이스 밖에 써요). `record-integration`은 검증한 설치를 기록하고, `allow-builds`는 `pnpm-workspace.yaml`을 고치고 `pnpm rebuild`를 실행해요. Nx 자체의 `--dry-run`이 있으면 `--apply`보다 우선해요. 같은 제너레이터를 두 번 실행해도 달라지는 건 없어요. 전제 조건이 맞지 않으면 예외를 던지는 대신 이유를 알려 줘요.

## 문서

- **[시작하기](docs/ko-KR/getting-started.md)** — 설치, create CLI의 질문과 플래그, 기존 워크스페이스에 플러그인 추가
- **[제너레이터와 프리셋](docs/ko-KR/generators.md)** — 제너레이터 19종과 프리셋별로 켜지는 것
- **[자동 PR 리뷰](docs/ko-KR/pr-review.md)** — 설정하기, 프로바이더, 체크가 초록·빨강이 되는 경우, 문제 해결
- **[FSD Lite](docs/ko-KR/fsd-lite.md)** — 레이어 규칙, `archweave/fsd-boundaries` ESLint 규칙, Steiger
- **[강제되는 경계](docs/ko-KR/boundaries.md)** — 풀스택 워크스페이스의 프론트엔드·백엔드·shared 범위 규칙
- **[선택형 플러그인](docs/ko-KR/plugins.md)** — 호스트별 플러그인 카탈로그, 설치와 검증
- **[동작 계약](docs/ko-KR/behavioral-contracts.md)** — 모든 제너레이터가 지키는 약속: 미리보기, 멱등성, 거부 보고
- **[리포지토리 구조](docs/ko-KR/architecture.md)** — 패키지들이 어떻게 맞물리는지

## 기여하기

개발 환경, 엔드투엔드 스크립트, CI, 릴리스 절차는 [CONTRIBUTING.md](CONTRIBUTING.md)에 있어요. 보안 문제는 [SECURITY.md](SECURITY.md)의 절차대로 알려 주세요.

## 라이선스

[MIT](LICENSE)
