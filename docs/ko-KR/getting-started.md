# 시작하기

[English](../getting-started.md) | 한국어

`create-nx-archweave` CLI로 새 Nx 워크스페이스를 만들거나, 이미 있는 워크스페이스에 플러그인을 추가할 수 있어요. 이 페이지에서는 설치, 요구 사항, 패키지 매니저별 주의점, CLI의 질문과 플래그, CLI가 실행하는 단계를 다뤄요.

## 설치

### 새 워크스페이스

미리 설치할 건 없어요. `npx`로 CLI를 바로 실행하세요.

```bash
npx create-nx-archweave my-app
```

### 기존 Nx 워크스페이스

아직 Nx 워크스페이스가 아니라면 저장소에서 먼저 `nx init`을 실행하세요. create-nx-archweave가 검증한 Nx 버전으로 실행하면 돼요. 일반 앱 저장소를 Nx 워크스페이스로 바꿔 줘요(`package.json`의 일부 스크립트가 Nx를 거치도록 바뀌어요). 저장소의 패키지 매니저에 맞는 정확한 명령이 필요하면 그 저장소에서 `create-nx-archweave`를 실행해 보세요. 저장소에는 아무것도 바꾸지 않고, `nx init`, 플러그인 설치, `init`의 `--dryRun` 명령을 출력해요. 그 저장소 안에서 `create-nx-archweave`를 실행하지는 마세요. 중첩된 두 번째 워크스페이스가 생기기 때문에, `--allow-nested`를 주지 않으면 CLI가 멈춰요.

플러그인을 워크스페이스 루트에 devDependency로 추가하세요. Nx 플러그인은 원래 루트에 둬요. 워크스페이스의 패키지 매니저로 실행하면 돼요.

```bash
npm install -D @clearlydev/nx-archweave        # npm
pnpm add -D @clearlydev/nx-archweave           # pnpm (pnpm-workspace.yaml이 있으면 add -D -w)
yarn add -D @clearlydev/nx-archweave           # yarn berry (workspaces를 쓰는 yarn 1은 add -D -W)
bun add -d @clearlydev/nx-archweave            # bun
```

그다음 설치를 확인하세요. 읽기만 하고 아무것도 바꾸지 않아요.

```bash
npm exec nx -- g @clearlydev/nx-archweave:doctor   # npm
pnpm nx g @clearlydev/nx-archweave:doctor          # pnpm
yarn nx g @clearlydev/nx-archweave:doctor          # yarn
bun nx g @clearlydev/nx-archweave:doctor           # bun
```

`init`을 실행하기 전에 설치를 먼저 커밋하세요. `init`은 깨끗한 작업 트리에서만 돌고, 플러그인을 설치하면 `package.json`과 lockfile이 바뀌어요.

```bash
git add package.json <lockfile> && git commit -m "chore: add @clearlydev/nx-archweave"
```

아래 예시는 `pnpm nx g`로 써요. 다른 패키지 매니저를 쓴다면 위 블록과 같은 방식으로 같은 제너레이터를 실행하세요.

> [!NOTE]
> 플러그인은 자체 코드를 번들로 배포해요. 런타임 의존성은 `@nx/devkit`과 `jsonc-parser`이고, `jsonc-parser`는 nx가 이미 같은 버전으로 의존하는 패키지예요. 그래서 설치해도 워크스페이스에 전이 의존성 트리가 따라 들어오지 않아요.

## 요구 사항

- **Node** >= 22.18. 쓰는 Node 줄의 최신 패치 버전을 쓰세요. [2026년 11월 보안 릴리스](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases)는 22.23.5, 24.22.3, 26.13.1이에요.
- **패키지 매니저:** **npm**, **pnpm >= 10**, **yarn**(classic 1.x 또는 berry 2+) 또는 **bun**. 4종 모두 1급 지원이고, 어느 것도 기본값이 아니에요.

### 어떤 패키지 매니저를 쓰나

| 상황 | 사용하는 매니저 |
| --- | --- |
| `--package-manager=npm\|pnpm\|yarn\|bun`을 준 경우 | 그 값. 항상 우선, 질문 생략 |
| 터미널 | CLI 질문에서 고른 매니저 |
| 터미널이 아닌 환경(CI, 에이전트) | 실행한 패키지 매니저, 없으면 npm |

- 터미널에서는 설치된 매니저만 목록에 보여 줘요.
- CLI를 실행한 방식에 맞는 매니저를 미리 선택해 둬요: `npx` → npm, `pnpm dlx` → pnpm, `yarn dlx` → yarn, `bunx` → bun.
- 터미널이 아닐 때 실행한 매니저를 감지하지 못하면 npm을 써요.

이후 생성되는 모든 명령, 워크스페이스 등록, 리뷰 워크플로가 이 선택을 따라요. 제너레이터는 lockfile을 보고 워크스페이스의 실제 패키지 매니저를 감지해요. 그래서 `toolkit.config.json`에 기록된 패키지 매니저가 실제와 달라져도 제너레이터는 올바른 파일을 써요.

## 패키지 매니저별 주의점

### yarn

- yarn berry 워크스페이스는 Plug'n'Play가 아니라 `nodeLinker: node-modules`를 써요. 이 설정은 `create-nx-workspace`가 직접 넣어요.

> [!NOTE]
> Yarn 4는 배포된 지 하루가 안 된 패키지 버전을 받지 않아요(`npmMinimalAgeGate`, 기본 1440분). 그래서 새 버전이 나온 뒤 24시간 동안은 yarn이 그 버전을 찾지 못해요. `yarn dlx create-nx-archweave`도, yarn 워크스페이스 안의 플러그인 설치도 마찬가지예요. 하루 기다리거나, 그 실행에만 `YARN_NPM_MINIMAL_AGE_GATE=0`을 주세요.

### bun

- bun은 신뢰 목록에 없는 의존성의 설치 스크립트를 알리지 않고 막아요.
- Nx 워크스페이스에서는 보통 `@swc/core`의 postinstall이 막혀요. 그래도 워크스페이스는 빌드돼요.
- CLI의 마지막 bun 단계가 `bun pm untrusted`로 막힌 스크립트 목록을 보여 줘요. 막힌 스크립트는 그대로 막혀 있어요.
- Next.js에서는 bun의 격리 설치 때문에 web 앱의 `test`가 시작되지 않아요([알려진 문제](#생성된-워크스페이스의-알려진-문제) 참고).

막힌 스크립트를 허용하려면 워크스페이스 안에서 실행하세요.

```bash
bun pm trust <package>
```

### pnpm 11

pnpm 11은 `pnpm-workspace.yaml`에 허용/거부 결정이 없는 의존성 빌드 스크립트를 만나면 설치를 멈춰요(`ERR_PNPM_IGNORED_BUILDS`). Nx next 프리셋은 자체 설치 중에 여기에 걸려요. pnpm 10은 영향이 없어요.

- 그래서 CLI는 pnpm 단계를 이 검사를 끈 채로 실행해요.
- 마지막 단계에서 CLI는 pnpm이 건너뛴 빌드 스크립트를 모두 **허용 안 함**으로 기록해요. pnpm 자체 명령 `pnpm approve-builds '!<패키지>'`를 써요. 사용자가 허락하지 않으면 서드파티 설치 스크립트는 실행되지 않아요.
- 성공 리포트에 해당 패키지 이름이 나와요.

나중에 허용하려면 워크스페이스 안에서 실행하세요.

```bash
pnpm nx g @clearlydev/nx-archweave:allow-builds --packages=<패키지> --apply
```

이 제너레이터는 `allowBuilds`의 `<패키지>`를 `true`로 바꾸고 `pnpm rebuild <패키지>`까지 실행해요. 한 번 거부된 패키지는 `pnpm approve-builds` 목록에 더 이상 나오지 않아서 이 제너레이터가 필요해요.

## AI 코딩 도구

CLI는 어떤 **AI 코딩 도구**를 쓰는지도 물어요. Claude Code, Codex, Cursor, Gemini CLI 중에서 하나 이상 고를 수 있어요(`--ai-hosts=claude-code,cursor`). 터미널이 아니면 Claude Code를 골라요. 고른 도구에 따라 다음 3가지가 정해져요.

| 항목 | 고른 도구에 따라 |
| --- | --- |
| 에이전트 규칙 파일 | Claude Code는 `CLAUDE.md`, 나머지는 `AGENTS.md` |
| Nx 자체의 AI 설정 | `create-nx-workspace --aiAgents`: Nx 24.1까지는 같은 파일에 Nx 지침 블록도 넣고, Nx 24.2부터는 그 대신 Nx의 에이전트 플러그인을 설정해요. 그 블록은 Nx 마이그레이션이 지워요 |
| 리뷰 프로바이더 기본값 | 첫 번째로 고른 도구 |

도구를 하나도 고르지 않으면 CLI가 `--aiAgents=none`을 넘겨요. 그러지 않으면 Nx가 환경에서 감지한 에이전트의 파일을 추가해요.

### 에이전트 규칙

- nx-archweave는 `CLAUDE.md`나 `AGENTS.md` 안에 표시된 블록 하나(`<!-- nx-archweave:agent-rules start hash=… -->` … `end -->`)로 규칙을 넣어요.
- 시작 마커에는 블록 내용의 해시가 기록돼요. 블록을 직접 고치면(예: TODO 채우기) 다시 실행해도 고친 내용을 그대로 두고, 대신 쓰려던 내용을 보여 줘요. 바꾸려면 `--overwriteBlock`을 주세요. 포맷만 바뀐 건 고친 것으로 보지 않아요. 해시는 블록의 단어와 그 순서만 보기 때문에, Prettier나 `nx format`이 빈 줄을 넣거나 줄을 들여써도 블록은 그대로 nx-archweave 것이고 다시 실행하면 갱신돼요.
- nx-archweave는 자기 마커 사이에만 써요. Nx가 아직 블록을 쓰는 경우 그 블록과, nx-archweave 블록 주변에 직접 쓴 내용은 그대로예요.
- 팀 고유 규칙은 블록 밖, 마커 위나 아래에 쓰세요. 나중에 다시 실행하면(예: 업그레이드 뒤) 블록만 갱신되고 그 내용은 그대로예요. 블록 안을 고치면 그 갱신이 멈춰요. `--overwriteBlock`으로 바꿀 때까지 블록은 고친 그대로이고, 바꾸면 고친 내용도 함께 사라져요.
- 고른 도구 중 어느 것도 읽지 않는 파일에 nx-archweave 블록이 남아 있으면, 직접 지울 때까지 그대로 있어요.

나중에 도구를 바꾸려면 `add-agent-rules`를 실행하세요. 바꾼 도구는 `toolkit.config.json`에도 기록돼요.

```bash
nx g @clearlydev/nx-archweave:add-agent-rules --hosts=…
```

### 설치된 도구와 카탈로그 플러그인

- 질문에는 도구 4종 중 이 컴퓨터에 설치된 도구가 표시돼요. CLI가 `claude`, `codex`, `cursor-agent`, `gemini`를 `--version`으로 확인해요.
- 실행되지 않는 도구는 '없음'으로 쳐요. 그래도 도구 4종은 모두 고를 수 있어요.
- CLI는 [카탈로그 플러그인](plugins.md)을 묻지 않아요. 워크스페이스와 함께 설치하려면 `--plugins=ponytail`을 주세요. 플러그인마다 마지막에 `install-integration --scope=project --apply` 단계가 추가돼요. 아니면 나중에 워크스페이스에서 `install-integration`으로 추가하면 돼요.
- 그 단계가 실패해도 워크스페이스는 완성된 상태예요. 리포트가 재시도 명령을 알려 줘요.

## 빠른 시작

### 새 워크스페이스 (CLI)

```bash
npx create-nx-archweave my-app \
  --preset=quick-start --frontend=react-vite --review
```

CLI는 실행할 단계를 먼저 출력한 뒤, 고른 패키지 매니저로 차례대로 실행해요.

| 단계 | 실행 내용 |
| --- | --- |
| 1 | `create-nx-workspace --preset=empty` |
| 2 | `nx add @nx/react` |
| 3 | `nx g @nx/react:app apps/web` |
| 4 | 플러그인 설치 |
| 5 | 플러그인의 `init` 제너레이터 |

npm이면 명령은 다음과 같아요.

```bash
npx -y create-nx-workspace@24.1.1 my-app \
  --preset=empty --pm=npm --nxCloud=skip --skipGitHubPush --interactive=false
npm exec nx -- add @nx/react
npm exec nx -- g @nx/react:app apps/web --bundler=vite --linter=eslint \
  --style=css --unitTestRunner=vitest --e2eTestRunner=none --routing=false
npm install -D @clearlydev/nx-archweave@^<cli-version>
npm exec nx -- g @clearlydev/nx-archweave:init \
  --preset=… --frontend=… --backend=… --locale=… \
  --allowDirty=true
```

pnpm이면 3번째와 5번째 단계에 위 npm 명령과 같은 플래그가 붙어요.

```bash
pnpm dlx create-nx-workspace@24.1.1 my-app \
  --preset=empty --pm=pnpm --nxCloud=skip --skipGitHubPush --interactive=false
pnpm nx add @nx/react
pnpm nx g @nx/react:app apps/web …
pnpm add -D -w @clearlydev/nx-archweave@^<cli-version>
pnpm nx g @clearlydev/nx-archweave:init …
```

- `--frontend=next`면 1단계가 `--preset=next --appName=web --e2eTestRunner=none`이 되고, 앱이 이미 들어 있어서 2·3단계는 실행하지 않아요.
- `--tailwind`를 주면 5단계에 `--tailwind=true`가 붙어요. `init`이 `add-tailwind`를 실행해요.
- `--steiger`를 주면 5단계에 `--steiger=true`가 붙어요. `init`이 이걸 `add-fsd-lite`에 넘겨요.
- `--storybook`을 주면 `init` 뒤에 세 단계가 붙어요: `nx add @nx/storybook`, `nx g @nx/storybook:configuration <앱> --uiFramework=@storybook/react-vite`(Next.js는 `@storybook/nextjs`) `--no-interactive`, `nx g @clearlydev/nx-archweave:add-storybook --project=<앱> --example --applyEslint`.
- `--tailwind`, `--steiger`, `--storybook`에는 각각 바로 뒤에 설치 단계가 붙어요. `--tailwind`와 `--steiger`는 `init` 바로 뒤, `--storybook`은 `add-storybook` 바로 뒤예요(pnpm은 `pnpm install --no-frozen-lockfile`, 나머지는 `install`). 어느 생성기든 `package.json`에 의존성을 더하기만 하고 설치하지 않아서, 그대로 두면 다음 `pnpm nx`가 스스로 설치하려다 CI에서 실패하거든요.
- `--backend`를 주면 같은 설치가 `init` 바로 뒤에도 돌아요. `init` 안의 add-backend가 연결한 앱에 shared-types 의존성을 넣기 때문이에요.
- pnpm은 마지막 단계가 하나 더 붙어요. pnpm이 건너뛴 의존성 빌드 스크립트를 기록하는 단계예요([pnpm 11](#pnpm-11) 참고).
- bun도 마지막 단계가 하나 더 붙어요. bun이 막은 설치 스크립트를 `bun pm untrusted`로 보여 주는 단계예요.

**react-vite가 빈 프리셋에서 시작하는 이유.**

- `create-nx-workspace`는 환경에서 AI 에이전트(Claude Code, Codex, Cursor 등)를 감지하면 `--preset=react-monorepo`를 Nx react 템플릿 다운로드로 바꿔요. 그 템플릿은 데모 상점 앱이고, Nx 버전까지 템플릿 저장소의 최신 커밋을 따라가요.
- `--preset=empty`는 바뀌지 않고 아무것도 내려받지 않아요. 워크스페이스는 CLI가 고정한(E2E 게이트가 검증한) `create-nx-workspace` 버전에 머물고, `nx add`가 `@nx/react`를 같은 버전으로 설치해요.
- 앱은 Nx의 `@nx/react:app` 제너레이터가 만들고, 원래라면 물어볼 옵션을 모두 넘겨요. e2e 프로젝트는 만들지 않아요([e2e 테스트 나중에 추가하기](#e2e-테스트-나중에-추가하기) 참고).

**CLI가 하는 일과 하지 않는 일:**

- `create-nx-workspace`를 다시 구현하지 않고, 커밋도 절대 대신 하지 않아요.
- 플래그로 주지 않은 값은 대화형으로 물어요. `quick-start`는 일부러 질문 수를 최소로 줄였어요.
- 어느 단계든 실패하면 바로 멈추고 복구 방법을 알려 줘요. 생성된 디렉터리는 **자동으로 지우지 않고** 그대로 둬요.
- 실패한 단계부터 남은 단계를 순서대로 명령으로 보여 줘요. 출력만 하니까, 원인을 고친 뒤 직접 실행하면 돼요.

### 생성한 뒤 처음 5분

CLI는 끝날 때 이 단계들을 "Next steps"로, 같은 묶음으로 출력해요. `npx nx`는 어떤 패키지 매니저에서도 되고, CLI는 고른 패키지 매니저의 형식으로 출력해요(`pnpm nx`, `npm exec nx --`, `yarn nx`, `bun nx`). 웹 앱 프로젝트 이름은 `@<이름>/web`, API는 `@<이름>/api`이고, `<이름>`은 워크스페이스 이름이에요(Nx의 백엔드 단독 Nest 워크스페이스에서는 API가 `api`예요).

1. 워크스페이스로 들어가요.

   ```bash
   cd my-app
   ```

2. 생성된 내용을 커밋해요. CLI는 커밋을 대신 하지 않으니, 먼저 `init` 보고서를 확인하세요.

   ```bash
   git add -A && git commit -m "chore: initial commit"
   ```

3. **확인:** lint와 테스트를 돌려요. 새 워크스페이스는 둘 다 통과해요(bun과 Next.js 조합은 [알려진 문제](#생성된-워크스페이스의-알려진-문제) 참고).

   ```bash
   npx nx run-many -t lint,test
   ```

4. **개발 시작:** 웹 앱의 개발 서버를 띄워요. 백엔드가 있으면 다른 터미널에서 API를 띄우세요. 둘 다 계속 실행돼요.

   ```bash
   npx nx run-many -t dev
   npx nx serve @my-app/api
   ```

   그다음 첫 슬라이스를 만들어요. 슬라이스는 `apps/web/src` 아래 FSD 레이어에 들어가고, 레이어 폴더는 첫 슬라이스와 함께 생겨요.

   ```bash
   npx nx g @clearlydev/nx-archweave:feature --name=counter
   ```

   레이어 규칙을 어기는 import는 `nx lint`와 에디터의 ESLint에 나타나요. `quick-start`는 경고, `team`은 에러예요. [FSD Lite](fsd-lite.md)를 보세요.

5. **선택:** 프로젝트끼리 어떻게 의존하는지 브라우저에서 봐요. `--focus`를 주면 한 프로젝트와 그 프로젝트가 닿는 것만 보여요.

   ```bash
   npx nx graph
   npx nx graph --focus=@my-app/web
   ```

   AI PR 리뷰가 필요하면 나중에 추가하세요: [자동 PR 리뷰](pr-review.md#설정하기).

### 설치 뒤 보이는 보안 경고

create 직후 `npm install`(또는 다른 매니저의 audit)이 취약점을 알릴 수 있어요. 대부분은 앱 프레임워크(예: Next.js)와 Nx 자체 도구에서 와요. nx-archweave가 가져오는 건 적어요.

- **플러그인 자체**의 의존성은 둘이에요: Nx가 이미 가져오는 `@nx/devkit`과 `jsonc-parser`.
- **`create-nx-archweave`**는 고른 스택의 Nx 플러그인(`@nx/react`, `@nx/express`, `@nx/nest`)을 Nx 자체 명령으로 더해요.
- **옵션은 각자 설정하는 패키지를 더해요:** `add-fsd-lite --steiger`는 `steiger`와 `@feature-sliced/steiger-plugin`을 dev 의존성으로 더해요. AI 도구 플러그인(`--plugins`, `install-integration`)은 워크스페이스 의존성이 아니라 AI 도구에 설치돼요.

경고가 어디서 왔는지는 이렇게 확인해요.

1. 목록을 봐요.
2. 취약한 패키지를 어떤 패키지가 가져왔는지 봐요.
3. 앱이 직접 쓰는 패키지(예: `next`)면 쓰는 Nx 버전이 지원하는 범위 안에서 앱에서 올려요. Nx가 가져온 것이면 `npx nx migrate latest`로 Nx를 올려요.

| 패키지 매니저 | 목록 | 누가 가져왔나 |
| --- | --- | --- |
| npm | `npm audit` | `npm explain <패키지>` (`npm why`와 같음) |
| pnpm | `pnpm audit` | `pnpm why <패키지>` |
| yarn 1 | `yarn audit` | `yarn why <패키지>` |
| yarn 2+ | `yarn npm audit --all --recursive` (모든 워크스페이스, 의존성의 의존성까지) | `yarn why <패키지>` |
| bun | `bun audit` | `bun why <패키지>` |

> [!WARNING]
> 자동 수정의 강제 옵션은 쓰지 마세요. `npm audit fix --force`는 Nx 패키지를 예전 메이저 버전으로 내리는 제안을 한 적이 있고, 그러면 워크스페이스가 깨져요. `bun audit fix --latest`도 메이저 버전을 넘어요. 패키지는 직접 올리세요.

### 백엔드 추가

`--backend=express|nest`를 주면 plan에 공식 단계 2개가 추가돼요.

```bash
pnpm add -D -w @nx/<backend>@<워크스페이스의 정확한 nx 버전>
pnpm nx g @nx/<backend>:application apps/api --frontendProject=<감지된 앱> --unitTestRunner=vitest --e2eTestRunner=none
```

- 생성은 끝까지 Nx가 맡아요. 그다음 init이 shared-types와 scope 태그를 배선하고, 경계 제약을 기록해요.
- 이 경로에서는 `--applyEslint=true`예요. CLI가 방금 만든 워크스페이스라서요.

- **두 프론트엔드, 두 백엔드 모두:** 공식 단계 2개가 그대로 실행돼요. `apps/api`는 `apps/web` 옆에 생기고, `--frontendProject`는 web 앱의 패키지 이름을 써요.
- **express:** api에는 `@nx/express`가 설치하는 express 5가 들어가요. Nx 24의 `@nx/react`는 더 이상 express 4 peer를 요구하지 않아서, 어느 프론트엔드·패키지 매니저를 골라도 메이저 버전이 같아요.

두 프론트엔드 모두 앱이 `apps/web`에 있고 api가 없어요. 그래서 어느 백엔드를 고르든 공식 단계 2개가 그대로 실행돼요. 혹시 `apps/api`가 이미 있으면 CLI가 멈추고 `add-backend`를 안내해요.

### 타입이 있는 API 클라이언트

백엔드가 있으면 `add-openapi`가 API의 OpenAPI 문서로 shared-types의 타입과 web 앱의 React Query 클라이언트를 만들어요:

```sh
pnpm nx g @clearlydev/nx-archweave:add-openapi            # Nest 앱의 문서
pnpm nx g @clearlydev/nx-archweave:add-openapi --input=url # 어떤 백엔드든: fetch-openapi가 OPENAPI_URL을 읽어요
```

그다음 리포트가 출력하는 설치 명령을 실행하고, 리포트가 알려 주는 provider로 앱을 감싼 뒤 `pnpm nx run <shared-types>:generate-api`를 돌려요. 그 뒤로는 문서가 바뀌면 앱 빌드가 클라이언트를 다시 만들어요. 자세한 내용은 [add-openapi](generators.md#add-openapi)에 있어요.

### e2e 테스트 나중에 추가하기

CLI는 어느 경로에서도 e2e 프로젝트를 만들지 않아요. Nx의 Playwright 설정이 워크스페이스 밖, 사용자 컴퓨터에 브라우저를 내려받기 때문이에요. 브라우저 테스트가 필요해지면 [Nx Playwright 가이드](https://nx.dev/docs/technologies/test-tools/playwright/introduction)대로 Nx 제너레이터로 추가하세요.

```bash
pnpm nx add @nx/playwright
pnpm nx g @nx/playwright:configuration --project=<web 프로젝트> \
  --webServerCommand="npx nx run <web 프로젝트>:preview" \
  --webServerAddress=http://localhost:4300 --skipInstall
pnpm exec playwright install   # 원할 때 브라우저를 내려받아요
```

- `<web 프로젝트>`는 `apps/web/package.json`의 `name`이에요. 예: `@my-app/web`. Next.js에서는 Nx의 Next.js e2e 설정처럼 `<web 프로젝트>:dev`와 `http://localhost:3000`을 쓰세요.
- `--skipInstall`을 주면 제너레이터가 브라우저를 내려받지 않아요. 마지막 명령으로 원할 때 받으면 돼요.

Nx 24.0.1의 React + Vite 앱에서 측정해 보니, 생성된 설정은 한 군데를 고쳐야 `lint`가 통과해요. `apps/web/eslint.config.mjs`에서 Playwright 규칙을 e2e 폴더로 한정하세요. `playwright.configs['flat/recommended'],`를 `{ ...playwright.configs['flat/recommended'], files: ['e2e/**/*.ts'] },`로 바꾸면 돼요. 그러지 않으면 앱 자체의 단위 테스트까지 이 규칙으로 검사해요.

api에는 Nx 24.0 기준으로 기존 앱에 e2e 프로젝트를 추가하는 공개 제너레이터가 없어요. Nx 백엔드 제너레이터는 앱을 만들 때만 함께 만들어요.

### 생성된 워크스페이스의 알려진 문제

앞의 두 가지는 nx-archweave가 아니라 Nx가 만드는 설정에서 생기는 문제예요. create-nx-workspace 23.3.0과 24.0.1 모두에서 나타나요(2026-10-25 측정).

- **`typecheck`와 `build`를 한 번에 돌리면 TS6305로 실패할 수 있어요.** Nx가 만드는 앱 tsconfig는 typecheck 결과물(`.d.ts`, `tsbuildinfo`)을 앱의 `dist`에 두는데, `build`가 이 폴더를 비워요. 둘이 동시에 돌면 typecheck가 자기 결과물이 사라진 걸 보고 `TS6305: Output file '…/dist/….d.ts' has not been built from source file`로 실패해요. 가끔 일어나는 문제예요. `nx run-many -t build` 다음에 `nx run-many -t typecheck`처럼 나눠 돌리거나 다시 실행하세요. 관련 Nx 이슈: [nrwl/nx#36744](https://github.com/nrwl/nx/issues/36744)
- **bun + Next.js: web 앱의 `test`가 시작되지 않아요.** jest 설정이 `@nx/react/plugins/jest`로 변환하는데, bun의 기본 격리 설치는 `@nx/react`를 루트에 두지 않아요(`@nx/next`를 통해서만 들어와요). 그래서 jest가 `Module @nx/react/plugins/jest in the transform option was not found`를 보고해요. 관련 Nx 이슈는 찾지 못했어요. 측정에서는 bun의 hoisted 링커로 설치하면(`bun install --linker hoisted`) 이 문제가 나지 않았어요.
- **shared-types 진입 파일이 상대 경로로 다시 내보내면, Next.js 앱이 값을 import하지 못해요.** Turbopack이 그 경로를 찾지 못해서, 값 export(enum이나 `const`)를 import하면 빌드가 `Can't resolve './lib/api-types.js'`로 실패해요. 타입은 괜찮아요. 이런 진입 파일을 가진 워크스페이스는 두 가지예요.
  - 0.7로 만든 워크스페이스: `add-backend`를 다시 돌리세요(add-backend를 부르는 `init`도 돼요). 진입 파일과 package.json의 `exports`가 아직 0.7 템플릿 그대로면 고쳐 줘요. 그렇지 않으면 `doctor`의 `shared-types-entry` 체크가 바꿀 줄을 알려 줘요.
  - `tsconfig.base.json` paths로 잇는 워크스페이스(classic, integrated 레이아웃): 그 별칭에는 패키지 서브패스가 없어서 진입 파일이 상대 경로로 다시 내보내요. 그래서 그곳에서는 Next.js 앱에서 값을 import하는 것을 지원하지 않아요. shared-types에는 타입만 두거나 `import type`으로 가져오세요.

  0.8.0 이후 워크스페이스 패키지 레이아웃으로 만든 워크스페이스는 패키지 서브패스로 다시 내보내서 해당하지 않아요.

### 백엔드 단독 워크스페이스

`--frontend=none --backend=express|nest`를 쓰세요. 프론트엔드 질문에도 `none`이 있어요.

- api는 Nx 자체 프리셋이 만들어요(`create-nx-workspace --preset=<backend> --appName=api --e2eTestRunner=none --unitTestRunner=vitest` → `apps/api`). 그래서 위의 공식 단계 2개는 필요 없어요.
- init은 FSD를 건너뛰어요. 구조를 잡을 프론트엔드가 없으니까요.
- `add-backend`가 api만 배선해요: `scope:backend`, `libs/shared-types`, 그리고 같은 deny 규칙. 이 deny 규칙은 나중에 어떤 프론트엔드가 합류하든 그대로 막아 줘요.

두 프리셋은 구조가 달라요.

| 프리셋 | 워크스페이스 | `shared-types` 연결 방식 |
| --- | --- | --- |
| express | 패키지 기반 | 워크스페이스 링크 |
| nest | integrated(워크스페이스 패키지 없음) | `tsconfig.base.json`의 paths 별칭 |

이런 워크스페이스에서 `add-backend`를 직접 실행해도 결과는 같아요.

### CLI 플래그

| 플래그 | 값 |
| --- | --- |
| `<name>` | 위치 인자: 워크스페이스 디렉터리 이름 |
| `--preset` | `quick-start` \| `team` (`solo`: `quick-start`와 같음) |
| `--frontend` | `react-vite` \| `next` \| `none` |
| `--backend` | `express` \| `nest` \| `none` |
| `--locale` | `ko` \| `en` |
| `--review` / `--no-review` | — |
| `--review-provider` | `claude` \| `gemini` \| `gpt` \| `cursor`(beta, 질문에는 없음) |
| `--tailwind` / `--no-tailwind` | —(React + Vite 또는 Next.js) |
| `--storybook` / `--no-storybook` | —(React + Vite 또는 Next.js) |
| `--steiger` / `--no-steiger` | —(React + Vite 또는 Next.js) |
| `--plugin-source` | 패키지 스펙·경로·tarball |
| `--allow-nested` | git 저장소나 `package.json`이 있는 폴더 안에서도 워크스페이스를 만들어요. 없으면 CLI가 거기서 멈추고, 기존 저장소에는 `nx init`을 쓰라고 안내해요 |
| `--ai-hosts` | `claude-code`, `codex`, `cursor`, `gemini-cli` |
| `--plugins` | 카탈로그 id(`ponytail`) 또는 `none` |
| `--package-manager` | `npm` \| `pnpm` \| `yarn` \| `bun` |
| `-h`, `--help` / `-v`, `--version` | — |

CLI가 묻는 질문은 번호 목록이에요. 선택지마다 짧은 설명이 붙고, 기본값은 대괄호 안에 있어요. 번호나 이름을 입력하거나, 엔터로 기본값을 고르세요. 잘못 입력하면 `Type a number or a name from the list.`가 나오고 같은 질문을 다시 물어요. 끝까지 엔터만 누르면 `quick-start`, `react-vite`, 백엔드 없음, `en`이 돼요.

stdin이 TTY가 아니고 필수 입력이 빠졌다면, CLI는 명확한 메시지와 함께 바로 실패해요. 멈춘 채 기다리거나, 조용히 성공으로 끝나지 않아요.

#### `--preset`

- 생략하면 CLI가 물어요. 엔터는 `quick-start`예요.
- `quick-start` — 써 보기나 혼자 하는 프로젝트용이에요. FSD 규칙은 경고, 에이전트 규칙, PR 템플릿을 만들고, AI 리뷰는 "y"라고 답할 때만 켜요.
- `team` — 함께 쓰는 저장소용이에요. FSD 규칙 위반은 lint 실패, 에이전트 규칙에 Team Rules 절, 이슈·PR 템플릿, AI 리뷰 켜짐(`standard` 모드)이에요.
- 고르기 어려우면 `quick-start`로 시작하세요. 나중에 제너레이터로 무엇이든 바꿀 수 있어요. 전체 표는 [프리셋](generators.md#프리셋)에 있어요.

#### `--frontend`

- 생략하면 CLI가 물어요. 엔터는 `react-vite`예요.
- `none`은 백엔드 단독 워크스페이스예요. `--backend`가 필요해요.

#### `--backend`

- 생략하면 CLI가 물어요. 엔터는 백엔드 없음이에요. 백엔드 단독 워크스페이스에서는 기본값이 없어요.
- 백엔드를 고르면 `apps/api`와 shared-types, **강제되는** 경계가 추가돼요.

#### `--locale`

- 생략하면 CLI가 물어요. 엔터는 `en`이에요.
- `quick-start`는 터미널이 아니면 묻지 않고 `en`을 써요.

#### `--review` / `--no-review`

둘 다 주지 않으면:

- `quick-start`는 y/N으로 묻고, 엔터는 아니요예요. 터미널이 아니면 리뷰는 꺼진 채로 둬요.
- `team`은 리뷰를 켜요.

AI 리뷰는 프로바이더 API 키와 저장소 secret 등록이 필요해서, 요청하지 않으면 꺼 둬요. 나중에 `npx nx g @clearlydev/nx-archweave:add-review`로 추가할 수 있어요(먼저 `--dryRun`으로 미리 보기). 리뷰가 꺼져 있으면 CLI도 같은 안내를 출력해요.

#### `--review-provider`

- 리뷰가 켜지면 CLI가 물어요. 번호로 고르세요.
- 엔터를 누르면 첫 번째로 고른 AI 도구의 프로바이더를 써요(예: Codex → GPT). Cursor는 Claude로 이어져요. `cursor` 프로바이더는 `--review-provider=cursor`로만 골라요.
- 터미널이 아니면 이 기본값을 써요.
- 리뷰가 결국 꺼진 상태면 이 플래그를 거부해요.

#### `--tailwind` / `--no-tailwind`

- 앱에 Tailwind CSS v4를 붙여요. `init`이 `add-tailwind`를 실행하고(Vite 플러그인이나 PostCSS 설정, 스타일 파일, 라이브러리용 `@source` 한 줄) 그 앱을 `toolkit.config.json`에 기록해요.
- `react-vite`와 `next`에서만 써요. `--frontend=none`이면 CLI가 이 플래그를 거부해요.
- 두 플래그 모두 없으면 y/N으로 묻고, 엔터는 아니오예요. 터미널이 아니면 꺼진 채로 둬요.

#### `--storybook` / `--no-storybook`

- 앱에 Storybook을 붙여요. `init` 뒤에 Nx의 공식 설정(`nx add @nx/storybook`, 그다음 `@storybook/react-vite`나 `@storybook/nextjs`로 `@nx/storybook:configuration`)을 실행하고, `add-storybook`으로 `shared/ui`의 예시 스토리와 ESLint 줄을 넣은 뒤, 더해진 의존성을 설치해요.
- `--tailwind`도 주면 Storybook preview가 앱의 Tailwind 스타일 파일을 import해요.
- `react-vite`와 `next`에서만 쓰고, `--tailwind`처럼 y/N으로 물어요.

#### `--steiger` / `--no-steiger`

- FSD 공식 린터 steiger를 앱의 `fsd-check` 타깃으로 붙여요. `init`이 `--steiger`를 `add-fsd-lite`에 넘기고, `add-fsd-lite`가 `steiger.config.mjs`, 타깃, devDependencies 2개를 쓴 뒤 CLI가 설치해요. [선택: steiger](fsd-lite.md#선택-steiger)를 보세요.
- 그러면 마지막에 출력하는 다음 단계에 `nx run-many -t fsd-check`가 들어가요. 새 워크스페이스에서는 오류 0이에요. 새 슬라이스의 `insignificant-slice` 경고(아직 아무도 import하지 않음)는 예상된 것이에요.
- `react-vite`와 `next`에서만 쓰고, `--tailwind`처럼 y/N으로 물어요.

#### `--plugin-source`

- 2단계에서 설치할 대상을 바꿔요.
- 기본값은 이 CLI와 짝이 맞는 플러그인 릴리스, `^<CLI 버전>`이에요.
- 버전을 고정하거나(`@clearlydev/nx-archweave@1.2.3`) 로컬 빌드를 지정할 때 써요.

#### `--ai-hosts`

- 쉼표로 구분해서 줘요.
- 생략하면 CLI가 물어요. 번호로 고르고, 엔터를 누르면 Claude Code예요.
- 터미널이 아니면 Claude Code를 써요.

#### `--plugins`

- 카탈로그 id를 쉼표로 구분해서 주거나, `none`을 줘요.
- 생략하면 고른 도구 중 설치된 도구마다 물어요. 번호로 고르고, 엔터를 누르면 설치하지 않아요.
- 터미널이 아니면 설치하지 않아요.
- 각 플러그인은 고른 도구의 플러그인이어야 해요.

#### `--package-manager`

- 생략하면 CLI가 물어요. 설치돼 있고 이 워크스페이스를 만들 수 있는 매니저만 보여 주고, 실행한 패키지 매니저를 미리 선택해 둬요.
- 터미널이 아니면 실행한 패키지 매니저를 쓰고, 감지되지 않으면 npm을 써요.

### 기존 워크스페이스 (플러그인)

읽기 전용 진단:

```bash
pnpm nx g @clearlydev/nx-archweave:doctor
```

CI 게이트:

```bash
pnpm --silent nx g @clearlydev/nx-archweave:doctor --json --quiet |
  jq -e '.overallStatus == "safe" or .overallStatus == "manual-review-required"'
```

> [!TIP]
> - `--silent`는 패키지 매니저 자체 메시지를 stdout에서 빼 줘서, `jq`가 보고서만 읽게 해요. pnpm 11은 `pnpm nx`를 실행하기 전에 의존성 확인 메시지를 찍을 수 있고(Nx의 backend-only Nest 워크스페이스에서 확인), yarn 1은 배너를 찍어요. yarn 1에서는 `yarn --silent nx g …`로 실행하세요. create-nx-archweave로 만든 워크스페이스에서는 yarn berry, npm(`npm exec nx --`), bun이 다른 메시지를 찍지 않아요.
> - gate가 아무 출력 없이 실패하면 `--silent`를 빼고 같은 명령을 다시 실행해 원인을 확인하세요(pnpm은 낡은 lockfile 같은 자체 오류를 stdout에 찍어요).

`--dryRun`으로 `init`을 미리 본 뒤 실행하세요. 아래는 AI 리뷰 없이 `quick-start` 프리셋(FSD 규칙 `warn`, 에이전트 규칙, PR 템플릿)을 설정해요.

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint --dryRun
pnpm nx g @clearlydev/nx-archweave:init --preset=quick-start --frontend=next --applyEslint
```

- `--applyEslint`는 앱의 `eslint.config.mjs`에 FSD 규칙을 써요. 주지 않으면 `init`은 ESLint 설정을 건드리지 않고 붙여 넣을 두 줄만 출력해요. 그 두 줄을 넣기 전까지 규칙은 꺼져 있어요. 알아보지 못하는 설정 형태는 절대 고치지 않고, 그때도 붙여 넣을 두 줄을 출력해요.

- `--preset=team`은 팀 저장소용이에요. FSD 규칙이 `error`이고, 이슈 템플릿과 AI 리뷰가 켜져요. [프리셋](generators.md#프리셋)을 보세요.
- FSD 규칙만 쓰려면 `--agentRules=false --githubTemplates=false --review=false`를 더하세요.
- AI 리뷰는 나중에 `add-review`로 추가할 수 있어요([자동 PR 리뷰](pr-review.md#설정하기) 참고).

레이아웃이 Nx 기본값일 필요는 없어요. `init`과 `doctor`는 Nx 설정에서 프로젝트를 읽기 때문에, 프런트가 `web/`에 있거나 워크스페이스 루트에 있거나 `sourceRoot`가 프로젝트 폴더 자체여도 동작해요. 프런트가 둘 이상이면 이름을 지정하고 `--frontend`도 함께 주세요(init은 프런트 앱이 하나일 때만 워크스페이스에서 프레임워크를 읽어요).

```bash
pnpm nx g @clearlydev/nx-archweave:init --preset=team --frontend=next --project=web,admin --strict
```

앱이 이미 자기만의 FSD 관례(`features/mypage/order` 같은 슬라이스 그룹, `shared`의 파일 직접 import, 자체 경계 태그)를 따르고 있다면, 강제를 켜기 전에 `toolkit.config.json`에 적어 주세요. [FSD Lite](fsd-lite.md#정책-트리를-얼마나-엄격하게-읽을지)와 [경계](boundaries.md)를 참고하세요. `doctor`가 import 패턴에 맞는 `sharedPublicApi` 값을 제안해요. 이미 있는 위반은 ESLint의 bulk suppressions(`eslint --suppress-all`)로 묶어 두면, 새 위반만 실패로 잡을 수 있어요. 단계는 [기존 앱에 도입하기](fsd-lite.md#기존-앱에-도입하기)에 있어요.

> [!IMPORTANT]
> `init`은 깨끗한 git 워킹 트리가 필요해요. 그래야 중간에 멈춘 실행을 정확히 되돌릴 수 있어요. 트리가 깨끗하지 않으면 커밋하지 않은 파일을 보여 주고 0이 아닌 코드로 끝나요. 플러그인을 설치한 직후라 `package.json`과 lockfile만 바뀌었으면, 그 둘을 커밋하는 명령도 보여 줘요. 섹션이 중단되면 0이 아닌 코드로 끝나고, 리포트가 이번 실행이 쓴 파일을 보여 줘요. 수정한 파일은 `git restore -- <파일들>` 한 줄로, 새로 만든 파일은 목록으로 보여 주고 직접 지우게 해요(`git clean -n`으로 먼저 확인할 수 있어요). `--allowDirty`를 주면 깨끗한 트리 검사를 건너뛰어요. 이때 리포트는 "수정된 파일을 복원하면 그 파일에 있던 기존 미커밋 변경까지 되돌린다"고 경고해요.

## nx-archweave 제거하기

nx-archweave가 만든 것은 보통의 코드와 설정이에요. 슬라이스, `shared-types`, 경계 태그와 deny 규칙, 템플릿이요. 설정이 끝난 뒤에도 패키지를 불러오는 곳은 두 군데예요.

- 각 프런트 앱의 `eslint.config.mjs`가 `@clearlydev/nx-archweave/eslint`에서 `fsdBoundaries`를 import해요. 패키지가 없으면 lint가 실패해요.
- AI 리뷰 워크플로의 `review` 잡이 패키지의 `archweave-review-verdict`를 실행해요. 없으면 잡이 `The verdict tool is not installed in this workspace`를 남기고 check가 실패해요.

그래서 이 둘을 먼저 빼고 패키지를 지워요.

1. **FSD 규칙.** 각 앱의 `eslint.config.mjs`에서 `fsdBoundaries` import와 `...fsdBoundaries({...})` 항목을 지우세요. `add-backend`가 쓴 경계 deny 규칙은 Nx의 `@nx/enforce-module-boundaries`라서 그대로 둬도 돼요.
2. **AI 리뷰**(설정했다면). 먼저 브랜치 ruleset의 required check에서 `review`를 빼세요. 아무 워크플로도 보고하지 않는 required check가 남으면 모든 pull request가 그 check를 기다려요. 그다음 워크플로 파일(`.github/workflows/<프로바이더>-code-review.yml`), 그 시크릿, 설정했다면 `ARCHWEAVE_REVIEW_DISABLED` 변수를 지우세요. [자동 PR 리뷰](pr-review.md#리뷰-끄기)를 보세요.
3. **패키지.** `pnpm remove -w @clearlydev/nx-archweave`(또는 쓰는 패키지 매니저의 제거 명령)를 실행하고 설치하세요. CI에 `doctor`를 실행하는 단계를 넣었다면 그것도 빼세요.
4. **선택: `toolkit.config.json`.** 패키지가 없으면 이 파일을 읽는 것이 없어요. 파일과, `nx.json`의 `targetDefaults.lint.inputs`에 있는 `{workspaceRoot}/toolkit.config.json` 항목을 지우세요.
5. **선택: 에이전트 규칙.** `CLAUDE.md`/`AGENTS.md`에서 `<!-- nx-archweave:agent-rules start … -->`부터 `end -->`까지의 블록을 지우세요. 블록 밖 내용은 원래 여러분 것이에요.

이 순서로 하면 단계마다 lint, build, typecheck와 (steiger가 있으면) `fsd-check`가 계속 통과해요. steiger를 켠 React (Vite) × Nest 워크스페이스에서 확인했고, 리뷰 단계는 워크플로 코드를 근거로 적었어요.

steiger(`--steiger`)는 nx-archweave에 의존하지 않아요. `steiger.config.mjs`는 `steiger`와 `@feature-sliced/steiger-plugin`만 import해서, `fsd-check`는 계속 동작하고 그대로 둬도 돼요. 함께 빼려면 앱의 `steiger.config.mjs`, `fsd-check` 타깃, devDependencies 두 개를 지우세요. 설정 파일의 `nx-archweave:` 주석은 동작과 상관없는 주석이에요.
