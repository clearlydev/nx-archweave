# 제너레이터와 프리셋

[English](../generators.md) | 한국어

제너레이터 19종 전체와 각 옵션, 그리고 `init`이 구체적인 기본값으로 바꾸는 프리셋 2종(`quick-start`, `team`)을 정리했어요. `solo`는 `quick-start`의 별칭이에요.

## 제너레이터

제너레이터 19종을 역할별로 묶었어요. 묶음마다 짧은 표가 먼저 나오고, 이어서 제너레이터별 섹션에 옵션을 정리했어요.

제너레이터가 출력하는 명령은 워크스페이스의 패키지 매니저 형태를 따라요(`pnpm nx`, `npm exec nx --`, `yarn nx`, `bun nx`). 매니저는 lockfile이나 `toolkit.config.json`에서 읽어요. 둘 다 없으면 nx 명령은 `npx nx`로, 설치 명령은 pnpm 형태로 출력하고 쓰는 매니저의 형태로 바꾸라는 안내를 붙여요. add-tailwind, add-storybook, add-fsd-lite, add-backend, add-openapi가 의존성을 바꾼 뒤 출력하는 설치 명령은 CI에서도 lockfile을 갱신할 수 있게 나와요. pnpm은 `pnpm install --no-frozen-lockfile`, yarn 2 이상은 `yarn install --no-immutable`이에요(둘 다 `CI=true`면 lockfile을 잠가요). npm, bun, yarn 1은 그대로예요.

### 설정과 진단

| 제너레이터 | 역할 |
| --- | --- |
| `init` | 프리셋으로 워크스페이스 설정 |
| `doctor` | 읽기 전용 진단, 파일 쓰기 없음 |

#### `init`

프리셋 기반 파이프라인이에요. 프리셋과 스택 축에 따라 `add-fsd-lite`, `add-agent-rules`, `add-github-templates`, `add-review`, `add-backend`를 실행하고, 요청하면 `add-tailwind`와 `add-storybook`도 실행해요. 마지막에 best-effort 검증을 수행해요.

- `--preset`, `--frontend`, `--backend`, `--packageManager`, `--locale`
- `--aiHosts`, `--reviewProvider`
- `--fsd`, `--agentRules`, `--githubTemplates`, `--review`
- `--applyEslint`, `--allowDirty`, `--dryRun`
- `--tailwind` — 프런트 앱(`--project`로 준 앱 모두)에 `add-tailwind`를 실행해요. 빼면 `tailwind.projects`에 기록된 앱에 다시 실행해서, 다시 실행해도 설정이 유지돼요. `--tailwind=false`는 건너뛰기만 하고 아무것도 지우지 않아요. 앱 기록은 `add-tailwind`가 해요.
- `--storybook` — 프런트 앱(`--project`로 준 앱 모두)에 init의 `--applyEslint`를 넘겨 `add-storybook`을 실행해요. Nx의 Storybook 설정이 먼저 있어야 해요. `.storybook/`이 없으면 아무것도 쓰지 않고, Nx 설정 단계를 리포트의 손으로 할 일로 적어요(종료 코드 0, `--strict`면 실패). 빼면 `storybook.projects`에 기록된 프로젝트에 다시 실행하고, `--storybook=false`는 건너뛰어요. init은 `add-storybook`에 `--tailwind`를 넘기지 않아요(그 플래그는 라이브러리 Storybook용이에요). `--tailwind`도 주면 앱의 Storybook preview가 `tailwind.projects` 기록을 보고 앱의 Tailwind 스타일 파일을 import해요.
- `--steiger` — 프런트 앱(`--project`로 준 앱 모두)의 `add-fsd-lite`에 `--steiger`를 넘겨요. steiger 설정, `fsd-check` 타깃, devDependencies가 들어가요. 빼거나 `--steiger=false`면 추가하지 않고, 이미 있는 설정도 지우지 않아요. 백엔드만 있는 워크스페이스에서는 FSD 섹션이 붙일 앱이 없다고 알려요.
- `--project=web,admin` — FSD 섹션을 적용할 프런트 앱. 프런트가 둘 이상이면 필요해요. 앱마다 그 앱에서 찾은 프레임워크로 규칙을 적용하고(`--frontend`는 알아보지 못한 앱에만 쓰여요), `toolkit.config.json`의 `frontends`에 기록해요. 하나만 지정하면 `add-backend`가 연결할 프런트로도 쓰여요. 둘 이상이면 `--frontend`도 함께 주고 `--backend`는 빼세요. add-backend가 프런트를 고르지 못해 거부하면 init 실행이 중단돼요. 그 뒤에 `add-backend --frontendProject=<이름>`을 실행하세요.
- `--strict` — init이 요청받은 것을 다 하지 못했을 때도 실패해요. 변경을 지키려고 건너뛴 파일이나 손으로 할 일이 남은 경우예요(둘 다 리포트 끝에 목록으로 나와요). 손으로 정한 FSD 심각도처럼 직접 고른 설정은 "Left as you set them" 아래에 나오고, 실패로 세지 않아요. CI용이에요. 거부나 섹션 중단은 이 옵션 없이도 0이 아닌 코드로 끝나고, 다른 섹션이 쓴 파일은 그대로 남아요. [`init`의 종료 코드](behavioral-contracts.md#init의-종료-코드)를 보세요.
- `--frontend`가 없으면, 워크스페이스의 프런트 앱이 하나이고 알아볼 수 있는 프레임워크일 때 그 프레임워크를 써요.
- 워크스페이스를 처음 설정하는 실행(`toolkit.config.json`이 아직 없음)에서는 FSD 섹션이 `nx.json`의 lint 입력에 `{workspaceRoot}/toolkit.config.json`을 넣어요(`targetDefaults.lint.inputs = ["...", "{workspaceRoot}/toolkit.config.json"]`, `"..."`는 Nx 23 이상이 필요해요). 그러면 `fsd` 정책을 바꾼 뒤 Nx가 lint를 다시 실행해요. 모든 lint 타깃을 `@nx/eslint/plugin`이 추론하고, `targetDefaults`에서 lint 입력을 먼저 정하는 것이 없을 때만 써요. 이미 있는 lint 입력, 항목 목록, `nx:run-commands` 키, lint에 맞는 glob 키가 그런 경우예요. 그 밖에는 넣을 조각을 이유와 함께 출력해요. 다시 실행할 때는 조각만 출력해요. 전에 설정한 워크스페이스에서는 `nx migrate @clearlydev/nx-archweave@latest`가 같은 조건으로 넣어 줘요.

`init`은 대체값이 있는 옵션 5개를 이렇게 정해요.

| `init` 옵션 | 생략했을 때 |
| --- | --- |
| `--frontend` | init이 기록하기 전까지 필수(아래 참고) |
| `--backend` | 기록된 값, 없으면 none |
| `--packageManager` | lockfile, 기록된 값, pnpm 순 |
| `--locale` | 기록된 값, 없으면 `en` |
| `--reviewProvider` | 기록된 값, 없으면 첫 번째 AI 호스트의 것(아래 참고) |

- `--frontend`: `none`은 백엔드 단독이라는 뜻이고, 이때 FSD는 생략돼요.
- `--preset`과 `--frontend`는 init이 기록하기 전까지 필수예요. 그 뒤로는 생략하면 init이 기록한 값을 써요.
- `--locale` 값은 `toolkit.config.json`에 기록돼요.
- `--reviewProvider`: `--aiHosts`로 첫 번째 호스트가 바뀌면 기록된 값 대신 첫 번째 AI 호스트의 프로바이더를 써요.

#### `doctor`

읽기 전용으로 진단해요. 파일은 절대 쓰지 않아요.

- `--liveIntegrations`, `--json`

`doctor`는 아래 7개 항목을 진단해요. 여기에는 nx 버전 범위, 경계 태그 실존 여부, FSD 유사 구조, 드리프트 상태도 포함돼요.

- Nx 워크스페이스 감지
- 패키지 매니저
- 워크스페이스 루트
- Nx 버전
- 프레임워크 감지
- 리뷰 설정 정합성
- 통합 상태

워크스페이스의 프로젝트 목록을 Nx 설정에서 읽기 때문에, 프런트가 워크스페이스 루트나 `web/`에 있어도 `apps/web`과 똑같이 검사해요. `toolkit.config.json`에 `preset`이 기록돼 있어야 init이 설정한 워크스페이스로 봐요. 다른 키만 있는 파일(`add-review`, `add-agent-rules`가 쓰거나 직접 적은 것)은 아니에요. FSD 비슷한 구조 점검은 백엔드와 e2e 프로젝트를 빼고 모든 프로젝트를 훑어요. 백엔드는 init과 같은 기준, 즉 이름이 `api`이거나 백엔드 태그(기본 `scope:backend`)가 있는지로 가려요. 그래서 이름이 다르고 태그도 없는 백엔드는 계속 훑어요. 다음도 알려 줘요.

- 찾은 프런트 앱(여럿이면 후보와 `--project` 사용법), 프레임워크, FSD 레이어 위치
- FSD 규칙이 보게 될 슬라이스 그룹, 슬라이스 제너레이터가 찾을 테스트 러너
- 세그먼트 index를 넘어 `shared` 안쪽으로 들어가는 import와, 그 코드에 맞는 `sharedPublicApi` 값
- `cwd` 없이 연결된 FSD 규칙(에디터나 루트에서 실행한 `eslint`는 아무것도 검사하지 않음)
- FSD 규칙을 연결한 프로젝트의 lint 입력에 `toolkit.config.json`이 있는지(`fsd-lint-cache`). 없으면 `fsd` 정책을 바꾼 뒤에도 Nx가 캐시된 lint 결과를 다시 보여 줄 수 있어요. 이 검사는 전체 상태를 바꾸지 않아요. 상황에 맞는 조각을 보여 줘요: 모든 lint 타깃을 `@nx/eslint/plugin`이 추론하면 `"..."`가 든 `targetDefaults` 조각을, lint 타깃을 직접 적은 프로젝트가 있으면 그 프로젝트의 lint 타깃 조각을 줘요(직접 적은 타깃에서는 `"..."`가 유지할 게 없어요)
- 입력 없이 직접 적은 lint 타깃(`project.json`, `package.json`의 `nx.targets`, `package.json`의 lint 스크립트)이 있는데 `targetDefaults`가 `"..."`가 든 lint 입력을 주는 경우(`lint-inputs-spread`, warning). 그 프로젝트의 파일이 lint 입력에서 빠져서, 소스를 고쳐도 캐시된 결과가 나올 수 있어요. Nx가 `"..."`를 합치는 방식이 그래요(Nx 23.3.1·24.0.1에서 확인)
- frontend·backend·shared 태그가 하나도 없어서 경계 규칙이 적용되지 않는 프로젝트
- 규칙 파일마다 `add-agent-rules`가 지금 쓸 블록이 들어 있는지(`agent-rules-block`). add-agent-rules의 비교를 쓰지 않고 돌려서, 블록이 오래된 파일(그 뒤에 설정이나 플러그인이 바뀜), 손으로 고친 파일, 마커가 깨진 파일, 블록이 없는 파일, `aiHosts`의 호스트가 읽는데 없는 파일, `aiHosts`의 어느 호스트도 읽지 않는데 블록이 있는 파일을 알려 줘요
- `add-openapi`가 기록한 앱마다 연결한 조각들(`openapi-wiring`): 앱의 orval 항목, api의 `openapi` 타깃과 webpack 엔트리(`--input=nest`일 때), shared-types의 `./generated` export, 앱의 `build`(와 `typecheck`)가 `^generate-api`를 기다리는지. API보다 오래된 생성 파일은 여기서 보지 않아요. add-openapi가 알려 주는 CI 검사가 잡아요
- 설치된 nx가 플러그인 자체의 `@nx/devkit`이 지원하는 메이저를 벗어난 경우(error). 그 밖에서는 제너레이터가 아예 로드되지 않을 수 있어요. `@nx/devkit`은 자기 메이저와 그 앞뒤 메이저 하나씩을 지원해요([Nx 플러그인 배포 가이드](https://nx.dev/docs/kb/publish-plugin)). 그래서 플러그인의 devkit 24는 nx 23~25를 뜻해요(0.6.0부터예요. Nx 22에서는 0.5.x를 써 주세요)
- nx-archweave가 만들지 않은 리뷰 워크플로, 두 공급자의 리뷰 워크플로가 함께 있는 경우, `packageManager`가 있는데 pnpm 버전을 고정한 경우
- 0.2.2 이전에 생성된 리뷰 워크플로(error). AI 리뷰가 요약을 게시하지 않아도 `review` check가 통과해요(fail-open). `add-review --onConflict=overwrite`를 다시 실행하세요
- `add-tailwind`가 기록한 앱(`tailwind.projects`)마다: Vite plugin이나 PostCSS 설정, 앱이 불러오는 스타일 파일의 `@import "tailwindcss"`(React + Vite는 모듈이 import하거나 `index.html`이 링크하는 스타일 파일이면 어느 것이든 인정해서, 손으로 붙인 Tailwind도 통과해요), 그 파일 안에 앱 밖에 있는 워크스페이스 라이브러리를 쓰면 그 라이브러리를 가리키는 `@source` 줄(`tailwind-setup`). 기록된 앱이 없어졌으면 warning을 내고 다른 앱은 계속 검사해요. 앱이 쓰는 라이브러리는 `package.json`의 의존 목록으로만 찾기 때문에, tsconfig `paths`로만 연결된 라이브러리는 `@source` 밖에 있어도 검사하지 못해요
- `add-storybook`이 기록한 앱이나 라이브러리(`storybook.projects`)마다: Nx의 `.storybook/main`, 소스 루트 전체에 닿는 stories 범위, 프로젝트 ESLint 설정의 `eslint-plugin-storybook`과 `storybook-static` ignore, 그리고 `add-tailwind`도 기록한 앱이면 preview가 앱의 Tailwind 스타일 파일을 import하는지. 라이브러리는 `@storybook/react-vite`여야 하고, `storybook.tailwind`에 있으면 Storybook이 Vite 플러그인을 가져오는 곳(`viteFinal`, `viteConfigPath`가 가리키는 Vite 설정, 둘 다 없으면 라이브러리의 `vite.config` 하나)의 Tailwind Vite 플러그인, `../src`를 읽는 `.storybook/tailwind.css`, 그 파일을 import하는 preview도 봐요(`storybook-setup`). 기록된 프로젝트가 없어졌으면 warning을 내고 나머지는 계속 검사해요

### 배선

| 제너레이터 | 역할 |
| --- | --- |
| `add-fsd-lite` | 프론트엔드 앱에 FSD 경계 규칙 연결 |
| `add-agent-rules` | AI 호스트별 파일에 nx-archweave 규칙 기록 |
| `add-github-templates` | Issue Forms, PR 템플릿, CODEOWNERS 생성 |
| `add-review` | 자동 PR 리뷰 워크플로 설치 |
| `add-backend` | 워크스페이스에 백엔드 앱 배선 |
| `add-tailwind` | React(Vite)나 Next.js 앱에 Tailwind CSS v4 추가 |
| `add-storybook` | 앱이나 라이브러리의 Nx Storybook 설정을 FSD에 맞게 마무리 |
| `add-openapi` | OpenAPI 문서에서 타입과 React Query 클라이언트 생성 |

#### `add-fsd-lite`

프론트엔드 앱의 ESLint 설정에 `archweave/fsd-boundaries` 규칙을 연결하고 레이어 안내를 출력해요. 폴더는 만들지 않아요.

- `--frontend` — 생략하면 `toolkit.config.json`의 값(init이 기록)
- `--project` — 생략하면 유일한 프론트엔드 앱
- `--enforcement`, `--applyEslint`, `--steiger`, `--locale`, `--dryRun`

`--applyEslint`를 주면 `add-fsd-lite`가 ESLint 설정을 직접 써요. 주지 않으면 붙여넣기용 스니펫을 출력해요. `--steiger`는 FSD 공식 린터를 선택형 `fsd-check` 타깃으로 추가해요.

#### `add-agent-rules`

각 AI 호스트가 읽는 파일에 nx-archweave 규칙을 표시된 블록 하나로 기록해요. Claude Code는 `CLAUDE.md`, 나머지 호스트는 `AGENTS.md`예요.

- `--hosts` — 체크박스 질문. 기본값은 `toolkit.config.json`의 `aiHosts`, 없으면 Claude Code
- `--teamRules`, `--locale`, `--dryRun`
- `--overwriteBlock` — 직접 고친 블록을 생성 내용으로 바꿔요

`add-agent-rules`는 파일을 새로 만들거나, 블록을 덧붙이거나, 블록만 갱신해요. 블록 주변 내용은 건드리지 않아요. 직접 고친 블록은 그대로 두고, 리포트에 차이를 보여 줘요. 직접 준 `--hosts`나 `--teamRules`는 모든 파일에 이번 실행의 블록이 들어갔을 때만 `toolkit.config.json`(`aiHosts`, `agentRules.teamRules`)에 기록해요. 고친 블록을 지켰거나 표시를 놓지 못하면 기록은 그대로예요.

#### `add-github-templates`

GitHub Issue Forms, PR 템플릿, CODEOWNERS를 생성해요.

- `--issue`, `--pr`, `--codeowners`, `--locale`, `--dryRun`

#### `add-review`

자동 PR 리뷰 워크플로와 `toolkit.config.json`의 `review` 필드를 설치해요. 워크플로를 쓰는 실행에서 `.github/dependabot.yml`이 없으면, 워크플로의 고정된 액션을 갱신하도록 이 파일도 만들어요. 워크플로를 그대로 두는 실행(변경 제안, `--onConflict=skip`, 바뀐 게 없는 워크플로)에서는 만들지 않고 추가할 파일을 보여 줘요. 이미 있으면 건드리지 않고, 추가할 항목을 리포트에 보여 줘요. `--dependabot=false`(`init`에도 있어요)를 주면 이 파일을 만들지 않고 `review.dependabot: false`를 기록해서, 다음 실행에서도 꺼진 채로 둬요. 이미 있는 파일은 이때도 건드리지 않아요. `--dependabot=true`를 주면 기록을 지우고, 워크플로가 이미 최신이어도 파일을 만들어요.

- `--provider`, `--mode`, `--maxRounds` — 생략하면 각각 이미 기록된 값, 없으면 `claude` / `standard` / `3`
- `--onConflict`, `--locale`, `--dryRun`

#### `add-backend`

백엔드 앱을 배선해요. `shared-types` lib, `scope:` 태그, 경계 제약을 추가해요.

- `--backend`(필수), `--apiName`, `--frontendProject`, `--applyEslint`, `--dryRun`

앱 생성 자체는 공식 경로를 따라요. `api` 프로젝트가 없으면 `add-backend`는 거부하고, 복사해 붙여 넣을 수 있는 `@nx` 명령을 보여줘요. 프론트엔드 없이 `api`만 있으면(백엔드 단독 워크스페이스) `api`만 배선해요. Nest나 Express 앱(`src/main.ts`가 `@nestjs/core`나 `express`를 import)은 프런트 후보로 보지 않아요. `api` 폴더에는 없고 다른 폴더에 있으면 거부하고, 그 앱을 알려 주며 `--apiName=<폴더 이름>`을 안내해요.

add-backend는 api 폴더를 `toolkit.config.json`에 기록해요(`"api": { "root": "apps/api" }`). `--apiName` 없이 다시 실행하면 기록된 앱을 써요. add-backend를 실행하는 `init`도 같아요. `--apiName`을 주면 그 앱을 배선하고 기록도 그 앱으로 바꿔요. 기록된 루트에 앱이 없거나 그 루트가 워크스페이스 안의 폴더가 아니면(절대 경로나 `..`가 든 경로) 거절해요. 기록을 고치거나 `--apiName`을 주세요. 기록이 없는 워크스페이스에서는 전처럼 `api` 폴더에서 찾고, 배선한 앱을 기록해요.

연결한 앱의 의존성에 shared-types 패키지도 넣어요(`workspace:*`, npm과 yarn 1은 `*`). 그래야 pnpm과 bun이 링크해요. 출력된 설치 명령을 실행하세요. `tsconfig.base.json` paths로 lib을 잇는 통합 레이아웃에서는 넣지 않아요. `package.json`이 없는 앱은 리포트에 이름과 넣을 줄을 보여줘요.

shared-types의 진입 파일 `src/index.ts`는 패키지 자기 이름의 서브패스로 다시 내보내요(`export * from '@<scope>/shared-types/lib/api-types'`). `exports`에는 `.`와 `./lib/*`가 있어요. `./generated`는 `add-openapi`가 생성 타입을 설정할 때 더해요. 0.8에서 만든 라이브러리에 이미 있으면 그대로 둬요. 그래서 Next.js 앱도 타입뿐 아니라 값을 import할 수 있어요. `src/lib/` 아래에 파일을 더하면 `src/index.ts`에 그 파일 줄을 하나 더하세요. 진입 파일 맨 위에는 `eslint-disable` 주석이 있어요. Nx의 모듈 경계 규칙은 패키지가 자기 이름으로 자기 파일을 import하면 오류로 보고 상대 import를 권하는데, 그게 바로 Turbopack이 찾지 못하는 경로예요. 그러니 주석을 지우지 말고 상대 import로 바꾸지 마세요. ESLint 설정이 `@nx/eslint-plugin`을 불러오지 않는 워크스페이스에서는 이 주석이 쓰이지 않는다는 경고가 나요. `--max-warnings=0`으로 lint를 돌리면 그 경고로 실패해요. `tsconfig.base.json` paths로 lib을 잇는 곳에서는 진입 파일이 상대 경로로 다시 내보내는 모양을 그대로 써요. 그 별칭에는 패키지 서브패스가 없기 때문이에요. 그래서 그곳에서는 Next.js 앱에서 값을 import하는 것을 지원하지 않아요. 0.7로 만든 워크스페이스에서 돌리면, 진입 파일과 package.json의 `exports`가 0.7 템플릿 그대로일 때만 add-backend가 다시 써요. `--dryRun`이면 아무것도 쓰지 않아요. 고친 진입 파일은 그대로 두고, 리포트에 고쳐야 할 진입 파일 전체와 더할 `exports` 항목을 보여 줘요. `init`도 add-backend를 부르니, 0.7 워크스페이스에서 `init`을 다시 돌려도 같은 규칙으로 똑같이 바뀌어요.

shared-types에 무엇을 두는지:

- API 요청·응답 타입은 api의 계약에서 나와요. [`add-openapi`](#add-openapi)를 쓰면 api의 OpenAPI 문서로 `src/generated.ts`에 만들어지고, 프런트엔드는 `<pkg>/generated`에서 import해요. `src/lib/`에 손으로 옮겨 적지 마세요. api는 자기 DTO를 써요.
- `src/lib/`에는 API가 아닌 공유 타입을 둬요. 양쪽이 함께 쓰는 enum, 상수, 도메인 값이에요.
- add-openapi가 없으면 `src/lib/`에 API 모양을 손으로 쓰는 게(`src/lib/api-types.ts`의 `ApiHealthResponse` 예시처럼) 양쪽이 같은 모양을 쓰는 방법이에요.
- lint 규칙이 이 구분을 강제하지는 않아요. 금지 규칙은 프런트엔드와 백엔드를 떼어 놓을 뿐이고, 어떤 프로젝트가 `src/lib/`나 `<pkg>/generated`를 import하는지는 add-openapi가 api에 넣는 규칙(아래) 말고는 막지 않아요.

#### `add-tailwind`

React(Vite)나 Next.js 앱 하나에 Tailwind CSS v4를 붙여요.

- `--project` — 생략하면 유일한 프론트엔드 앱(`frontends`에 기록된 앱, 없으면 감지한 앱)
- `--dryRun`

쓰는 것:

| | React (Vite) | Next.js |
| --- | --- | --- |
| 빌드 | Vite 설정 `plugins`의 `react()` 뒤에 `tailwindcss()`와 그 import | `@tailwindcss/postcss`를 쓰는 `postcss.config.mjs` |
| 스타일 파일 | `src/app/styles/index.css`(FSD `app` 레이어), `src/app/app.tsx` 맨 위에서 import | root layout이 import하는 로컬 스타일 파일 하나(Nx의 `global.css`) |
| devDependencies | `tailwindcss`, `@tailwindcss/vite` | `tailwindcss`, `@tailwindcss/postcss`, `postcss` |

- 스타일 파일에는 `@import "tailwindcss";`와 라이브러리 폴더(`nx.json`의 `workspaceLayout.libsDir`, 없으면 `libs`)를 가리키는 `@source` 한 줄이 들어가요. 그래서 워크스페이스 라이브러리의 클래스도 만들어져요. 그 폴더 밖의 라이브러리는 `@source` 줄이 따로 필요하고, `doctor`가 그 줄을 알려 줘요.
- React(Vite): 앱이 이미 어떤 스타일 파일(모듈이 import하거나 `index.html`이 링크하는 파일)에서 Tailwind를 불러오고 있으면, 그 파일에 `@source` 줄만 넣어요. 스타일 파일을 새로 만들지 않고, 그 파일이 어디에 있든 옮기지 않으며, 앱 모듈도 건드리지 않아요.
- 파일마다 필요한 줄만 넣어요. 루트나 앱 자체의 `package.json`에 이미 있는 의존성은 다시 넣지 않아요. 두 번째 실행은 아무것도 바꾸지 않아요.
- 모르는 모양(`plugins` 배열이 없음, Vite 설정이 둘 이상, Tailwind가 없는 기존 PostCSS 설정, 스타일 파일 두 개를 import하는 root layout, `src/app/app.tsx` 없음)은 고치지 않고, 넣을 줄을 리포트에 보여 줘요.
- 앱이 Tailwind v3이거나(`tailwindcss` 범위가 4 미만, 또는 `tailwind.config.*` 파일. 먼저 `npx @tailwindcss/upgrade`로 올려 주세요) 전역 스타일이 Sass이면([Tailwind v4는 Sass와 함께 쓰도록 만들어지지 않았어요](https://tailwindcss.com/docs/compatibility#sass-less-and-stylus)) 거절하고, 아무것도 쓰거나 기록하지 않아요.
- 줄 일부를 직접 넣어야 하는 경우에도 앱을 `toolkit.config.json`(`tailwind.projects`)에 기록해요. `add-agent-rules`는 모든 파일에 블록이 들어갔을 때만 기록하지만, 여기서는 기록이 있어야 `doctor`가 아직 빠진 줄을 알려 줄 수 있기 때문이에요.

#### `add-storybook`

React(Vite)나 Next.js 앱 하나, 또는 React(Vite) 라이브러리 하나에서 Nx가 해 둔 Storybook 설정을 FSD에 맞게 마무리해요. Nx의 설정이 먼저이고, add-storybook이 그 일을 다시 구현하지는 않아요.

- `--project` — 생략하면 유일한 프론트엔드 앱(`frontends`에 기록된 앱, 없으면 감지한 앱). 라이브러리는 여기에 이름을 줄 때만 받아요
- `--example` — 예시 Button, 그 스토리, `shared/ui` public API도 추가(앱 전용, 기본값: 꺼짐)
- `--tailwind` — 라이브러리의 Storybook에서 Tailwind를 불러와요(기본값: 꺼짐. 앱은 `tailwind.projects`를 따라서, 앱에 주면 아무것도 쓰지 않고 리포트에 그렇게 적어요)
- `--applyEslint` — ESLint 줄을 직접 써요(없으면 붙여 넣을 줄을 보여 줘요)
- `--dryRun`

`.storybook/main`이 없으면 아무것도 쓰지 않고, 앱의 프로젝트 전체 이름으로 Nx 단계를 순서대로 보여 줘요: `nx add @nx/storybook`, `nx g @nx/storybook:configuration <프로젝트> --uiFramework=<@storybook/react-vite | @storybook/nextjs>`, 그리고 add-storybook 다시. pnpm 11 × Next.js에서는 설정 단계가 `ERR_PNPM_IGNORED_BUILDS: core-js-pure`로 멈출 수 있어요(이 패키지의 postinstall은 배너만 출력해요). 그때 할 `pnpm approve-builds '!core-js-pure'`와 `pnpm install`도 리포트에 있어요.

Nx 설정 뒤에 하는 일:

- 스토리 범위: Nx의 React(Vite) glob은 `src/app/**`만 봐요. add-storybook이 `src/**`로 넓혀서 `shared/ui`와 다른 레이어의 스토리도 찾게 해요. Next.js의 glob은 이미 덮고 있어요.
- ESLint(`--applyEslint`): FSD 항목 뒤에 `eslint-plugin-storybook`, `{ ignores: ['storybook-static'] }`, recommended 설정을 넣어요. build-storybook이 앱 안에 `storybook-static/`을 쓰고 ESLint는 `.gitignore`를 읽지 않아서, ignore가 없으면 번들 때문에 lint가 실패해요. `eslint-plugin-storybook`은 `storybook`과 같은 범위로 추가해요.
- Tailwind: `tailwind.projects`에 있는 앱이면, 앱이 Tailwind를 불러오는 스타일 파일을 preview의 첫 import로 넣어요. 다른 스타일 파일보다 앞에 둬서 Preflight가 그 스타일을 덮지 않게 하고, preview에 코드가 있어도 넣어요. Tailwind를 나중에 붙이면 `add-tailwind`가 같은 줄을 넣어서, 순서와 상관없이 같아요.
- `--example`: `shared/ui/button/button.tsx`, CSF3 스토리(제목 `shared/ui/Button`), `shared/ui/index.ts`. 하나라도 이미 있으면 하나도 쓰지 않고 그 파일들을 리포트에 적어요.
- 앱을 `toolkit.config.json`(`storybook.projects`)에 기록하고, doctor의 `storybook-setup`이 점검해요.

파일마다 필요한 줄만 넣고, 모르는 모양은 고치지 않고 넣을 줄을 보여 주며, 두 번째 실행은 아무것도 바꾸지 않아요. Nx의 interaction tests는 Nx 기본값(켜짐)을 따르고, 그때 생기는 `test-storybook` 타깃은 `test`에 들어가지 않아요.

라이브러리(`--project=<lib>`)는 백엔드가 아니고 `.storybook/main`의 framework가 `@storybook/react-vite`이거나 framework 이름이 아예 없을 때 받아요. `toolkit.config.json`의 `frontends`와는 상관없어요. `.storybook/main`이 없으면 `--uiFramework=@storybook/react-vite`로 Nx 설정을 하는 명령과 `--project`를 붙인 재실행 명령을 보여 줘요. 라이브러리에도 위의 스토리 범위와 ESLint 단계를 하고, 그 밖에:

- 스토리 범위: Nx의 라이브러리 glob은 `src/lib/**`만 봐요. add-storybook이 `src/**`로 넓혀요.
- `--tailwind`: 라이브러리의 Storybook이 Vite 플러그인을 가져오는 곳에서 `react()` 뒤에 `tailwindcss()`(와 그 import) — `.storybook/main`의 `viteFinal` plugins(번들러 없는 라이브러리의 Nx 설정), 또는 `.storybook/main`이 `viteConfigPath`로 가리키는 라이브러리 자체 Vite 설정(Vite로 빌드하는 라이브러리의 Nx 설정. Tailwind를 import하는 건 `.storybook/tailwind.css`뿐이라 라이브러리 빌드는 달라지지 않아요), 둘 다 없으면 Storybook이 기본으로 불러오는 라이브러리의 `vite.config` 하나. `vite.config`가 없거나 여러 개면 넣을 줄을 리포트에 적어요 — `@import "tailwindcss";`와 `@source "../src";`가 든 `.storybook/tailwind.css`, preview 맨 앞의 `./tailwind.css` import, 루트 devDependencies의 `tailwindcss`와 `@tailwindcss/vite`, 그리고 `storybook.tailwind` 기록. `--tailwind` 없이 다시 실행해도 이 줄들은 그대로 두고, 빠진 줄이 있으면 다시 넣어요. 라이브러리 Storybook에서 Tailwind를 빼려면 손으로 지워요: `viteFinal`이나 Vite 설정의 `tailwindcss()`와 그 import, `.storybook/tailwind.css`, preview의 `import './tailwind.css';`, `storybook.tailwind`의 그 라이브러리.
- `@vitejs/plugin-react`: Next.js 워크스페이스에서 Nx의 라이브러리 설정은 `.storybook/main`에서 이 패키지를 import하지만 추가하지는 않아요. 어느 package.json에도 없으면 add-storybook이 `^5.2.0`을 넣어요(6.x는 Vite 8이 필요하고, 거기서 Nx는 Vite 6을 설치해요).
- 다른 Storybook framework의 라이브러리는 거절해요. `@storybook/nextjs`는 이미 있는 `.storybook/` 위에 Nx 설정을 다시 돌리면 아무것도 바뀌지 않아서 리포트에 바꾸는 순서를 적어요: `.storybook/`에서 직접 고친 내용 옮겨 두기, `<lib>/.storybook/`와 `<lib>/tsconfig.storybook.json` 지우기, `nx g @nx/storybook:configuration <lib> --uiFramework=@storybook/react-vite`, Nx가 `<lib>/tsconfig.json`의 references에 한 번 더 넣는 `./tsconfig.storybook.json` 지우기(지우기 전에는 typecheck가 실패해요), 스토리 타입을 `@storybook/react-vite`에서 가져오기, add-storybook 다시 실행.

#### `add-openapi`

OpenAPI 문서에서 [orval](https://orval.dev)로 TypeScript 타입을 shared-types lib에, React Query 클라이언트를 React (Vite)나 Next.js 앱 하나에 만들어요. 둘 다 Nx에 연결해서, 빌드가 문서를 따라가요.

- `--project` — 생략하면 프런트엔드 앱 하나(`frontends`에 기록된 앱, 없으면 감지한 앱)
- `--input=nest|url|file` — 문서를 어디서 가져올지(기본 `nest`)
- `--file=<경로>` — `--input=file`일 때 복사할 OpenAPI JSON 문서
- `--dryRun`

`create-nx-archweave`에서 백엔드를 고른 뒤(또는 `add-backend` 뒤) 실행해요. 워크스페이스 패키지 레이아웃의 shared-types lib가 필요해요. 그다음 리포트가 출력하는 설치 명령을 실행하고 `nx run <shared-types>:generate-api`를 돌려요. Nest 12.6.3, Next.js 16.4.6, orval 8.51.0에서 확인했어요.

문서를 가져오는 곳:

- `nest` — add-backend가 기록한 Nest 앱(`toolkit.config.json`의 `api.root`, 기록이 없으면 `api` 폴더의 앱)이 서버를 띄우지 않고 문서를 써요. `src/openapi.ts`는 webpack이 Swagger CLI 플러그인과 함께 `main.ts` 옆에 빌드하고, 모듈만 훑어요. 그래서 연결을 열거나 비밀값을 읽는 provider는 만들어지지 않아요. `openapi.ts`는 `main.ts`와 같은 곳에서 `AppModule`을 import해요. `main.ts`가 다른 방식으로 import하면(이름을 바꾸거나 `import { AppModule } from '…'` 모양이 아니면) openapi.ts와 webpack 줄을 쓰지 않고, 둘 다 리포트로 줘요. `openapi` 타깃이 `libs/shared-types/openapi/api.json`을 쓰고, `generate-api`는 그 뒤에 돌아요. `main.ts`의 전역 prefix를 add-openapi가 읽지 못하면 prefix 없이 openapi.ts를 쓰고, 리포트 맨 앞에 경고를 내요. 그 설정을 `src/openapi.ts`에도 넣으세요. 넣지 않으면 문서 경로에 prefix가 빠져서 생성 클라이언트가 잘못된 경로를 부르고, dev 프록시의 `/api`와도 맞지 않아요.
- `url` — 어떤 백엔드든 돼요. `fetch-openapi` 타깃이 `OPENAPI_URL`에서 문서를 받아(필요하면 `OPENAPI_AUTHORIZATION`을 Authorization 헤더로) 스냅샷을 써요. Nx는 이 타깃을 캐시하지 않고, URL은 어디에도 기록되지 않아요. 셸이나 CI 비밀값에 변수를 넣고 `nx run <shared-types>:fetch-openapi`, `nx run <shared-types>:generate-api` 순서로 돌린 뒤 스냅샷을 커밋하세요. 리다이렉트는 따라가지 않아요. 출력하는 메시지:
  - `fetch-openapi: set OPENAPI_URL (and OPENAPI_AUTHORIZATION if the document needs it).`
  - `fetch-openapi: could not reach OPENAPI_URL (<code>).` — 오류 코드만(`ECONNREFUSED`, `ENOTFOUND` 등) 출력하고 주소는 출력하지 않아요. 코드가 없으면 `fetch-openapi: could not reach OPENAPI_URL (no error code; check the host and port in OPENAPI_URL).`
  - `fetch-openapi: OPENAPI_URL answered <status>.`
  - `fetch-openapi: OPENAPI_URL did not answer with an OpenAPI 3.0 or 3.1 JSON document.`
  - `fetch-openapi: wrote <snapshot> (<n> paths).`
- `file` — 가진 문서를 써요. add-openapi가 한 번 스냅샷으로 복사하고, 원본 경로는 어디에도 기록하지 않아요. 갱신하려면 새 문서를 `libs/shared-types/openapi/api.json`에 덮어쓰고 `generate-api`를 다시 돌리세요.

모든 입력은 OpenAPI 3.0·3.1 JSON만 받아요. YAML은 거절해요(YAML 파서를 의존성으로 더하지 않으려고요). JSON으로 바꿔서 쓰세요. Swagger 2.0도 거절해요. `servers`는 모든 수준에서 지워서, 클라이언트는 앱이 주는 출처로 불러요.

쓰는 것:

| | |
| --- | --- |
| api(`nest`) | `src/openapi.ts`, `tsconfig.webpack.json`, `webpack.config.js`의 세 줄(`openapi` 진입, 그 tsconfig, Swagger 플러그인), `openapi` 타깃, ESLint 설정의 `<pkg>/generated` `no-restricted-imports` 규칙 |
| shared-types | `generate-api`(`url`이면 `fetch-openapi`도), `src/generated.ts`(orval이 씀). 진입 파일은 패키지 서브패스로 다시 내보내고(0.7 진입 파일은 바꾸고, 손으로 고친 것은 리포트) `exports`에 `./generated`를 더해요(`exports`가 서브패스 맵이 아니면 리포트) |
| 워크스페이스 루트 | 앱마다 항목 하나인 `orval.config.mjs`(기존 설정이 객체 리터럴이면 덧붙임). package.json에 `orval`, `@tanstack/react-query`, `nest`면 `@nestjs/swagger` |
| React (Vite) | `src/shared/api/fetcher.ts`(`apiFetch`, `ApiError`, `ErrorType`. `VITE_API_URL`, 없으면 페이지 자신의 출처), `src/shared/api/index.ts`, `src/app/query-provider.tsx`, `nest`면 Vite 설정 `server` 블록의 `/api` dev 프록시 |
| Next.js | `src/shared/api/fetcher.ts`(서버는 `API_URL`, 브라우저는 페이지 자신의 출처), `src/shared/api/index.ts`, `src/shared/proxy/`, `app/api/[[...path]]/route.ts`, `app/query-provider.tsx` |

- 앱의 `build`와 `typecheck`는 `generate-api`를 기다려요(`dependsOn: ["...", "^generate-api"]`, Nx가 추론한 값은 그대로). Next.js 앱에는 `typecheck` 타깃을 만들지 않아요. 타입 검사는 `next build`가 해요.
- Provider는 리포트대로 직접 감싸요. `main.tsx`에 `<QueryProvider><App /></QueryProvider>`, 또는 루트 layout에 `<QueryProvider>{children}</QueryProvider>`.
- 생성 타입은 `<pkg>/generated`에서 import하세요. shared-types 진입 파일은 생성 타입을 다시 내보내지 않아요. `shared/api`의 클라이언트는 이미 그렇게 해요.
- api에서는 api의 DTO를 직접 써요. `<pkg>/generated`는 api가 빌드된 뒤 api 자신의 문서로 만들어져서, api에서 쓰면 한 번 늦게 깨지거나 빌드가 막혀요. 입력이 `nest`이면 api의 ESLint 설정에 들어가는 `no-restricted-imports` 규칙이 api 안의 `<pkg>/generated`를 알려 줘요. 아직 없는 타입 때문에 막혔다면 그 사용을 잠깐 빼고 빌드한 뒤 다시 넣으세요.
- 이 규칙은 import 이름만 봐요. 파일을 상대 경로(`apps/api/src/app/`에서 `../../../../libs/shared-types/src/generated`)로 import하면 이 규칙은 지나가고, 대신 Nx의 `@nx/enforce-module-boundaries` 규칙이 오류로 알려 주고("Projects cannot be imported by a relative or absolute path") typecheck도 실패해요. 이 규칙은 Nx가 쓰는 루트 ESLint 설정에 있고, add-backend의 금지 규칙도 여기에 들어가요. ESLint 설정에 이 규칙이 없는 워크스페이스에서는 typecheck만 상대 경로를 잡고, api의 webpack 빌드는 통과해요. 패키지 안쪽 경로(`<pkg>/src/generated`)는 `exports`에 없어서 typecheck와 빌드가 실패해요.
- API를 바꾼 뒤 다음 빌드에서 api 빌드, `openapi`, 앱 빌드가 한 번 더 돌 수 있어요. 그 뒤로는 캐시에서 와요. `dev`가 도는 동안의 DTO 변경은 반영되지 않으니 `generate-api`를 직접 돌리세요.
- fetcher: 빈 본문은 `undefined`이고, Content-Type이 `application/json`이나 `+json`일 때만 JSON으로 읽어요(깨진 JSON이면 호출이 실패해요). 그 밖의 본문은 원문 문자열이에요. `FormData`, `Blob`, `URLSearchParams` 본문은 fetch가 정하는 Content-Type으로 보내고, 다른 본문은 호출이 정하지 않았으면 `application/json`을 붙여요.
- 이미 있는 `fetcher.ts`, `shared/api/index.ts`, provider는 그대로 두고, 무엇을 export해야 하는지 리포트에 적어요. `shared/proxy/proxy.ts`는 줄 끝을 빼고 이전 버전이 쓴 프록시와 같을 때만 다시 실행할 때 새 것으로 바꾸고, 리포트에 `updated (the previous template, unchanged)`라고 적어요. CRLF 체크아웃도 같은 것으로 보고, 새 파일은 LF로 써요. 고친 파일은 그대로 두고, 이번 버전이 쓰는 프록시와 다르다고 리포트에 적어요. add-openapi가 만든 파일이 줄 끝만 다르면 바뀌지 않은 것으로 봐요. 앱의 `shared/api/generated`에 이미 파일이 있으면, 이전 add-openapi 실행이 만든 폴더가 아닌 한 거절해요. orval은 클라이언트를 만들 때마다 그 폴더를 비우기 때문이에요. add-openapi가 모르는 모양(webpack, Vite, ESLint, orval 설정)은 건드리지 않고 넣을 줄을 리포트로 줘요. 두 번째 실행은 아무것도 바꾸지 않아요.
- 앱과 입력 종류는 `toolkit.config.json`(`openapi.input`, `openapi.projects`)에 기록해요. 두 번째 앱도 같은 입력을 써요.

dev와 운영의 주소:

- React (Vite) + `nest`: dev 프록시가 `/api`를 `http://localhost:3000`으로 보내요. Nx Nest 템플릿(포트 3000, 전역 prefix `/api`)을 가정해요. `main.ts`에서 바꿨다면 그 줄을 고치세요. `url`·`file`이면 프록시를 쓰지 않아요. `server` 블록에 `proxy: { '/api': '<API 주소>' }`를 직접 넣거나, 빌드·serve 때 `VITE_API_URL`을 API 주소로 주세요. 그러면 브라우저가 API를 직접 불러서 API에 앱 출처의 CORS가 필요해요.
- Next.js: 브라우저는 앱 자신의 출처로 `/api`를 부르고, Route Handler가 그 요청을 `API_URL`로 넘겨요. `API_URL`은 요청마다 읽어서, 주소가 바뀌면 다시 빌드하지 않고 재시작만 하면 돼요. CORS도 필요 없어요. `API_URL`의 경로는 무시하고 출처만 써요. 서버 쪽 fetcher도 같은 출처를 불러요. `API_URL`과 같은 출처의 절대 `Location`은 프록시가 넘기는 경로일 때만 앱의 같은 경로로 바꿔 써요(`/api`와 그 아래의 평범한 경로). 그래서 리다이렉트나 201에 API 주소가 드러나지 않아요. 그 밖의 `Location`은 API가 보낸 그대로 둬요. Next.js의 `basePath`는 지원하지 않아요. 라우트는 그 아래에서 답하지만, 브라우저의 생성 클라이언트와 바꿔 쓴 `Location`이 `basePath` 없이 `/api`를 써요. 끝 슬래시는 받은 그대로 넘겨요. API에 맞는 `next.config.js` 설정은 [아래](#nextjs와-끝-슬래시)에 있어요. `/api`와 그 아래의 평범한 경로만, 늘 `API_URL`의 출처로 넘겨요. 경로 조각은 한 번 디코딩한 뒤 첫 `;` 앞까지를 검사해요. Tomcat·Jetty 같은 서버는 `;`부터를 경로 매개변수로 읽기 때문이에요. 그래서 `/api/items;v=2`는 넘기고 `/api/..;/x`는 넘기지 않아요. 인코딩된 `/`나 `\`가 든 경로 조각은 거절해요. 빈 조각과 `.`·`..` 조각, 한 번 디코딩한 뒤에도 `%2e`·`%2f`·`%5c`·`%3b`가 남은 조각도 거절해요. ID에 `%2F`를 쓰는 API는 프록시로 부를 수 없어요. 들어온 `x-forwarded-*`와 `forwarded` 헤더, 그리고 `x-real-ip`·`true-client-ip`·`cf-connecting-ip`·`x-client-ip`·`x-original-url`·`x-rewrite-url`은 버리고, `x-forwarded-host`와 `x-forwarded-proto`는 요청 URL에서 다시 써요. `next start`에서 그 URL의 호스트는 Next.js가 서비스하는 주소지만, 스킴은 클라이언트가 보낸 `X-Forwarded-Proto`를 따라요. 그래서 API는 `x-forwarded-proto`를 클라이언트가 HTTPS를 썼다는 증거로 볼 수 없어요. API가 200~599 밖의 상태 코드로 답하면 502로 답해요. API의 reason phrase는 넘기지 않아요. 그 밖의 응답 헤더는 API가 보낸 그대로 넘겨요. API 주소가 든 `Content-Location`·`Link`·`Refresh`도, API의 `Domain`이 붙은 `Set-Cookie`도 그대로 가요. 그 쿠키는 브라우저가 앱 출처에서 버려요. 프록시는 `shared/api`와 따로 `shared/proxy`에 둬요. 클라이언트 코드에서 import하지 마세요. `app/api/[[...path]]`가 잡을 경로를 이미 잡는 라우트(`app/api/[...x]`, `app/api/route.ts`, `pages/api/[...x]`, `pages/api/index.ts`)는 덮어쓰지 않고, 거절하며 그 라우트를 알려 줘요. Nx의 `api/hello` 같은 `/api` 아래 다른 라우트는 계속 직접 답하고, 리포트에 그 목록이 나와요.
- `/api` 프록시는 Next.js Route Handler라서, 브라우저의 API 호출은 모두 Next.js 서버를 한 번 거쳐요. 같은 컴퓨터에서 작은 응답을 300번 연달아 보냈을 때 중앙값 약 0.55ms, p95 약 0.9ms가 늘었어요. 서버 부하는 재지 않았어요. 요청 본문은 통째로 읽지 않고 들어오는 대로 넘겨요.
- 프록시는 `x-forwarded-for`를 보내지 않아요. Route Handler에서는 진짜 클라이언트 주소와 클라이언트가 지어낸 값을 구별할 수 없어서예요. Next.js 앞에 믿을 수 있는 프록시가 있고 그 프록시가 클라이언트 주소를 넣어 준다면, `shared/proxy/proxy.ts`의 그 줄을 고쳐 넘기면 돼요.

##### Next.js와 끝 슬래시

이제 Next.js의 `trailingSlash: true`가 `/api` 프록시에서 동작해요. 슬래시 하나로 끝나는 경로를 받은 그대로 넘겨요(`/api/items/`는 API에 `/api/items/`로 가요). 전에는 이 설정에서 프록시를 거치는 모든 호출이 404였어요. Nest와 Express는 라우트를 끝 슬래시가 있든 없든 받아서, 기본 설정, `trailingSlash: true`, `skipTrailingSlashRedirect: true` 어디서든 호출이 그대로 닿아요.

**워크스페이스 밖의 API**(`--input=url`이나 `--input=file`)가 끝 슬래시를 붙이려고 리다이렉트한다면 `next.config.js`에 `skipTrailingSlashRedirect: true`를 넣으세요. Next.js 기본 설정에서는 Next.js가 라우트보다 먼저 슬래시를 다시 떼서, 브라우저가 반복하거나 API 주소로 가요. 설정을 넣고, 생성 클라이언트처럼 라우트를 슬래시까지 붙여 부르세요. add-openapi는 이 설정을 넣지 않아요. API의 라우트가 어떻게 끝나는지 알 수 없고, 이 설정은 페이지에도 영향을 줘요. `/about/`이 `/about`으로 리다이렉트하지 않고 같은 페이지를 200으로 보여 줘요. `trailingSlash: true`가 있어도 같아요. 그러면 페이지마다 주소가 둘이 되고, 상대 링크도 주소마다 다르게 풀려요. `href="team"`은 `/about/`에서 `/about/team`, `/about`에서 `/team`이에요. 검색 엔진에 한 주소만 보이려면 페이지에 canonical 링크를 두세요.

의존성: `orval@^8.51.0`, `@tanstack/react-query@^5.108.4`, `nest`면 `@nestjs/swagger@^12.1.3`을 더해요. 아래쪽 버전은 확인한 버전이에요. 이미 그보다 낮은 버전이 설치돼 있으면 올리는 명령과 함께 리포트하고, 버전은 바꾸지 않아요. pnpm에서는 결정되지 않은 빌드 스크립트를 `pnpm-workspace.yaml`에 허용하지 않음으로 기록해요. `esbuild`(orval의 것, 바이너리는 `@esbuild/<platform>`에서 와요)와, `nest`면 `@scarf/scarf`(`@nestjs/swagger` 설치를 알리는 스크립트)예요. bun에서는 scarf 스크립트가 돌아요. 끄려면 package.json에 `"scarfSettings": { "enabled": false }`를 넣거나 `SCARF_ANALYTICS=false`를 주세요.

CI에서 생성 파일이 커밋돼 있는지 확인하세요:

```sh
nx run <shared-types>:generate-api --skip-nx-cache
git diff --exit-code
```

다음 경우에는 거절하고 아무것도 쓰지 않아요: Expo나 그 밖의 앱, `sharedTypes: false`, tsconfig paths로 shared-types를 잇는 워크스페이스, Nest 앱이 없는 `--input=nest`(`--input=url`이나 `--input=file`을 쓰세요), Nest 앱이 없거나 워크스페이스 안의 폴더가 아닌 `api.root` 기록, `--file`이 없거나 읽지 못하는 문서를 준 `--input=file`, 위와 같은 기존 라우트, `toolkit.config.json`에 기록된 것과 다른 입력.

### 슬라이스

| 제너레이터 | 역할 |
| --- | --- |
| `page` | `src/pages` 아래 page 슬라이스 생성 |
| `widget` | `src/widgets` 아래 widget 슬라이스 생성 |
| `feature` | `src/features` 아래 feature 슬라이스 생성 |
| `entity` | `src/entities` 아래 entity 슬라이스 생성 |
| `shared` | `src/shared` 아래 shared 세그먼트 생성 |

다섯 제너레이터 모두 이름을 먼저 쓸 수 있고(`nx g @clearlydev/nx-archweave:feature checkout`), `--unitTestRunner=auto|jest|vitest|none`을 받아요(기본 `auto`: 앱이나 워크스페이스에 jest나 vitest가 있을 때만 `.spec.ts`를 만들어요). 슬라이스 제너레이터 4개는 `--group=<이름>`으로 슬라이스 그룹 안에 만들 수 있어요(`src/features/<그룹>/<이름>`). `src`는 앱의 소스 루트를 뜻해요. 자세한 내용은 [FSD Lite](fsd-lite.md#정책-트리를-얼마나-엄격하게-읽을지)를 보세요.

#### `page`

앱의 `src/pages` 아래에 page 슬라이스를 만들어요. Next.js에서는 `src/_pages`를 써요.

- `--name`(필수), `--publicApiName`, `--segments`, `--project`
- `--frontend`, `--locale`, `--dryRun`

#### `widget`

앱의 `src/widgets` 아래에 widget 슬라이스를 만들어요. Lite 기본 범위에서 빠진 레이어지만, 명령 하나로 추가할 수 있어요.

- `page`와 같은 옵션(`--frontend` 제외)

#### `feature`

앱의 `src/features` 아래에 feature 슬라이스(`index.ts` + `model/`)를 만들어요. 레이어 폴더가 없으면 함께 만들어요.

- `--name`(필수), `--publicApiName`, `--project`, `--locale`, `--dryRun`
- `--segments` — 추가 세그먼트(예: `ui,api`)

#### `entity`

앱의 `src/entities` 아래에 entity 슬라이스를 만들어요.

- `feature`와 같은 옵션

#### `shared`

앱의 `src/shared` 아래에 shared 세그먼트를 만들어요. 이름은 목적으로 지어요: `ui`, `api`, `model`, `lib`, `config`.

- `feature`와 같은 옵션(`--segments` 제외). 이름이 곧 세그먼트예요.

### 외부 통합

| 제너레이터 | 역할 |
| --- | --- |
| `add-integration` | 카탈로그 플러그인의 공식 설치 흐름 미리보기 |
| `install-integration` | 호스트 CLI로 카탈로그 플러그인 설치 |
| `record-integration` | 외부에서 끝낸 설치를 검증하고 기록 |

#### `add-integration`

**미리보기 전용이에요.** 카탈로그 플러그인의 공식 설치 흐름만 보여줘요. 설치도, 파일 쓰기도 하지 않아요.

- `--tool`(필수), `--target`, `--scope`, `--versionRange`, `--dryRun`

미리보기에는 출처, 라이선스, 정확한 설치 명령, 수동 대안, 제거 방법이 나와요.

#### `install-integration`

`--apply`를 주면 호스트의 공식 CLI로 카탈로그 플러그인을 설치해요. `--apply`가 없으면 미리보기만 보여줘요.

- `--tool`(필수), `--target`, `--scope`, `--versionRange`, `--apply`

`install-integration --apply`는 기본적으로 project 범위로 설치해요. 그다음 플러그인을 라이브로 재검증하고, 매니페스트 항목을 기록하고, `toolkit.config.json`에 플러그인을 선언해요.

#### `record-integration`

nx-archweave 밖에서 끝낸 설치를 검증해요. `--apply`를 주면 검증 상태를 `archweave-integrations.json`에도 기록해요.

- `--tool`(필수), `--target`, `--apply`

### pnpm 빌드

#### `allow-builds`

pnpm 전용이에요. pnpm이 건너뛰었거나 거부로 기록된 의존성 빌드 스크립트를 허용해요. `--apply`가 없으면 미리보기만 보여줘요.

- `--packages`(필수, 쉼표로 구분), `--apply`

`--apply`를 주면 `allow-builds`는 `pnpm-workspace.yaml`에서 지정한 패키지를 `true`로 바꾸고 `pnpm rebuild`까지 실행해요. 기록 위치는 `allowBuilds`, 또는 pnpm 10의 `onlyBuiltDependencies` 목록이에요.

> [!NOTE]
> **알아볼 수 없는 파일은 건드리지 않아요.** `allow-builds`가 파일 형태를 알아보지 못하면 보고만 하고 파일은 고치지 않아요.

## 프리셋

`init`은 프리셋마다 실행할 서브 제너레이터의 구체적인 기본값을 정해요.

> [!IMPORTANT]
> 직접 넘긴 플래그는 항상 프리셋 기본값보다 우선해요.

| | `quick-start` | `team` |
| --- | --- | --- |
| FSD Lite | 활성 | 활성 |
| FSD 규칙 심각도(`fsd.enforcement`) | `warn` | `error` |
| 에이전트 규칙 | AI 호스트의 파일 | AI 호스트의 파일 + Team Rules 섹션 |
| 팀 규칙 섹션 | — | 포함 |
| GitHub 템플릿 | PR만 | Issue + PR |
| 리뷰 기본 활성 | **아니오** (옵트인) | 예 |
| 리뷰 모드 | `fast` | `standard` |
| 최대 리뷰 라운드 | 3 | 3 |
| 충돌 정책 | `merge-proposal` | `merge-proposal` |
| 외부 통합 | 없음 (항상 사용자 주도) | 없음 |

> [!NOTE]
> - **`frontend`/`backend`는 표에 없어요.** 두 값은 프리셋 정책이 아니라 축이에요. 두 프리셋 모두 스택은 직접 골라요.
> - **판정(verdict) 동작은 두 프리셋이 같아요.** 설정값이 아니라 고정된 알고리즘이에요.
> - **`solo`는 `quick-start`의 별칭이에요.** 예전에는 리뷰를 기본으로 켜는 것만 달랐어요. `--preset=solo`도 그대로 쓸 수 있고 quick-start의 기본값을 따라요. `solo`로 기록된 워크스페이스도 그대로 둬요.
> - **리뷰를 꺼도 지우지 않아요.** 리뷰 워크플로가 이미 있는 워크스페이스에서 리뷰를 끈 채 `init`을 실행하면, 워크플로와 review 필드는 그대로 두고 보고서에 그 파일을 알려 줘요. 갱신은 `add-review`로 해요.
