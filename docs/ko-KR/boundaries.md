# 강제되는 경계 (풀스택)

[English](../boundaries.md) | 한국어

백엔드를 고르면 워크스페이스가 아래 모양으로 나와요. 화살표는 허용되는 import예요. 두 앱 사이의 나머지 import는 create-nx-archweave가 만든 워크스페이스(0.10.1, Next.js·NestJS·pnpm에서 확인)에서 이렇게 걸려요. 다른 앱의 코드를 상대 경로로 import하면 **린트 에러**(`@nx/enforce-module-boundaries`)예요. 패키지 내부 파일(deep import, `@my-org/api/src/…`)이나 패키지 이름만으로 import하면 린트는 통과하지만 타입 검사와 빌드가 실패해요([#89](https://github.com/clearlydev/nx-archweave/issues/89)).

```
apps/
  web    (React/Next, FSD Lite 규칙)   ──┐
                                          ├──▶  libs/shared-types (scope:shared)
  api    (Express/Nest, 공식 기본 모습)  ──┘
```

## 규칙

규칙은 **금지목록** 방식이에요.

| 태그 | 규칙 |
| --- | --- |
| `scope:frontend` | `scope:backend`에 의존할 수 없음 |
| `scope:backend` | `scope:frontend`에 의존할 수 없음(그 역도 금지) |
| `scope:shared` | 어느 쪽에도 기울지 않음 |

- **기존 그래프는 그대로 동작해요.** Nx가 만드는 allow-all 기준선 **위에 규칙 3개가 합성(AND)으로 얹혀요.** 그래서 기존 프로젝트 그래프는 그대로 두고, 태그가 붙은 프론트엔드·백엔드 프로젝트 사이의 import만 검사해요(두 앱 사이에서는 상대 경로 import를 린트가 잡아요. 위 참고). 세 태그 중 아무것도 없는 프로젝트는 규칙이 적용되지 않으니, 새로 추가하는 라이브러리에는 태그를 붙이세요(아래 참고).
- **앱 2개는 자동으로 태그돼요.** 백엔드 전용 라이브러리에 `scope:backend`, 프론트엔드 전용 라이브러리에 `scope:frontend`만 달면 같은 규칙이 그 라이브러리에도 적용돼요.
- **AI 에이전트도 태그를 알아요.** 백엔드가 있으면 에이전트 규칙 블록에 "모듈 경계" 섹션이 들어가요. 이 세 태그(또는 `toolkit.config.json`에서 정한 이름)를 알려 주고, 새 라이브러리를 만들 때 바로 태그를 붙이게 해요. 예: `nx g @nx/js:lib libs/<name> --tags=scope:shared`
- **`doctor`가 계속 감시해요.** 설정이 아직 맨 allow-all 기본 상태면 `boundary-constraints-applied` 체크가 "경계가 강제되지 않음"으로 보고해요. `boundary-untagged-projects` 체크는 세 태그 중 아무것도 없는 프로젝트(e2e 프로젝트 제외)를 모두 알려 줘요. 규칙이 그 프로젝트에는 적용되지 않기 때문이에요. `shared-types-dependency` 체크는 shared-types 패키지를 import하면서 package.json에 선언하지 않은 프로젝트를 알려 주고, 넣을 줄과 실행할 설치 명령도 보여 줘요(pnpm과 bun은 선언이 없으면 링크하지 않아요). package.json은 고치지 않아요. `shared-types-entry` 체크는 Next.js 앱이 있는데 shared-types 진입 파일이 상대 경로로 다시 내보낼 때 경고해요. 0.8.0 전에 만든 워크스페이스가 그래요. Turbopack은 그 경로를 찾지 못해서, shared-types에서 값을 import하면 앱 빌드가 실패해요. 체크는 진입 파일을 어떻게 고칠지 알려 주고, 진입 파일이 아직 0.7 템플릿이면 add-backend를 다시 돌려 고칠 수 있어요. 또 ESLint 설정이 `@nx/eslint-plugin`을 불러오는 워크스페이스에서 고친 진입 파일의 `eslint-disable` 주석이 사라졌으면 경고하고, 다시 넣을 줄을 보여 줘요. 서브패스로 다시 내보내는 모양은 그대로 두세요. 상대 import로 바꾸면 Turbopack 실패가 다시 생겨요.

> [!NOTE]
> **ESLint 설정을 함부로 고치지 않아요.** nx-archweave가 ESLint 설정에서 인식하지 못한 부분은 1바이트도 건드리지 않아요. 대신 복붙용 스니펫으로 알려줘요.

## 기존 워크스페이스

- `add-backend`는 프론트엔드 앱과 `api` 앱을 선언된 `projectType`으로 찾아요. 선언이 없으면 Nx가 스스로 추론한 타입으로 찾아요.
- 그래서 앱이 순수 `package.json` 프로젝트인 classic `react-monorepo` 프리셋 워크스페이스에서도 동작해요.
- `api` 앱이 없으면 `add-backend`는 거부하고, 프론트엔드 옆(`apps/api`)에 `api` 앱을 만드는 공식 명령을 출력해요.
- **기존 태그 체계 사용.** 워크스페이스에 이미 태그 체계가 있으면 `toolkit.config.json`에 역할별 태그 이름을 적어 주세요. `add-backend`가 그 이름으로 앱에 태그를 달고 deny 규칙을 쓰고, `doctor`도 그 이름으로 검사해요. 이미 있는 태그는 두 번 달지 않고, 기존 태그는 지우지 않아요.
- **shared-types 위치 지정, 또는 사용 안 함.** `sharedTypes`로 라이브러리 위치와 import 경로를 바꾸거나 끌 수 있어요.
- **프론트엔드가 여러 개일 때.** `add-backend`는 프론트엔드 앱 하나를 연결해요. 여러 개면 거부하고 후보를 보여 주니, `--frontendProject=<이름>`으로 하나를 골라 주세요. `init`은 `--project`가 앱 하나를 가리킬 때만 그 앱을 넘겨요. `--project=web,admin`처럼 여러 개를 줬다면 `init`에는 `--backend`를 빼고(add-backend가 거부하면 섹션 중단으로 `init`이 0이 아닌 코드로 끝나요) 뒤이어 `add-backend --frontendProject=<이름>`을 실행하세요. 그다음 나머지 프론트엔드 앱의 `tags`에 프론트엔드 태그(`scope:frontend` 또는 직접 정한 이름)를 달면 같은 deny 규칙이 적용돼요.
- **이미 쓴 제약이 있을 때.** `add-backend`는 `depConstraints`가 Nx 기본값(모두 허용)일 때만 루트 ESLint 설정에 규칙을 써요. 직접 쓴 항목이 있으면(`scope:` 옆에 `type:` 같은 두 번째 태그 축 등) 파일은 그대로 두고 합칠 항목을 출력해요. 다른 태그 축의 규칙은 직접 써야 해요.

```jsonc
{
  "boundaries": { "tags": { "frontend": "type:web", "backend": "type:api", "shared": "type:shared" } },
  "sharedTypes": { "path": "packages/types", "importPath": "@acme/types" }  // 또는 false
}
```

> [!NOTE]
> **Express 4.** `@nx/react`가 Express 4를 기대하는 워크스페이스에서 Express를 고르면, 출력되는 명령이 먼저 그 범위로 `express`를 선언해요. 그래야 npm이 생성된 앱을 거부하지 않아요.
