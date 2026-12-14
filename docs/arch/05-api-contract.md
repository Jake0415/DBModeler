# 05. API 계약 규칙 — OpenAPI 계약 · `@neodb/api-client` 생성 · 계약 검사

> 작업: T-P1-02(계약 담당, 2026-12-02). 기준: [01-backend-architecture-v1.md](01-backend-architecture-v1.md) §6(API 설계 원칙) · §13 · [03-test-plan.md](../impl/03-test-plan.md) §1 T5.
> 권한 id = `packages/rules` PERMS(`PERM_IDS`), 오류 코드 = `packages/domain` `ERROR_CODES`(문구 = 디자인 가이드 §11.2, `messages.ts`). 이 문서는 두 목록을 **가리키기만** 한다(바꾸지 않는다).

## 0. 흐름 — 계약이 먼저

```
① 계약(계약 담당)        기능마다 OpenAPI 조각을 먼저 정한다 — 경로 · operationId · 스키마 · x-perm · x-errors (§1)
② BE 구현 · 문서 내보내기  apps/api가 그 조각대로 구현하고 문서 파일을 내보낸다 → apps/api/openapi/openapi.json (T-P1-02b)
③ 검사 · 생성(계약 담당)  npm run api:check → npm run api:generate → packages/api-client/src/generated 커밋 (T-P1-02c)
④ T5 관문(API가 바뀐 작업) 문서 내보내기 → npm run api:generate → git diff --exit-code packages/api-client (차이 0 · 타입 오류 0)
```

- 계약 조각은 기능 작업 지시서에 붙는다(BE · FE가 같은 조각을 본다). BE가 조각과 다르게 만들어야 하면 고치지 말고 조정자에게 묻는다.
- 문서는 **JSON** 하나(OpenAPI **3.1.x**). 운영 점검 경로(`/healthz` · `/readyz`)는 문서에서 뺀다.

## 1. 계약 조각 — 기능마다 먼저 확정할 것

| 항목 | 규칙 | OpenAPI에 적는 곳 |
|---|---|---|
| 경로 | `/api/v1/` 아래. 자원은 복수 명사(`/approvals`), 하위는 `{id}`, 상태 전이는 동사 하위 경로(`POST /approvals/{id}/approve`) — 설계 §6.1 표와 같은 모양 | `paths` |
| operationId | **소문자로 시작하는 camelCase** `{모듈}{동사}{대상}` — 예 `authLogin` · `dictionaryListTerms` · `approvalsApprove` · `areasGetV2`. 약어도 한 단어처럼(`getHtml` · `userId`), 숫자는 단어 끝에. 문서 안에서 겹치지 않는다. 생성 타입 이름은 첫 글자만 대문자(`AuthLoginData`) | `operationId` |
| 요청 · 응답 스키마 | `components/schemas`에 PascalCase 이름. JSON 속성은 camelCase, id는 문자열, 날짜 · 시각은 ISO 8601 문자열, 없을 수 있는 값은 `null`을 형식에 넣는다(`["string","null"]`). 성공 응답(2xx)이 하나 이상 있어야 한다 | `requestBody` · `responses` · `components/schemas` |
| 권한 id | **`x-perm`** — 아래 넷 중 하나. 컨트롤러 가드 · 서비스 재검사가 쓰는 값과 같아야 한다(손으로 두 번 적지 말고 가드 메타데이터에서 내보낸다 — §4-1). `"@public"` · `"@session"`은 **허용 목록(§1-1-1)에 있는 operation만** | operation의 `x-perm` |
| 가능한 오류 코드 | **`x-errors`** — 이 operation이 돌려줄 수 있는 domain 오류 코드 목록(없으면 `[]`). 각 코드의 HTTP 상태(`ERRORS[code].status`) 칸이 `responses`에 있어야 한다(`403` · `4XX` · `default` 중 하나) | operation의 `x-errors` |
| 오류 응답 | 본문 `{ code, message, field?, detail? }` = `#/components/schemas/ApiError`. `code` = domain 오류 코드, `message` = §11.2 문구(“{동작}하지 않았습니다. {원인}. {다음 행동}”), `field` = 입력 검증의 칸 이름, `detail` = 화면이 쓰는 추가 값(개인정보 · 내부 경로 금지). 오류 응답의 예시(`example` · `examples.*.value`)마다 `code`가 **문자열로 있어야** 하고(없거나 `externalValue`만 있으면 위반), domain 코드 · `x-errors`에 있는 코드 · 응답 상태와 맞는 코드여야 한다 — 정확한 상태(`403`)는 같은 상태, 범위(`4XX` · `5XX`)는 같은 계열, `default`는 4xx · 5xx 코드. `examples`는 이름 → 예시 객체 표 | `responses.4xx/5xx` |
| 참조(`$ref`) | **문서 안 JSON 포인터(`#/…`)만**. 외부 파일 · URL · 앵커(`#이름`) · 순환 · 가리키는 곳이 없는 참조는 쓰지 않는다. 참조를 여러 단계 이어도 된다(검사가 끝까지 따라간다). **순환에는 재귀 구조도 든다** — 가리킨 곳의 하위(`properties` · `items` · `allOf`/`oneOf`/`anyOf` · `additionalProperties` 등)에서 다시 그 참조로 돌아오는 것(자기 자신을 품는 트리 노드 · 서로 참조하는 두 스키마). 트리는 부모 id를 가진 평평한 목록으로 적는다. Path Item `$ref`는 `#/components/pathItems/…`로 — 같은 자리에 operation을 함께 적지 않는다(연쇄의 **모든** Path Item — 시작 · 가운데 · 끝) | 어디든 |
| 403 | 권한 없음 = `FORBIDDEN`(“{역할}만 {동작}할 수 있습니다”), **범위 밖 대상도 404가 아닌 403** = `FORBIDDEN_SCOPE`(설계 §6 190줄). 권한이 바뀐 뒤 = `FORBIDDEN_STALE_PERMISSION` | `x-errors` · `responses.403` |
| 낙관적 잠금 | 있는 대상을 바꾸는 요청(PUT · PATCH · DELETE · 상태 전이 POST)은 **`If-Match` 필수 헤더**(`#/components/parameters/IfMatch`) = 읽을 때 받은 `rev`. 읽기 응답은 `ETag` 헤더(= rev)와 본문 `rev`를 함께 준다. 다르면 409 `CONFLICT_STALE_REVISION`, 빠지면 400 `VALIDATION_REQUIRED_INPUT`(`field: "If-Match"`) | `parameters` · `x-errors` |
| 재시도 한 번만 | 새로 만드는 POST(신청 · 등록 · 제출)는 **`Idempotency-Key` 필수 헤더**(`#/components/parameters/IdempotencyKey`, 128자 이하). 같은 키 다시 보내기 = 첫 응답 그대로, 같은 키에 다른 본문 = 409 `CONFLICT_DUPLICATE`. 키 보관 기간은 BE 설정값 | `parameters` · `x-errors` |
| 목록 | **커서 페이지** — 쿼리 `cursor`(앞 응답의 `nextCursor`, 첫 페이지는 비움) · `limit`(기본 50, 최대 200) + 정렬 · 필터 쿼리. 응답 `{ items: T[], nextCursor: string \| null }`(마지막 페이지면 null). 사전 검색은 23 §6-1(1,000건 캡 · 2글자 앞부분 일치) | `#/components/parameters/Cursor` · `Limit` |
| 실시간 | `GET /api/v1/events`(SSE, `text/event-stream`) 하나 — `x-perm: "@session"` | `paths` |

### 1-1. `x-perm` 값

| 값 | 뜻 | 예 |
|---|---|---|
| 권한 id 문자열 | PERMS의 그 권한이 있어야 한다(범위는 서비스가 `canUser`로 다시 판정) | `"dict.view"` |
| 권한 id 배열 | **그중 하나**가 있어야 한다 — 어느 것이 맞는지는 서비스가 대상 상태로 판정 | `["appr.da", "appr.biz", "appr.final"]`(결재 승인) |
| `"@public"` | 로그인 없이 부른다(**공개 표시** — 빠뜨린 것과 구분하려고 명시). **로그인 전 흐름만** — 세션이 없어서 부를 수밖에 없는 것(세션을 만들거나, 세션 없이 자기 계정을 되찾는 흐름). 사용자 · 공용 자원을 읽거나 바꾸지 않는다 | 로그인 · 비밀번호 찾기 · 재설정 |
| `"@session"` | 로그인만 있으면 된다(권한 id 없음). **자기 자신 대상만** — 요청한 사용자 자신의 세션 · 계정 · 알림 · 설정만 읽거나 바꾸고, 경로 · 쿼리 · 본문으로 다른 사용자나 자원의 id를 받지 않는다 | 내 정보 · 로그아웃 · 내 알림 · 실시간 구독(`/events` — 보낼 이벤트는 서비스가 그 사용자의 권한으로 거른다) |

- **예외 — 일회 서명 토큰 경로(렌더 입력 API, D-095 덧붙임)**: `GET /api/v1/exports/{id}/render-input?rt=`는 로그인 전 흐름이 아니지만 `"@public"`(`security []`)이다 — 세션 대신 일회 서명 토큰(HMAC { exportId, nonce, exp } · 120초 · running 행의 render_nonce 첫 사용 때 원자 소비)으로 그 산출물 작업 하나의 렌더 입력만 읽는 worker 전용 경로라서다. 같은 예외는 결정 기록 없이 더하지 않는다(허용 목록 `reason`에 결정 번호). 되돌리기: worker에 내부 서비스 계정 세션을 주고 `x-perm`을 `out.export`로.
- 두 조건에 맞지 않으면(다른 사용자 · 공용 자원을 읽거나 바꿈) 모두 **권한 id**를 적는다. ‘누구나 보는 화면’도 로그인 뒤면 권한 id(PERMS에 없으면 조정자에게 — 권한표 변경은 사람 승인).

#### 1-1-1. 공개 · 세션 전용 허용 목록 — `packages/api-client/contract/open-operations.json`

표시만 붙이면 권한 검사를 피할 수 있으므로, **`"@public"` · `"@session"`을 쓸 수 있는 operation을 계약 파일 하나에 적는다.**

```json
{ "operations": [ { "operationId": "authLogin", "method": "POST", "path": "/api/v1/auth/login", "perm": "@public", "reason": "로그인 전 흐름 — 로그인(아이디 · 비밀번호로 세션을 만든다)" } ] }
```

- 항목 = `operationId` · `method`(대문자 HTTP 메서드, 예 `POST`) · `path`(문서의 경로 키, `/`로 시작) · `perm`(`"@public"` · `"@session"`) · `reason`(이유 한 줄, 위 조건 중 무엇인지) — 다섯 모두 필수. operationId 순으로 적는다. 계약 담당만 바꾼다(`packages/*`).
- **문서의 공개 · 세션 표시 operation = 목록**(**operationId · 메서드 · 경로 · 표시 넷이 모두 같음**)이어야 `api:check`가 통과한다(§3 C10). 목록 밖 operation에 표시 → 위반, 목록과 표시가 다름 → 위반, 목록과 메서드 · 경로가 다름 → 위반(operationId · 표시는 그대로 두고 메서드 · 경로만 바꿔 공개 범위를 넓히는 통로를 막는다 — 메서드 · 경로를 바꾸면 목록도 바꾸고 ‘권한 영향 있음’), 목록에 있는데 `x-perm`이 권한 id → 위반(목록이 낡음), **목록에 있는데 문서에 없는 operation → 위반**.
  - 문서에 없는 항목을 경고가 아니라 위반으로 하는 근거: 지운 operation의 이름이 목록에 남아 있으면, 나중에 같은 이름으로 만든 operation이 **목록 변경(diff) 없이** 공개 표시를 달 수 있다. 목록이 바뀌어야만 공개 · 세션 operation이 늘어나게 하려는 것이므로 목록은 문서와 정확히 같아야 한다. 경고는 CI 출력에 묻힌다.
- **목록 변경 = 권한 영향 있음.** 이 파일을 바꾸는 작업은 완료 보고에 ‘권한 영향 있음 — 공개/세션 operation 추가 · 삭제 · 표시 · 메서드 · 경로 변경(operationId · 이유)’을 적는다. 리뷰와 권한 감사가 이 파일의 diff를 본다. (PERMS 권한표 변경과는 따로다 — `rbac-matrix` · `perm-matrix.json`은 바뀌지 않는다.)
- 지금 내용은 시험용 조각 기준(`authLogin` `@public` 하나)이다. T-P1-02c가 실제 문서(02b) 기준으로 바꾼다(§4-2). api-client 시험은 시험용 조각의 목록 [sample.open-operations.json](../../packages/api-client/test/fixtures/sample.open-operations.json)을 쓴다.

### 1-2. 계약 조각 예 (시험용 조각 [sample.openapi.json](../../packages/api-client/test/fixtures/sample.openapi.json)에서)

```json
"/api/v1/dictionary/terms": { "get": {
  "operationId": "dictionaryListTerms",
  "x-perm": "dict.view",
  "x-errors": ["AUTH_REQUIRED", "SESSION_EXPIRED", "FORBIDDEN", "VALIDATION_FORMAT"],
  "parameters": [{ "$ref": "#/components/parameters/Cursor" }, { "$ref": "#/components/parameters/Limit" }],
  "responses": { "200": { "…": "TermPage" }, "400": { "$ref": "#/components/responses/Error" },
                 "401": { "$ref": "#/components/responses/Error" }, "403": { "…": "ApiError + 예시 code FORBIDDEN" } } } }
```

## 2. `@neodb/api-client`

| 파일 | 내용 |
|---|---|
| `src/generated/types.gen.ts` · `index.ts` | **생성물** — 스키마 타입 · operation별 `{Id}Data`(요청: body · path · query · url) · `{Id}Responses`(상태 → 본문) · `{Id}Errors` |
| `src/generated/operations.gen.ts` | **생성물** — `OPERATIONS`(operationId → 메서드 · 주소 · `perm`(x-perm) · `errors`(x-errors)) + `OperationTypes`(타입 표). `satisfies`로 권한 id는 `PermId`, 오류 코드는 `ErrorCode`인지 **빌드 때** 다시 확인된다 |
| `src/fetch.ts` | 얇은 fetch 도우미(런타임 의존 없음) — `createApiClient({ baseUrl?, fetch?, headers? })` → `call(operationId, args)` · `request(method, url, opts)` |
| `src/contract-check.ts` | 계약 검사 순수 함수 `checkContract(doc, ctx)` — 하위 경로 `@neodb/api-client/contract-check` |
| `src/codegen.ts` · `src/cli/*` | 생성 · 검사 명령(§4) |
| `contract/open-operations.json` | **계약 파일** — 공개 · 세션 전용 operation 허용 목록(§1-1-1). `api:check` · `api:generate`가 읽는다. 바꾸면 ‘권한 영향 있음’ |

생성물 파일 머리에는 `// 생성물 — 손으로 고치지 않는다 …` 주석이 붙는다. 생성물은 **커밋한다**(T5가 `git diff`로 비교).

```ts
import { createApiClient } from '@neodb/api-client';
const api = createApiClient();                       // 같은 출처(nginx 뒤) — 세션 쿠키는 same-origin
const r = await api.call('dictionaryListTerms', { query: { limit: 50 } });
if (r.ok) show(r.data.items, r.data.nextCursor);     // r.etag = rev → 다음 변경 요청의 ifMatch
else toast(r.error.message);                          // r.error.code: ErrorCode(domain)로 좁혀져 있다
await api.call('approvalsApprove', { path: { id }, ifMatch: rev, idempotencyKey: crypto.randomUUID() });
```

- 오류 좁히기: 본문 `code`가 domain 코드이고 `message`가 문자열이면 그대로. 모르는 코드 · JSON이 아닌 본문(프록시 502 등) · 네트워크 실패(status 0)는 `SERVER_INTERNAL`(§11.2 문구) + `detail`에 받은 상태 · 코드를 남긴다. 사용자가 취소한 요청(AbortError)은 그대로 던진다.
- 지금 `apps/api`의 소문자 코드(`unauthenticated` 등)는 domain 코드가 아니라 `SERVER_INTERNAL`로 좁혀진다 — BE가 domain 코드로 옮기면 사라진다(errors.ts 머리 주석).

## 3. 계약 검사 — `npm run api:check`

`checkContract`가 보는 것(어기면 종료 코드 1 + `어느 operation: 무엇` 한국어 줄):

| # | 규칙 |
|---|---|
| C1 | 문서가 JSON 객체이고 `openapi`가 `3.1.x` |
| C2 | operation이 하나 이상(빈 문서 거부) |
| C3 | 경로가 `/api/v1/`로 시작 |
| C4 | `operationId`가 있고 · 이름 규칙(§1)에 맞고 · 겹치지 않음 |
| C5 | `x-perm`이 있고 · PERMS의 권한 id(또는 그 배열, 빈 배열 불가) · `"@public"` · `"@session"` 중 하나 |
| C6 | `x-errors`가 있고(문자열 배열) · 모든 코드가 domain 오류 코드 |
| C7 | `x-errors` 각 코드의 HTTP 상태 칸이 `responses`에 있음(정확한 값 · `4XX` · `default`) |
| C8 | 성공 응답(2xx)이 하나 이상 |
| C9 | 오류 응답(`4xx` · `5xx` · `4XX` · `5XX` · `default`)의 예시(`example` · `examples.*.value`)마다 `code` 문자열이 있고 · domain 코드 · 상태와 맞음(정확한 상태 = 같음, 범위 = 같은 계열, `default` = 4xx/5xx) · `x-errors`에 있음. `examples`는 이름 → 예시 표. 응답 · media · 예시 `$ref`는 끝까지 따라간다 |
| C10 | `"@public"` · `"@session"` operation = 허용 목록(§1-1-1) — operationId · 메서드 · 경로 · 표시 넷이 모두 같아야 한다. 목록 밖 표시 · 표시 다름 · 메서드 · 경로 다름 · 목록에 있는데 권한 id · 목록에 있는데 문서에 없음은 위반. 목록 파일 모양(`{ operations: [{ operationId, method, path, perm, reason }] }` · 이름 규칙 · 메서드는 대문자 HTTP 메서드 · 경로는 `/`로 시작 · 이유 비지 않음 · 겹침 없음)도 본다 |
| C11 | 문서의 모든 `$ref`가 문서 안 JSON 포인터(`#/…`)이고 끝까지 풀린다 — 문서 밖(외부 파일 · URL) · 포인터 아님(`#이름`) · 가리키는 곳 없음 · 순환 · 문자열 아님은 위반(위치 `참조 #/…`). 순환 = 참조 연쇄가 도는 것 + 가리킨 곳의 **하위를 거쳐** 그 참조로 돌아오는 것(재귀 스키마 — 방문 중인 경로를 추적해 순환을 닫는 자리에서 알리고, 검사는 자리마다 한 번만 방문해 끝난다). 글자 그대로의 데이터(`example` · `examples` 배열 · 예시 `value` · `default` · `const` · `enum` · `x-` 확장) 안의 `$ref`는 참조로 보지 않는다 |
| C12 | Path Item `$ref`를 끝까지 풀어 그 operation도 C3 ~ C10으로 검사 · 생성한다. Path Item · 응답은 객체(참조가 가리킨 값 포함) · `$ref`가 있는 Path Item에 operation을 함께 적지 않음 — 연쇄의 모든 자리(시작 = 위치 `경로 …`, 가운데 · 끝 = `참조 #/…`)와 경로가 참조하지 않는 `components.pathItems` 항목까지. 함께 적은 operation도 C3 ~ C10 검사에 넣는다(숨기지 못하게) |
| C13 | **지원 전**: 문서에 `webhooks`(비어 있어도) · operation 안에 `callbacks`(`$ref`로 가리킨 것 포함)가 있으면 위반 — 그 안의 operation은 C3 ~ C12 검사 · 생성 대상이 아니라 검사를 거치지 않은 operation 통로가 된다. 지원할 때 검사 · 생성 범위와 함께 이 규칙을 바꾼다 |

종료 코드: 0 통과 · 1 계약 위반(허용 목록 모양 위반 포함) · 2 쓰는 법 · 문서 · 허용 목록 파일이 없음 · JSON 아님. `api:generate`도 먼저 이 검사를 돌려 **위반이 있으면 생성하지 않는다**.

## 4. 명령 · 파일

| 명령 | 하는 일 |
|---|---|
| `npm run api:check -- [문서]` | `tsc -b packages/api-client` 뒤 계약 검사(허용 목록 `packages/api-client/contract/open-operations.json`과 함께) |
| `npm run api:generate -- [문서]` | 검사 → `packages/api-client/src/generated/`를 비우고 새로 만든다 |

- **기본 입력**(인자를 비우면): `apps/api/openapi/openapi.json` — T-P1-02b가 이 경로에 내보낸다. 상대 경로 인자는 npm을 부른 폴더 기준.
- 시험용 조각: `packages/api-client/test/fixtures/sample.openapi.json`(로그인 · 목록). 지금 커밋된 생성물은 이 조각에서 만든 것 — 02c가 실제 문서로 바꾼다.
- 생성물이 빌드를 깨면(`tsc -b`가 생성물 오류로 멈춤) `git checkout packages/api-client/src/generated`로 되돌리고 문서를 고친 뒤 다시 생성한다.

### 4-1. T-P1-02b(BE)가 이어받을 것
- `apps/api`에서 `@nestjs/swagger`(12.x, 설계 386줄)로 **OpenAPI 3.1** 문서를 만들어 `apps/api/openapi/openapi.json`에 쓴다(JSON, 2칸 들여쓰기, 끝 줄바꿈 — 같은 코드면 같은 글자). 내보내기 명령은 BE가 정해 보고(예 `npm run openapi:export -w @neodb/api`).
- `operationIdFactory`로 §1 이름 규칙(`{모듈}{동사}{대상}`)을 만든다. 로그인은 **`authLogin`**(api-client 시험이 쓴다).
- `x-perm`은 권한 가드 메타데이터에서, `x-errors`는 핸들러에 붙인 오류 코드 목록에서 **자동으로** 붙인다(손으로 두 번 적지 않게). 오류 응답은 `ApiError` 스키마를 참조한다. `/healthz` · `/readyz`는 문서에서 뺀다. 참조는 문서 안(`#/…`)만(§1 참조 행).
- **x-perm 대조(02b 완료 기준 — 손으로 적지 않음)**:
  1. 문서 내보내기에서 `x-perm`을 쓰는 곳은 **가드가 읽는 메타데이터(권한 id · 공개 · 세션 표시)를 옮기는 한 곳뿐**이다. 핸들러 · 컨트롤러에 `x-perm` 값을 따로 적지 않는다(`@ApiExtension('x-perm', …)` 직접 쓰기 금지).
  2. BE 시험 하나가 앱의 모든 라우트에서 가드 메타데이터를 모으고(가드와 같은 읽기 함수), 내보낸 `apps/api/openapi/openapi.json`의 같은 operation(메서드 + 경로)의 `x-perm`과 **하나하나** 비교한다 — 값이 다른 operation 0 · 문서에 없는 라우트 0 · 라우트가 없는 operation 0(권한 id 배열은 순서 무시). 이 시험이 가드와 문서가 같은 값을 본다는 증거다.
  3. 공개 · 세션 표시가 붙은 라우트는 §1-1 조건(로그인 전 흐름 · 자기 자신 대상)에 맞아야 한다. 허용 목록(§1-1-1)에 없는 것이 있으면 BE는 목록을 고치지 않고(계약 파일) 그 operation(operationId · 메서드 · 경로 · 표시 · 이유)을 보고 → 조정자가 계약 담당에게 목록 변경을 맡긴다(‘권한 영향 있음’).
- 완료 확인: 2의 대조 시험 통과 + `npm run api:check`(기본 입력) 종료 코드 0(목록 변경을 기다리는 동안은 남은 위반이 3의 허용 목록 항목뿐임을 보고).

### 4-2. T-P1-02c(계약)가 이어받을 것 — 완료(2026-12-03)
- 02b 문서로 `npm run api:check` → `npm run api:generate` → 생성물 커밋(operation 5개 — `auditListEvents` · `authLogin` · `authLogout` · `authGetMe` · `authChangePassword`), `tsc -b` 타입 오류 0.
- **`npm run api:verify`**(T5) = `api:export` → `api:generate` → `git diff --exit-code -- apps/api/openapi packages/api-client`. **`ci`에 잇는다** — `build` 바로 뒤(`build && api:verify && lint && test && test:integration`): 몇 초 걸리는 검사라 오래 걸리는 시험 앞에서 문서 · 생성물 낡음을 먼저 잡고, `build`가 만든 출력을 다시 쓴다. Windows `core.autocrlf=true` 체크아웃에서도 git이 줄바꿈을 맞춰 비교해 거짓 실패가 없다(내보내기 · 생성은 LF로 쓴다). 새로 생긴 추적 안 된 파일은 `git diff`가 보지 않는다.
- 시험용 조각 · 시험(`packages/api-client/test`)은 그대로 둔다(생성기 · 검사 회귀용). 실제 문서 대조는 `test/real-contract.test.ts` — 허용 목록 = 문서의 공개 · 세션 operation · 생성물 = 문서 · 생성 타입(`authLogin` 본문 `{ id, password }` · 응답 `LoginResult` — 조각의 `loginId`는 실제 문서에 없다).
- 허용 목록 `contract/open-operations.json`을 02b 문서 기준으로 바꿨다 — `authLogin`(@public) + `authChangePassword` · `authGetMe` · `authLogout`(@session, 자기 자신 대상: 경로 · 쿼리 값 없음, 핸들러는 세션 사용자 · 세션 쿠키만 본다). 권한 영향 있음(PERMS · `rbac-matrix` · `perm-matrix.json`은 그대로).

### 4-3. 알림 · 실시간(SSE) · 결재 집계 — 조각 `notify.openapi.json`(T-P3-701)

| operation | 경로 | 표시 | 핵심 규칙 |
|---|---|---|---|
| `notifyList` | `GET /api/v1/notifications` | @session | 최신순 · 칩 · 커서 · 안 읽음 수. 줄마다 지금 권한으로 다시 판정(`canSeeNotifyTarget`) |
| `notifyMarkRead` | `POST /api/v1/notifications/read` | @session | `{ ids }` 또는 `{ all, upTo }` — 남의 id는 조용히 건너뜀. 경로에 id를 넣지 않는다(§1-1 @session 조건) |
| `notifyGetPrefs` · `notifySetPrefs` | `GET · PUT /api/v1/notify-prefs` | @session | 끈 종류만 저장 · If-Match(저장한 적 없으면 `"0"`). 결재 요청은 끌 수 없음 |
| `eventsSubscribe` | `GET /api/v1/events` | @session | SSE 하나 — `ready · notification · read · changed · bye` |
| `approvalsGetStats` | `GET /api/v1/approval-stats` | appr.da · appr.final · settings | 집계(MD-37) — 호출자가 볼 수 있는 문서만(설계 §13.2) |

- **흐름**: 업무 트랜잭션이 outbox에 쓴다(`writeOutbox`) → worker가 받는 사람 · 열람 · 설정으로 거른 행을 넣는다(rules `apprNotices` 등 → `finishNotices` → db `writeNotifications`) → 커밋 때 `pg_notify neodb_notify` → api 프로세스가 행을 다시 읽어 그 사람의 SSE 연결로. 같은 outbox 행이 두 번 전달돼도 (받는 사람 · 업무 키) 고유 색인이 한 번으로 만든다.
- **토픽 · 업무 키**(domain `notifyOutbox`): `appr.notify`(`appr:<문서>:<rev>:notify` — 기존 그대로) · `model.work`(`work:<영역>:<버전>:<작성 상태 rev>`) · `model.restore_all`(`restore-all:<변경 묶음>`) · `job.done`(`job:<종류>:<id>:<실행 번호>`).
- **SSE 세션**: 닫힘 코드가 없으므로 `bye` 이벤트(`{ code, reconnect }`)로 이유를 알리고 닫는다. 회수 신호(`iam_sess_rev`) · 60초마다 · 보내기 직전에 세션을 다시 본다. 하트비트는 유휴 시간을 늘리지 않는다. 화면은 **`ready`를 받을 때마다**(처음 · 다시 붙음 · 서버 LISTEN 복구) 알림 · 결재함 · 작성 상태 · 모델 잠금을 다시 읽는다(domain `SSE_REFETCH`) — `changed`는 다시 보내지 않는다. 자세한 것은 조각의 `x-sse`.

### 4-4. 모델 · 판정 보강 · 전체 검색 — 조각 `model-p3.openapi.json` · `search.openapi.json`(T-P3-011)

| operation | 경로 | 표시 | 핵심 규칙 |
|---|---|---|---|
| `modelVersionsPurgeTrash` | `POST …/versions/{ver}/trash/purge` | model.edit | 완전히 지우기 — 화면이 본 항목 키 전부(`itemKeys` — domain `trashItemKey`, 속성은 소속 엔터티 id 포함)가 지금 묶음과 같을 때만. 다르면 409(`changed` · `gone`)로 아무것도 지우지 않음. Idempotency-Key — 같은 본문은 첫 결과, 다른 본문은 409 `CONFLICT_DUPLICATE`(근거 = 감사 after `fp`, rules `trashPurgeReplay`) |
| `modelVersionsGetPhysBasis` · `modelVersionsReflectPhys` | `GET · POST …/versions/{ver}/phys-basis` | model.view · model.edit | 물리 반영 기준 읽기 · [물리에 반영] · 실행 취소(`undoTo`). `expectHash`로 그사이 바뀜 확인 |
| `modelVersionsGetDictLinks` | `GET …/versions/{ver}/dict-links` | model.view | 사전에서 삭제된 용어 이름 · 엔터티 용어 물리명(화면의 연결 끊김 · 준수율) |
| `modelVersionsListPeople` | `GET …/versions/{ver}/people` | model.view | 지운 사람 · 작업자 이름. id를 받지 않는다 |
| `searchGlobal` | `GET /api/v1/search` | model.view | 결재 문서 5 · 모델 8, 묶음 하나는 커서로 다음 쪽. 볼 수 있는 문서 · 영역만(쪽 제한 · `nextCursor` 계산 전에 거른다) |

- **구현 전까지**: 두 조각은 서버 문서(`openapi.json`)에 아직 없다 — 앱 대조 시험이 읽지 않는 새 파일이라 011만 병합해도 시험이 그대로다. 014가 앱 문서 · `api:export` · `api:generate`까지 한다. 이미 있는 응답에 더할 칸은 조각의 `x-adds-to`(표준 맞추기 행 · 머리, 시스템 `editorCount`) — 014가 그 조각과 앱 문서에 함께 옮긴다.
- **문서를 고치는 둘**(완전히 지우기 · 물리에 반영)은 collab 내부 RPC(domain `COLLAB_EDIT_RPC_PATHS`)로 한다 — 형 · 파서는 `collab-edit.ts`.
- **연결 끊김**: 삭제가 승인된 용어도 사전 행은 폐기(retired)로 남으므로 사전 상태만으로 ‘사용 중지’와 가를 수 없다. db `readJudgeDictRows`(반영된 삭제 항목까지 읽음) → rules `judgeDictOf` → `goneTermNames` 하나로 판정한다. 준수율은 작업본에만 준다(확정본 · 제출 사본은 당시 표준).

### 4-5. 후보 큐 · 공표 차수 · 영구 삭제 · 재진단 — 조각 `candidates.openapi.json` · `dict-publish.openapi.json`(T-P3-201)

| operation | 경로 | 표시 | 핵심 규칙 |
|---|---|---|---|
| `candidatesList` · `candidatesGet` | `GET /api/v1/candidates` · `/{id}` | dict.view | 기본은 대기. `counts` = 상태별 수, `area` = 그 업무 영역에서 나온 후보 |
| `candidatesRegister` | `POST /api/v1/candidates` | dict.request | 한 번에 100건까지. 같은 이름이면 발생 위치만 더한다. 위치의 영역마다 model.edit 재확인. Idempotency-Key |
| `candidatesLink` · `Reject` · `Guide` · `Reopen` | `POST …/{id}/link · reject · guide · reopen` | cand.decide | If-Match = rev. 대기에서만(다시 열기는 닫힌 것만) |
| `publicationsGetState` · `List` · `Get` | `GET /api/v1/publication-state` · `/publications` · `/publications/{round}` | dict.view | 지금 차수 · 미공표 요약 · 차수에 고정된 변경 |
| `publicationsCreate` | `POST /api/v1/publications` | dict.publish | If-Match = 차수 · `targetHash` = 확인한 대상 · Idempotency-Key. 409 `round · targets · empty` |
| `dictionaryCheckPurge` · `dictionaryPurge` | `GET · POST /api/v1/dictionary/{kind}/{id}/purge` | dict.purge | 이름 확인 + 사유. 409 `not_archived · pending · referenced` |
| `dictionaryListPurged` | `GET /api/v1/dictionary/purge-log` | dict.purge · audit.view | 영구 삭제 로그 |
| `dictionaryGetRelated` · `dictionaryRediagnose` | `GET …/related` · `POST …/rediagnose` | dict.view | 연관 항목 · 재검토 사유 |
| `dictionaryExportChanges` | `GET /api/v1/dictionary/changes/export` | dict.view | CSV + 감사 |

- **구현 전까지**: 두 조각은 서버 문서에 아직 없다(§4-4와 같은 방식). 이미 있는 요청 · 응답에 더할 칸은 `x-adds-to`(신청 `candLinks`, 변경 내역 `publishRows · page · focus · use`, 사전 항목 `life`) — 202가 그 조각과 앱 문서에 함께 옮긴다.
- **후보 상태는 저장하지 않는다**: DA가 닫은 처리(`closed`)와 연결된 결재 문서 항목의 단계에서 rules `candState`가 계산한다. 채택 = 사전 신청(`approvalsCreate` + `candLinks`)이라 결재 흐름이 하나다. `candLinks`가 있으면 서버가 cand.decide를 다시 검사한다(403 — rules `candLinksAllowed`). 모델러의 `?cand=` 신청은 연결 없이 낸다(D-109). 후보 변화는 판정 세대를 올리지 않는다. 범위 밖 발생 위치는 이름만, 볼 수 없는 신청은 번호 · 항목 키를 싣지 않는다.
- **공표는 고정된다**: 차수는 1부터 빈틈없이 오르고, 고치기 · 지우기 · 나중에 끼워 넣기 · 빈 공표를 DB 트리거가 막는다(0029). 되돌리지 않고 다음 공표로만 갱신한다. 기관 항목의 제정차수만 바꾸고 판정 세대는 올리지 않는다.
- **삭제 보관**은 사전 상태 값이 아니라 ‘폐기 행 + 반영된 삭제 항목’이다(rules `dictLifeOf` — §4-4 연결 끊김과 같은 원천). 영구 삭제한 id는 다시 쓰지 못한다(DB 트리거) — 새 id를 뽑을 때 `dict.purge_log`의 번호까지 센다. 영구 삭제는 결재 반영과 같은 순서로 사전 업무 잠금(권고 잠금 → 사전 행 FOR UPDATE)을 잡은 뒤 참조를 센다.
- **알림**은 새 outbox 토픽 없이 업무 트랜잭션에서 바로 쓴다(rules `cand…Notices` · `dictPublishedNotices` → `finishNotices` → db `writeNotifications`).
- **재진단**은 `dict.applied` 본문의 `rediag`(바뀐 항목)로 worker가 다시 계산해 `dict.item_diags`에 둔다. 입력과 세대를 같은 스냅샷에서 읽고(db `readRediagInput`), 대상이 있고 세대가 그대로일 때만 저장한다(`saveItemDiag`).

### 4-6. 검수 기준(정책 판) · 도메인 그룹 · 분류 — 조각 `rules.openapi.json` · `domain-groups.openapi.json`(T-P3-301)

| operation | 경로 | 표시 | 핵심 규칙 |
|---|---|---|---|
| `rulePolicyGet` · `ListVersions` · `GetVersion` | `GET /api/v1/rule-policy` · `/versions` · `/versions/{ver}` | dict.view | 지금 판(ETag = 판) · 변경 이력 · 옛 판 본문. 저장한 적이 없으면 판 3 = 기본값 |
| `rulePolicyStartImpact` · `GetImpact` | `POST /rule-policy/impacts` · `GET …/{id}` | rules.edit | 저장 전 영향 — worker 작업(202 → 폴링) |
| `rulePolicySave` | `PUT /rule-policy` | rules.edit | If-Match = 판, `impactId` 필수. 409 `conflicts · same · impact · ack` |
| `rulePolicyListProposals` · `Propose` | `GET · POST /rule-policy/proposals` | dict.view | 기준 변경 제안(결재 문서 아님). 남의 제안은 rules.edit만 본다 |
| `rulePolicyDecideProposal` | `POST /rule-policy/proposals/{id}/decide` | rules.edit | 반영 · 거절 표시만 한다(규칙은 따로 저장) |
| `domainGroupsList` · `Get` · `domainClassesGet` | `GET /domain-groups` · `/{id}` · `/domain-classes/{id}` | dict.view | 그룹 · 분류 전부 · 상세 · 변경 기록 |
| `domainGroupsCreate` · `Update` · `SetStatus` | `POST` · `PATCH /{id}` · `POST /{id}/status` | dict.group | 결재 없이 바로. 사유 필수. 409 `common · name_locked · in_use · pending · same` |

- **구현 전까지**: 두 조각은 서버 문서에 아직 없다(§4-4와 같은 방식). 분류의 추가 · 변경 · 사용 중지는 새 operation이 아니라 사전 신청(`approvalsCreate`)의 항목 종류 `class`다(`x-adds-to` — ApprovalClassItem). 사용 중지 항목은 사유가 필수다(`appr.doc_items.why`).
- **기본값은 시드하지 않는다**: `policy.rule_policies`에 행이 없으면 판 3 = `defaultPolicyBody()`. 지금까지 실제로 검사한 기록(`check_ver`)이 3이라 그대로 맞고, 첫 저장이 판 4다. `check_ver`의 다른 값은 판이 아니다: **null = 기록 없음**(0022 전의 사전 신청 · 이전 판 스냅샷 · 모델 문서의 `documents.check_ver`), **0 = 아직 검증하지 않음**(엑셀 묶음의 기본값). 둘은 기본 정책으로 바꿔 읽지 않는다. 그래서 **판 3의 내용은 바꾸지 않는다**(본문 지문을 시험이 고정) — 기본값을 바꾸려면 새 판을 저장한다.
- **판은 고정된다**: 고치기 · 지우기 · 번호 건너뛰기를 DB 트리거가 막는다(0030). 검사 기록이 판을 가리키는 자리는 이미 있다 — `appr.documents.check_ver`(사전 신청) · `model.snapshots.check_ver`(모델 사본) · `intake.dict_batches.check_ver`(엑셀 검증). 새 열을 더하지 않았다.
- **재판정**: 판을 넣으면 트리거가 판정 세대 `policy`를 올리고 전체(`*`)를 바뀐 참조로 적는다(0013 `judge_touch` 재사용). 정책 판은 판정 입력 지문(rules `judgeInputSigs`)에 **넣지 않는다** — 지문은 문서 칸만, 문서 밖 입력은 세대가 맡는다. `JUDGE_RULES_VER`도 올리지 않는다(판정 코드가 바뀔 때만). 판정하는 쪽은 정책과 세대를 같은 스냅샷에서 읽는다.
- **영향 미리보기가 작업인 까닭**: 사전 3만 건을 두 기준으로, 모든 모델의 속성 이름과 설명까지 판정한다(설명은 투영에 없어 모델 문서를 열어야 한다). 요청 안에서 돌리면 그동안 API가 다른 요청을 받지 못한다.

### 4-7. 데이터 타입 · 타입 추가 요청 — 조각 `datatypes.openapi.json`(T-P3-401)

| operation | 경로 | 표시 | 핵심 규칙 |
|---|---|---|---|
| `typesList` · `typesGet` · `typesListLog` | `GET /api/v1/types` · `/types/{ab}` · `/type-log` | dict.view | 목록(사용 중지 포함) · 상세(시스템별 물리 타입 · 쓰는 곳 · 변경 기록) · 변경 이력 |
| `typesCreate` · `typesUpdate` | `POST /types` · `PUT /types/{ab}` | type.std · type.add | 결재 없이 바로. 종류 · 범위는 바꿀 수 없다. 409 `in_use_ab · in_use_arg · retired · request_*` |
| `typesMove` · `typesPromote` | `POST /types/{ab}/move` · `/promote` | type.std · type.add / type.std | 새 축약명 + 도메인 이름 바꾸기 + 옛 타입 사용 중지 |
| `typesSetStatus` | `POST /types/{ab}/status` | type.std · type.add | 쓰는 곳이 있으면 사용 중지 막음(409 `in_use`) |
| `typesPreviewImpact` | `POST /type-impacts` | type.std · type.add | 저장 전 영향 — 쓰지 않는다 |
| `typeRequestsList` · `Create` · `Reject` · `Withdraw` | `/type-requests` · `/{id}/reject` · `/{id}/withdraw` | type.request · type.add | 등록으로 닫는 것은 `typesCreate`의 `requestId` |

- **구현 전까지**: 서버 문서에 아직 없다(§4-4와 같은 방식). 시스템별 매핑 읽기 · 저장은 이미 있는 `typesGetSystemMap` · `typesUpdateSystemMap`(catalog 조각)이다 — 다시 만들지 않았다.
- **시스템 전용 타입의 권한(R-27)**: PERMS의 `type.std` · `type.add`는 기관 범위라 가드만으로는 담당 밖 시스템의 타입도 고칠 수 있다. 서비스가 rules `typeDenyCode`(등록 = 본문의 범위, 나머지 = **저장된** 범위) · `typeRequestDenyCode` · `typeRequestHandleDenyCode`(요청한 시스템)로 다시 본다 → 403 `FORBIDDEN_SCOPE`. PERMS는 그대로다.
- **쓰는 곳은 볼 수 있는 것만 센다(R-28)**: 이름도 건수도 조회 범위 밖은 싣지 않고 `partial`(‘열람 범위 밖은 세지 않았습니다’)만 준다. `partial`은 계정의 조회 범위로만 정한다 — 실제로 빠진 것이 있는지로 정하면 그 값이 존재를 알린다. 예외: 사용 중지 · 축약명 변경을 막는 서버 판정은 **모두** 세야 한다(막지 않으면 남의 모델이 깨진다). 그때 409는 이유만 주고 수는 싣지 않는다. 남의 시스템 전용 도메인(`dict.domains.target_system`)도 이름 · 건수에서 뺀다(rules `typeVisibleDomains` — 미리보기의 바뀌는 이름 · 겹치는 이름까지).
- **옮긴 축약명은 문서를 고치지 않고 이어 읽는다**: 확정 사본은 불변이라 속성의 옛 축약명을 바꿀 수 없다. 옛 타입에 `moved_to`를 남기고 rules `logicalTypeOf`가 새 타입으로 잇는다(DDL은 이미 이것을 쓴다). 타입을 축약명으로 찾는 다른 곳도 같은 함수를 쓴다. **쓰는 곳을 셀 때도** 옛 축약명을 쓰는 곳은 새 타입의 것이다 — 그러지 않으면 새 타입의 사용 중지가 풀린다(화면 `typeUsageOf` · 서버의 막는 판정 모두).
- **요청을 닫는 등록**: `typesCreate`에 `requestId`를 실으면 `requestRev`도 필수다. 타입을 만드는 트랜잭션에서 요청 행을 잠그고 견줘, 다르면 409 `CONFLICT_STALE_REVISION`(아무것도 만들지 않음), 이미 끝났으면 `request_closed`.
- **타입 규칙 판**: `types.type_log`의 가장 큰 `ver`(행이 없으면 1). 매핑 저장도 판을 올린다 — 산출물에 적은 판이 같으면 결과도 같아야 한다(설계 §13.7). 빈틈 · 고치기 · 지우기는 트리거가 막는다(0031).
- **알림**: 종류 `dict`를 그대로 쓰고 새 outbox 토픽은 없다 — 요청 트랜잭션에서 `finishNotices` · `writeNotifications`로 바로 쓴다(후보 큐와 같은 길, 업무 키 `type-req:<id>:<rev>`).

### 4-8. 개인정보 보호조치 — 더할 칸(T-P3-801 · D-111)

새 operation은 없다. 이미 있는 요청 · 응답에 더할 칸을 `rules.openapi.json` 끝에 `x-adds-to`로 적었고(operation 없는 조각은 계약 검사가 받지 않는다), 804가 그 조각과 앱 문서에 함께 옮긴다(앱 대조 시험이 두 쪽이 같은지 본다). 옛 칸(`personal` · `encrypted` · `encryptMethod` · `protectLevel`)은 그대로 두고 새 칸은 모두 선택이다.

| 더할 곳 | 더할 것 |
|---|---|
| `dict` DictSecurity | `privacyKind`(none · general · unique · sensitive) · `privacyBasis` |
| `approvals` DictAfterDomain | 같은 두 칸 — 신청 · 표 등록. rules `securityAfter`가 새 칸과 옛 칸을 같이 만들고, 옛 글은 `readSecurityText`로 읽는다 |
| `dict-changes` DictCheckItem | `privacyKind` · `encrypted` — 도메인 신청 검사(f `security` · rule `privacy.enc`) |
| `rules` PolicyBody · `dict-check-context` | `modelInput.privacyEnc`(막음 · 경고 · 끔, 없으면 경고) |
| `model-versions` ModelCheckItem | 코드 `privEnc` · `privDirect`(묶음 std) |
| `outputs` ExportKind | 개인정보 구분 · 암호화 · 출처 열 설명 |

- **속성 직접 지정**: model-doc 속성의 선택 칸 `sec`에 값 하나(JSON `{ kind, enc, basis, why }` — domain `AttrSecurity`)로 둔다. 칸이 없으면 도메인 상속. 화면은 rules `attrSecurityEdit`로 검사(더 강하게만 · 사유 필수)하고 결과가 null이면 칸을 지운다. 도메인보다 약한 값이 남아 있어도 최종 값은 낮아지지 않는다(rules `finalSecurity`).
- **개인정보 컬럼은 한 함수로 센다**: rules `privacyColumns`(API의 `pii_cols` · 산출물 사유 판단, worker의 목록 · 정의서). 사전 도메인 행은 `domainSecurityLookup`에 넘긴다. **암호화 표시만 있는 속성(옛 ‘암호화 대상’)은 개인정보 컬럼이 아니다** — 구분이 ‘없음’이라 `pii_cols` · 사유 판단에 들어가지 않는다. 그 속성의 도메인이 개인정보면 도메인 값으로 센다.
- **직접 지정의 사유**: 새로 쓰거나 고치는 값은 필수(`attrSecurityEdit`)이고 새 꼴에 사유가 없으면 `privDirect`가 막는다. 사유를 적을 곳이 없던 예전 꼴(`sec` 글자 · true)은 막지 않고 경고한다. 사유 · 근거 500자는 코드 포인트로 센다.
- **모델 검증**은 호출자가 `opts.privacy`(도메인 보안 값)를 넘길 때만 개인정보를 본다 — 화면 · 신청 재검사 · 승인 재검사가 모두 넘겨야 같은 결과가 나온다.
- **판 3은 그대로다**: `privacyEnc`는 기본 본문에 넣지 않았다(§4-6 — 지문 고정). 시드도 하지 않는다.
- **옛 서버와 섞여도 된다**: `personal` · `protect_level`만 쓰면 DB 트리거(0032 `domains_privacy_sync`)가 구분을 맞춘다. 보호등급은 뜻하는 구분이 실제로 바뀔 때만 따라간다. 개인정보를 켠 채 다시 저장해도 고유식별 · 민감은 남는다.

### 4-9. 표준코드 · 컬럼 코드 그룹 · 왕복 확인 — 조각 `codes.openapi.json`(T-P3-901)

목록 · 상세 · 신청은 새로 만들지 않는다 — 목록 `dictionarySearchItems?kind=code`, 상세 · 코드값 · 연결 용어 · 쓰는 모델 컬럼 `dictionaryGetItem`(`code.values` · `relations.terms` · `usages`), 신청 `approvalsCreate`(kind code). 조각에는 새 operation 둘과 더할 칸(`x-adds-to` — 902가 앱 문서로 옮긴다)만 있다.

| operation | 권한 | 하는 일 |
|---|---|---|
| `dictionaryListCodeGroups` GET `/dictionary/code-groups` | dict.view | 컬럼에 연결할 코드 그룹 후보 — 같은 도메인 먼저(rules `codeGroupCandidates`) |
| `dictBatchesVerify` POST `/dict-batches/{id}/verify` | dict.request(자기 묶음) | 반영본 확인 — `{ total, diff, rows, batch }`, 다름 0이면 `roundTripAt`(rules `dictBatchVerify`). 사전 · rev를 바꾸지 않아 If-Match 없음 |

- **코드 규격(MD-30 · 0033)**: 도메인 또는 자체 규격(`ownType` · `ownLength`). 둘 다 있거나 반쪽이면 막음, 신규인데 둘 다 없으면 경고(`code.spec`). 변경에서 도메인을 고르면 두 칸을 null로 함께 보낸다(DB 제약 `codes_own_ck`).
- **코드값(MD-31)**: 목록 전체를 보낸다. 검사는 rules `codeValueProblems` 한 곳(중복 · 길이 · 허용값 · 빈 값 · 이름 · 상위 값 · 순환) — 화면 · 신청 · 반영 재검사의 `checkItem`이 부른다. 읽기 `codeValuesFrom`(미사용 = `status: retired`), 줄 입력 `parseCodeLines` · `formatCodeLines`, 전후 `codeValuesDiff`. 줄로 고칠 때는 `parseCodeLines`에 **고치기 전 목록을 넘긴다** — 줄에 없는 상위 값 · 유효기간을 지킨다. 엑셀 일괄(`classifyDictRow`)도 같은 규격 · 같은 함수를 쓴다(호출자가 `DictCodeMeta`에 `dataType` · `allowed` · `ownType` · `ownLength`를 싣는다).
- **왕복 확인**: 견주는 것은 실제로 신청해 반영된 제출 행(rules `dictVerifySent`)이 낸 칸뿐이다. 문서의 `after`는 병합한 값이라 쓰지 않는다. 나중 신청이 바꾼 값은 다름으로 센다.
- **공통표준 코드값 보완(BH-std-common-014)**: 항목의 모양은 지금 신청과 같다 — `{ kind: code, op: change, itemId, itemVer, after: { values } }`. 화면 검사는 `codeSupplementProblems`(‘값 : 이름’ 줄은 `parseCodeLines(글, ':')`). 공통 항목을 담는 **공통표준 신청 문서**는 601이 정한다 — 그때까지 `approvalsCreate`는 공통 항목을 막는다(지금 그대로).
- **컬럼 코드 그룹(MD-32)**: model-doc 속성의 선택 칸 `codeId`(글자 하나 = 코드 id). 칸이 없으면 연결 없음, 지울 때는 칸을 지운다(domain `attrCodeIdOf`). 모델 검증은 호출자가 `opts.codes`를 넘길 때만 본다 — `codeDom`(도메인 다름) · `codeGone`(없음 · 사용 중지). 컬럼에 용어가 연결돼 있으면 컬럼의 `dom`이 아니라 **그 용어의 지금 도메인**(`opts.codes.term`)을 견준다. 등급은 검수 기준 `modelInput.codeGroup`(없으면 경고). 자체 규격 코드 · 도메인 없는 컬럼은 견주지 않는다.

### 4-10. 용어 자동분석 · 공통표준 새 판 · 복합어 경고 — 조각 `term-analysis.openapi.json` · `common-editions.openapi.json`(T-P3-601)

| operation | 권한 | 하는 일 |
|---|---|---|
| `termAnalysisRun` POST `/areas/{areaId}/versions/{ver}/term-analysis` | model.view | 분해 · 점수 · 제안(저장하지 않음). 조각을 고치면 `chosen` · `options.newWords`로 다시 부른다 |
| `termDraftGet` · `Save` · `Delete` `/areas/{areaId}/term-draft` | model.view | 저장한 분석 — 자기 것만. 볼 수 없게 된 영역의 것은 읽을 때 지우고 403. **GET은 저장한 분석이 없으면 204(본문 없음)** — 404가 아니다(T-P3-054 · F-1240) |
| `commonBatchesUpload` · `List` · `Get` · `ListRows` · `Discard` · `ExportConflicts` `/common-batches…` | dict.view | 원본 올리기(worker가 읽고 비교) · 적재 이력 · 비교 행 · 취소 · 충돌 CSV. 신청 전 묶음은 올린 사람만 |
| `commonBatchesPick` · `SetSupplement` · `Submit` | dict.common | 고르기 · 코드값 보완 · 공통표준 신청 |
| `commonEditionsListItems` · `Compare` `/common-editions…` | dict.view | 차수별 보기 · 차수 사이 비교(dict.edition_items) |

- **새 쓰기 길은 없다**: ④ 신청은 `approvalsCreate`(area) · `candidatesRegister`, ⑤ 모델 반영은 `stdAlignPreview` → `stdAlignApply`에 `source: wizard`를 싣는다(rules `wizardChanges` — 같은 필드 · 같은 동료 편집 보호). 더 고를 수 있는 처리는 `name_only`(이름만 맞춤) 하나이고 표준 맞추기 화면의 목록에는 나오지 않는다.
- **저장한 분석에는 이름이 없다**(R-28): 항목은 `attr:<엔터티>:<속성>` · `entity:…` 열쇠로만 가리킨다. ④ 체크(`requests`)도 이름 대신 처음 나온 자리(rules `termRequests`의 key)로. 본문 검사 domain `parseTermDraft`가 모르는 칸을 받지 않는다. `name_only` 적용의 `was`는 `StdAlignWizardApplyPick`.
- **공통 항목을 바꾸는 유일한 길은 `commonBatchesSubmit`이 만든 문서다.** 조건(rules `commonLocked`): 문서에 `common_batch_id`가 있고(출처 common) 대상이 공통이며 삭제가 아닐 때. 그 문서에서 기관 항목은 바꾸지 못하고, 다른 문서에서 공통 항목은 지금처럼 막힌다(F-365). 권한은 dict.common(da · admin) 그대로. 신청 · 반영 검사는 `checkItem`의 `ctx.common`(기관 형식 규칙을 빼고 중복 · 참조 · 진행 중 신청만).
- **진행 중인 공통표준 신청은 하나**: 문서 key가 늘 domain `COMMON_DOC_KEY`라 있던 고유 색인이 막는다.
- **반영은 worker가 한다**: 최종 승인 트랜잭션은 이력과 `apply_state queued`만 쓰고 문서 단계는 그대로 둔다. worker가 한 트랜잭션으로 재검사 → 사전 → `common_editions` → `dict.archive_edition(판)` → 문서 done. 실패하면 전부 되돌리고 `failed`(다시 승인 또는 반려). 그동안 문서 처리는 409 `applying`. 낡은 작업은 읽기 = `(id, rev)`, 반영 = `apply_run`으로 막는다.
- **비교**(rules `commonDiff`): 파일에 있는 칸만 견준다. 폐기 표시 없이 빠진 항목은 `missing` — 원본이 덜 온 것일 수 있어 처음에 고르지 않는다. 폐기는 사용 중지이고 지우지 않는다. 코드값은 지금 값 + 새 값(`commonCodeValues`)이고 보완이 있으면 보완 목록 그대로. 충돌 ①②는 고를 수 없다(DB 제약까지).
  ‘이미 충족’은 원본이 준 값(용어 = 도메인, 도메인 = 타입 · 길이, 코드 = 코드값)까지 기관 항목과 같을 때만 — 다르면 충돌 ①로 남는다. 코드값은 `codeValuesDiff`로 견준다(목록 객체 · ‘값 : 이름’ 글 모두). 코드값의 상위 값 · 유효기간은 원본이 준 칸만 견준다 — null은 ‘없음으로 바꿈’, 칸 생략은 ‘견주지 않음’(원본에 그 열이 없으면 602가 칸을 생략해 넘긴다).
- **모델 사용 수는 저장하지 않는다**(R-28): `common_batch_rows.issues · level` · `common_batches.counts`에는 기관 사전에서 나온 충돌만 넣는다. 602는 응답(행 · level=warn 걸러 보기 · 집계 · CSV) 때 보는 사람의 열람 범위로 센 수를 rules `commonSeen(행, uses)` · `commonCountsSeen(집계, 폐기 행, uses)`에 넣는다.
- **판 보관**: `dict.edition_items`에 앱은 넣지 못한다(읽기만). 함수 `dict.archive_edition`(소유 계정 권한)만 넣고 같은 트랜잭션에서 `common_editions.archived_n`(넣은 수)을 적는다 — 수가 맞지 않으면 55000, 지난 판도 55000. 앱은 `archived_n` · `ver`를 UPDATE할 수 없다(42501). 업그레이드(0034)는 지금 공통 사전을 지금 판으로, 새 설치는 시드가 넣는다. 지금 판 = `common_editions.round`가 가장 큰 것.
- **복합어 경고(MD-07)**: `checkItem`의 단어 추가에 `word.compound`(경고 · 막지 않음). 모든 나누기를 보고(앞에서 가장 긴 단어만이 아니라) 1음절 조각은 빼되 뒤의 ‘명’ · ‘자’는 본다.
- **결재 종류에 분류**: `ApprovalItem.kind` · `DictChange.kind` · `ApprovalCreate.items`에 class를 더한다 — `x-adds-to`(ApprovalItemKind · ApprovalCreateClassItem). 조각을 바로 고치면 앱 문서 대조 시험이 깨지므로 602가 앱 문서와 함께 옮긴다.

### 4-11. P3에서 넘어온 계약 묶음 — 이미 있는 조각에 더함(T-P4-001)

새 operation은 `dictBaselinesGetLatest` 하나다. 나머지는 모두 **선택 칸 · 질의 칸 · 설명**이라 옛 응답 · 요청이 그대로 스키마를 지킨다. 권한 id · 허용 목록(`open-operations.json`) · PERMS · 오류 코드 변경 없음. 마이그레이션 없음 — 필요한 저장 칸이 이미 있다(`dict.codes.org_name · partial` · `intake.dict_baselines(+items)` · `appr.documents.check_ver`(0022) · `outputs.exports.options`).

| 조각 | 바뀐 것 | 행 · followups |
|---|---|---|
| `dict` | `dictionarySearchItems` 질의 `org`(‘-’ = 소관기관 표기 없음) · `part`(p · f) · `match=list` — 셋 다 `kind=code · src=common`에서만(다른 조합 400 VALIDATION_FORMAT, rules `parseSearchFilters` · `parseCommonCodeFilters`). 항목 선택 칸 `codeValueCount` · `partial` · `orgName` · `linkedTermCount` · `supplemented`(‘신청 중’은 기존 `pending`). 쪽 선택 칸 `commonCodeSummary`(머리 집계 — 호출자가 열람할 수 있는 공통 코드 전체 기준(숨긴 시스템 전용 코드 제외) · 검색 조건과 무관, rules `commonCodeSummary(codes, { hideSystems })`) | BH-std-common-004 ~ 008 · F-1262 |
| `outputs` | `ExportCreate.template`(org 기관 양식 기본 · basic) · `cover`(기본 true) → `Export.options`에 남음 | BH-outputs-019 · F-1266 |
| `dict-batch` | **`dictBaselinesGetLatest` GET `/dict-baselines/latest?kind=`**(dict.view — 내가 내려받은 그 종류의 가장 최근 기준본, 없으면 204) · `DictBaseline` · `DictBatch.baseline` · `DictBatch.outOfScope` | BH-excel-import-003 · 052 · F-1271 · F-1272 |
| `approvals` | `rulesVerAtSubmit` — 사전 문서 = `appr.documents.check_ver`, 기록 없는 옛 문서는 null(설명만) | BH-approvals-081 · F-842 · F-938 |
| `catalog` · `model-imports` · `dict-check-context` | `ScopeDeniedDetail` + 시스템 코드를 받는 8개 operation의 403 FORBIDDEN_SCOPE 예에 `detail.systemCode` | BH-error-021 · 022 · F-1260 · D-123 ⑤ |

- **범위 거부의 시스템 코드(D-123 ⑤ — 보안)**: 조회 범위 밖 시스템과 없는 시스템은 **같은 403 FORBIDDEN_SCOPE 모양**이다(판정 순서는 rules `lookupDenyCode` 그대로 — 범위 밖이면 존재를 보기 전에 403). `detail.systemCode`는 **요청 경로 · 질의에 사용자가 넣은 값을 그대로 되돌릴 때만** 싣는다(domain `scopeDeniedDetail(입력)` — 입력 하나로만 정해짐, `SYSTEM_CODE_RE`에 맞지 않으면 싣지 않음). 이름 · 존재 여부 · 담당자는 싣지 않는다. 업무 영역(areaId)으로 거부할 때는 싣지 않는다(영역 → 시스템 연결이 새 정보). 되돌리기: 칸을 빼면 이전 응답.
- **기준본 범위 밖 행(applyScope)**: 좁힌 기준본(domain `dictBaselineNarrowed` — 다운로드에 **실제 적용된** 검색어 · 항목 ID 거르기로 내려받음. 편집용 내려받기는 scope org에도 q를 걸고 filters는 적용하지 않는다 → 기록은 domain `dictBaselineScopeRecord`의 `applied`, 예전 기록(applied 없음)은 `dictBaselineApplied`가 당시 동작(q 적용 · filters.ids는 **반영본으로 확인될 때만** — 두 번째 인자 meta에 기준본 행의 file_name을 넘기고, scope filter + ‘_반영본.xlsx’ 꼬리일 때만. 일반 편집용 내려받기의 ids 배열은 적용 조건이 아님)으로 해석. TP4001-03 · TP4001-R1)에서 파일 행의 항목 ID가 기준본 항목에 없으면 범위 밖(domain `isOutsideBaseline`, 새 행은 늘 범위 안). 범위 밖 행은 행 목록 · 집계 · 계획 · 신청에 없고 보정본 파일에만 ‘기준본 범위 밖 — 비교·신청 안 함’으로 남는다. 저장 칸을 새로 두지 않는다 — 묶음의 `baseline_id`와 `dict_baseline_items`로 읽을 때 가린다.
- **`match=list`**: 서버 계획은 목록 전체(rules `planSearch` → mode all, 검색어는 `list.q`에 남음)이고 칸별 일치는 rules `listMatchName`(목업 listMatch ‘name’ 갈래 — 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어)으로 거른다. 총건수 상한 없음. **BE 구현 조건(TP4001-01)**: 칸별 거르기를 총건수 계산 · 쪽 나누기 **전에** 건다(total · items · page = 거른 뒤 값). 구현 전에는 받지 않는다 — rules `parseSearchFilters(p, { list: true })`로 켠 서버만 통과, 기본은 400 VALIDATION_FORMAT field match.
- **판정 문맥 읽기 공용화(F-999)**: 읽기 = `@neodb/db` `loadJudgeActors` · `loadJudgeOrgRows` · `loadJudgeBaseRows`, 조립 = `@neodb/rules` `rulesCtxFrom` · `checkBaseFrom`. apps/api(approvals.sql `loadUsers` · `loadRulesCtx`, dict-check.ctx `loadCheckBase`)와 apps/worker(dict-batch-ctx `loadRulesCtx` · `loadBase`)는 BE 작업에서 이 함수로 바꾼다(‘오늘’은 부르는 쪽이 준다 — worker는 지금 UTC 날짜라 api의 기관 날짜와 어긋난다).
- **BE · FE가 이어받을 것**: 조각을 앱 문서(`apps/api/openapi`)로 옮기고 구현 → `npm run api:generate`. 002(BE) = 검색 칸(match=list는 칸별 거르기를 건수 · 쪽 전에 구현하고 `parseSearchFilters(.., { list: true })`로 켬) · 집계(`commonCodeSummary(codes, { hideSystems: 목록과 같은 숨김 시스템 })`) · 기준본 operation(기록은 `dictBaselineScopeRecord`, 반영본은 거른 ids 넘김) · applyScope · 사전 문서 `rulesVerAtSubmit` 응답 · `detail.systemCode` · 판정 문맥 함수 바꾸기 · exports options. 003(FE) = 공통표준 코드 목록 · 엑셀 가져오기 배너 · 범위 밖 안내. 005(FE) = 산출물 양식 · 표지. 006(FE) = 결재함 검수 기준 vA(사전 문서).

### 4-12. 사업 · 관리 변경 확인 요청 · 사전 일괄 보강 — 조각 `org.openapi.json`(새) + 이미 있는 조각(T-P4-101)

**새 operation 18개**(org 17 + dict-batch `dictReadinessGet`). 마이그레이션 `0036_p4_101_org`(org 스키마 · `iam.users.project_id` 외래 키). PERMS · `rbac-matrix` · `perm-matrix.json` · 오류 코드 변경 없음. **권한 영향 있음 — 세션 전용 operation 4개**(`orgCreateMyProfileRequest` · `orgGetMyProfileRequest` · `orgListMyAdminRequests` · `orgWithdrawMyProfileRequest` — 모두 자기 자신 대상, 경로에 id 없음). 지금은 조각 시험용 허용 목록 `test/fixtures/org.open-operations.json`에만 있고, 102(BE)가 앱 문서에 실을 때 `contract/open-operations.json`에 같은 네 줄을 더한다(실제 문서에 없는 항목은 C10 위반이라 미리 넣지 않는다).

| 조각 | operation · 칸 | 행 · followups |
|---|---|---|
| `org`(새) | 기관 정보 `orgGetInfo`(dict.view) · `orgUpdateInfo`(settings — 기관명 · 기관 사전 이름, SMTP는 301) | F-779 · BH-settings |
| `org` | 사업 `orgListProjects`(settings · users) · `orgCreateProject` · `orgUpdateProject`(기간 연장 — 같은 종료일 계정 기한도) · `orgGetProjectClosePlan` · `orgCloseProject`(users — 인계 → 일괄 중지 한 트랜잭션) | N-03 · R-10 · S-12 |
| `org` | 관리 변경 확인 요청 `orgListAdminRequests` · `orgGetAdminRequest` · `orgConfirmAdminRequest` · `orgRejectAdminRequest` · `orgWithdrawAdminRequest` · 영향 `orgGetRoleImpact` · 내 것 `orgListMyAdminRequests` · 이름 · 부서 수정 `orgGetMyProfileRequest` · `orgCreateMyProfileRequest` · `orgWithdrawMyProfileRequest` | R-01 · R-03 · R-16 · D-017 · D-123 ⑥ ⑦ · BH-approvals-143 ~ 156 · BH-mypage-074 ~ 076 |
| `org` | 저장 응답 칸 `PendingAdminRequest`(adminRequest — ApprovalPolicy · System · 앱 UpdateUserResult · TempPasswordResult) · `UserPendingRoles`(pendingRoles — 앱 UserItem) — `x-adds-to` | D-017 |
| `approvals` | `approvalsUpdatePolicy` — 느슨해짐은 확인 요청 · x-errors + CONFLICT_STATE(no_confirmer) | R-01 |
| `catalog` | `catalogUpdateSystem` — 모델 확정 최종 승인 끄기는 확인 요청 · `SystemUpdate.why` · x-errors + CONFLICT_STATE | **F-322** |
| `dict-batch` | `DictBatchMapping.overrides` 예약 값 `"@desc+"`(설명에 덧붙이기) · `HeaderColumn.status` + append | BH-excel-import-033 · **F-1315** |
| `dict-batch` | `dictBatchesSubmit` 409 CONFLICT_STATE detail `DictBatchRecheckBlocked`(결재 재검사에서 막힐 항목 — 행은 오류로 저장) | BH-excel-import-123 |
| `dict-batch` | `DictBatchEdit.itemId`(null = 새 항목으로 · 문자열 = 기존 항목 변경으로) · `DictBatchRow.dupOf` · **`dictReadinessGet`** GET `/dict-readiness` `{ words, wordsOrg, terms, termsOrg, pendAdds }` | BH-excel-import-087 · 088 · BH-import-excel-089 · **F-1324** |

- **상태 머신**(rules `adminRequestNext` — wait에서만 움직임): wait → ok(확인 · 시작 값 그대로 → after 적용) · stale(확인 · 시작 값 바뀜 → 적용 안 함, 200 applied false) · no(거절 · 사유 필수) · withdrawn(신청자 취소) · expired(기한 지남 — worker 303, 그 전에 처리 요청이 오면 expired로 저장 + 409 already_decided). 끝난 상태는 409 CONFLICT_STATE `already_decided`.
- **확인할 수 있는 사람**(rules `adminConfirmDeny` — 한 곳): 정책 · 역할 = `admin.confirm`(기관 담당자), 이름 · 부서 = `users`(Admin). 신청자 → 받는 사람 → 권한 순으로 거절(403 FORBIDDEN detail.reason `self_request` · `self_target` · `no_perm`). 임시 비밀번호 · 중지 · 기한 만료는 canUser가 막는다. 요청을 만들 때 확인할 사람이 없으면(정책 · 역할) 아무것도 바꾸지 않고 409 `no_confirmer`, 이름 · 부서는 만들고 `confirmers: 0`.
- **저장 경로**(102가 모두 이 판정으로): 결재 정책 · 시스템 최종 승인 = rules `policyLoosening`(applyNow는 바로 · loosen은 요청), 계정 등록 · 수정 = rules `highRoleGate`(ok · boot(기관 담당자 0명일 때 첫 1명 — D-017 임시 409를 대체) · confirm → `role_grant` · `role_widen`, applyNow 저장 · 요청 before = applyNow · after = 요청한 전체 값). **확인 대기 역할은 `iam.user_roles`에 없으므로 결재 판정 밖**(rules `pendingGrantOf`는 표시용).
- **기한**: domain `adminRequestTtlDays(process.env.NEODB_ADMIN_REQUEST_TTL_DAYS)`(기본 7 · 소수 허용 · 30 상한 — D-123 ⑥) → `adminRequestDeadline`. 요청마다 `until`에 고정.
- **사업 종료**: rules `projectClosePlan`(막는 이유 domain `PROJECT_CLOSE_CONFLICTS`) · `isProjectHeir`. 고른 외부 계정 중지 + sess_rev, 내부 계정 · 나는 연결만 풂, 진행 중 신청 · 영역 · 엑셀 묶음은 인수자에게, 사업 ended_at.
- **사전 일괄**: rules `mapHeaders` · `pickRow`(`DESC_APPEND_KEY` — ‘머리글: 값’ 줄을 설명 끝에) · `classifyDictRow`(X-NAMEDUP이면 `dupOf`, 코드값 검수 기준 경고를 행 `warn`에 — F-1264-02) · domain `dictBatchRecheckToast` · `DictReadiness`. MD-43 알림 = domain `candReviewText`(종류 rev, 후보가 나온 영역의 모델러에게 · `/standardize?area=`).
- **BE · FE가 이어받을 것**: 102(BE) = org 모듈 · 모든 저장 경로를 위 판정으로 · 앱 문서로 조각 옮기기 → `open-operations.json` 4줄 · `npm run api:generate`(지금 앱 계약 대조 시험 7건이 빨강 — approvals · catalog · dict-batch, 조각이 앞섬). 사전 일괄 BE(새 작업) = overrides @desc+ · itemId 편집 · 재검사 409 · dictReadinessGet. FE 103 ~ 107 = 조각 그대로.

### 4-13. 인증 방식 · SSO · 비상 로그인 · 메일 · 만료 — 조각 `auth-sso.openapi.json`(새, T-P4-301)

**새 operation 10개**. 마이그레이션 `0037_p4_301_auth`(iam.auth_policy · iam.sso_links · iam.sso_flows · iam.sso_seen · org.mail · notify.mails · iam.users.expired_at · outbox 토픽 2개 — 되돌리기 `packages/db/rollback/0037-down.sql`). PERMS · `rbac-matrix` · `perm-matrix.json` 변경 없음. **권한 영향 있음 — 공개(@public) operation 5개**(`authGetOptions` · `authSsoStart` · `authSsoSamlAcs` · `authSsoOidcCallback` · `authBreakGlass` — 조각 허용 목록 `test/fixtures/auth-sso.open-operations.json`, 302가 앱 문서에 실을 때 `contract/open-operations.json`에 같은 다섯 줄) · **행위자 확인 제외 2개**(`authBreakGlass` · `authSsoSamlAcs` — domain `ACTOR_EXEMPT_OPERATIONS`). 새 오류 코드 2개: `AUTH_SSO_ONLY`(403 — 목업 login 91줄) · `SESSION_PASSWORD_EXPIRED`(403 — 변경 전용 세션의 다른 요청).

| 조각 · 칸 | operation · 칸 | 행 · followups |
|---|---|---|
| `auth-sso`(새) | 로그인 화면 `authGetOptions`(@public — 모드 · 프로토콜 이름만) | BH-login-019 · 020 |
| `auth-sso` | SSO `authSsoStart`(@public GET — 흐름 행 · 흐름 쿠키 · IdP 주소) · `authSsoSamlAcs`(@public POST 폼) · `authSsoOidcCallback`(@public GET) — 돌아오기 응답은 이동 쪽 HTML(200 text/html, meta refresh만) | BH-login-004 · 022 · 023 |
| `auth-sso` | 비상 로그인 `authBreakGlass`(@public — 사유 필수 · 비밀번호 먼저 · 자격 없으면 403 AUTH_SSO_ONLY · 감사 + outbox `auth.break_glass` 같은 트랜잭션) | BH-login-024 ~ 027 |
| `auth-sso` | 인증 방식 `authGetPolicy` · `authUpdatePolicy`(users — SSO만은 비상 로그인 Admin이 있어야, 409 `no_break_glass_admin`) | BH-login-019 · 020 · ux/14 83 · 104줄 |
| `auth-sso` | 메일 설정 `orgGetMail` · `orgUpdateMail`(settings — 비밀번호는 참조만) · 테스트 발송 `orgTestMail`(202 · 꺼져 있으면 409 `mail_off`) | **F-779**(SMTP 몫) |
| `auth-sso` | 더하는 칸 `MeAuthFields`(앱 Me — auth · session(SessionTiming) · pwChangeReason · pwAgeDays · pwDays) · `LoginAuthFields`(앱 LoginResult — pwChangeReason · pwDays) — `x-adds-to` | BH-_shell-061 · BH-login-029 |

- **인증 모드**(domain `AUTH_MODES` · `AUTH_MODE_LABEL`, rules `passwordLoginGate` · `ssoGate` · `authOptionsOf`): ID만(local) = ID · 비밀번호만, 겸용(both) = ID · 비밀번호 + SSO 버튼, SSO만(sso) = ID · 비밀번호 로그인은 403 `AUTH_SSO_ONLY`(비밀번호를 먼저 확인한 뒤 — ux/14 80줄), 비상 로그인만 남는다. **SSO만에서 남는 로그인 경로 = SSO + 비상 로그인(자격 있는 Admin)**. 앱 `authLogin`의 x-errors에 `AUTH_SSO_ONLY`(403)를 더하는 것은 302.
- **SSO 공급자**(domain `SsoProviderConfig` · `SSO_ENV_KEYS`, rules `effectiveSsoProvider`): 화면은 프로토콜 · IdP 주소만(목업), 발급자 · client_id · SP entityID · 인증서 참조 · 클라이언트 비밀값 참조 · 연결 클레임은 비우면 환경 변수(`NEODB_SSO_*`). SAML은 발급자 · IdP 주소 · 인증서 참조 · **SP entityID(필수 — Audience 검증)**, OIDC는 발급자(비우면 IdP 주소) · client_id · 비밀값 참조 · 돌아오기 주소(`NEODB_PUBLIC_URL` + 콜백 경로, domain `oidcCallbackUrl`)가 있어야 한다. SSO를 쓰는 모드로 저장할 때 이것이 모자라면 409 `sso_config_incomplete`(rules `ssoPolicySaveCheck`, TP4301-03).
- **비밀값**(domain `isSecretRef` · DB 제약): IdP 인증서 · OIDC 클라이언트 비밀값 · SMTP 비밀번호는 **참조만**(`file:/절대경로` 파일 마운트 · `env:이름`) — 값은 계약 · DB · 감사 · 로그에 두지 않는다. 읽기는 쓰는 프로세스가 쓸 때. **범위**(domain `secretRefScope` — SSO · SMTP 같은 함수, D-136 ③): `file:`은 비밀 폴더(`NEODB_SECRETS_DIR`, 기본 `/run/secrets`) 아래 파일만(정규화 뒤 확인, 읽기 직전 실제 경로로 `secretFileInside` 재확인), `env:`은 `NEODB_SECRET_` · `NEODB_SSO_` 접두어 · `SMTP_PASSWORD`만.
- **흐름 · 재생 막기**: 시작 때 state · nonce(32바이트) → DB에는 SHA-256만(iam.sso_flows), 흐름 쿠키(neodb_sso — SameSite=None · httpOnly · Secure · 10분) 해시를 bind_hash로(로그인 CSRF), SAML AuthnRequest ID · OIDC PKCE 검증값. 돌아오기 = rules `ssoFlowCheck`(state · expired · replay) → 서명 · 발급자 · 대상 · InResponseTo/nonce · 시각 → SAML 단언 ID는 iam.sso_seen(재생) → consumed_at(한 번만). DB 제약(TP4301-06): 수명 ≤ 600초, OIDC는 nonce 해시 · PKCE 검증값(소비 전) 필수 — 소비하면서 pkce_verifier를 지우고, 소비 · 만료 행은 정리 작업이 expires_at 뒤에 지운다. sso_seen.expires_at = 단언 유효 기간 끝 + 시계 차 60초(그 전에 지우지 않음). 돌아오기 응답 = domain `ssoReturnHtml`(출력 직전 경로 재확인 · 속성 인코딩) + `SSO_RETURN_HEADERS`(no-store · Referrer-Policy no-referrer), 시작 = `SSO_START_HEADERS`(no-store).
- **계정 연결**(rules `ssoLinkDecision` · iam.sso_links PK (issuer, subject) · 계정은 발급자마다 하나): **발급자 + 불변 식별자**(SAML NameID persistent · OIDC sub)로만. 연결이 없으면 연결 클레임 값 = 로그인 ID인 계정을 처음 한 번 연결 — **그 계정의 인증 방식이 SSO일 때만**(local 계정은 `local_account` — 관리자가 연결 행을 미리 넣은 경우만, D-136 ②), 그 계정이 같은 발급자의 다른 식별자와 이미 연결돼 있으면 link_conflict. OIDC UserInfo sub는 검증된 ID 토큰 sub와 같아야 한다(domain `oidcUserInfoSubOk`, 아니면 `subject_mismatch`). 이메일 · upn 클레임은 쓰지 않는다(domain `SSO_FORBIDDEN_ID_CLAIMS` · DB 제약). 연결 풀기 operation은 아직 없다(followup).
- **실패 돌아오기**(domain `SSO_FAIL_REASONS` · `ssoErrorId` · `ssoFailPath`): 원인은 감사 ‘SSO 로그인 실패’에만, 화면은 `/login?fail=1&err=E-YYYYMMDD-XXXX`(목업 58줄 배너 + 오류 ID). 중지 · 기한 지남은 `fail=stopped` · `fail=expired`(IdP가 본인 확인을 마친 뒤 — BH-login-023). 로컬 비밀번호 잠금은 SSO를 막지 않는다(rules `ssoAccountState`).
- **비상 로그인 자격**(rules `breakGlassCheck` · `canUseSsoOnly`, D-136 ①): **지정 관리자 = local 인증 Admin**(목업 settings 569줄) 중 실제로 로그인할 수 있는 사람 — 중지 · 잠김(관리자 잠금 · 실패 잠금 시간 안) · 사용 기한 지남 · 임시 비밀번호(변경 전용)는 자격 없음, SSO만 전환 재검사도 같은 판정. 허용 접속 경로(iam.auth_policy.break_glass_nets — IPv4 · CIDR)는 **빈 목록 = 제한 없음**(설정 — 운영 기본값은 P6, F-1375). **2단계 인증 없음**(F-1375 — 사유 필수 · 감사 · 경보로 대신). 거절 이유(not_admin · stopped · locked · account_expired · sso_account · no_password · temp_password · network)는 감사에만. 성공 = 감사 ‘관리자 비상 로그인’(사유) + outbox `auth.break_glass`(domain `breakGlassOutbox` — 업무 키 = 감사 행 id) → worker가 다른 Admin 전원에게 sys 알림 ‘관리자 비상 로그인 — {이름}’ · `/audit`(domain `breakGlassNotice`). **새 권한 id 없음**(Admin 역할 + users 권한 그대로).
- **비밀번호 기한 · 세션**(rules `passwordAge` · `pwChangeReason` · `sessionRemaining`, domain `pwDaysFromEnv`(NEODB_PW_DAYS, 기본 90) · `pwExpiredText` · `sessionWarnText` · `sessionKeepText`): 기한 지남이면 로그인 응답 pwChangeRequired + pwChangeReason expired · 변경 전용 세션 — 다른 요청은 403 `SESSION_PASSWORD_EXPIRED`(302가 앱 가드에). 세션 = min(마지막 요청 + 유휴 30분, 절대 만료), 끝나기 5분 전 알림(목업 app.js 3848줄).
- **메일**(domain `parseOrgMail` · `parseSmtpServer` · `smtpSecurityFor` · `MAIL_TOPICS` · `MAIL_RETRY` · `mailBizKey`): org.mail 한 행(host null = 끔), 발송 기록 notify.mails(받는 사람마다 한 줄 · queued → sent / 재시도 5번 뒤 failed · 실패 사유). 토픽 = 결재선(appr.line — outbox appr.notify에서) · 확인 요청(admin.confirm — outbox `org.admin_request`, domain `AdminRequestNotifyPayload`) · 테스트(test). 긴 업무 키는 전체 참조 + 받는 사람의 SHA-256으로 줄인다(TP4301-08). 테스트 발송은 Idempotency-Key 필수 — 업무 키 = `mailTestBizKey`(사람, 키 — (사용자 · operation · Idempotency-Key), 받는 주소는 넣지 않음, `mailTestRef` 바탕), 같은 키 재시도는 주소가 바뀌었어도 처음 넣은 줄(mailId · to)을 202로(TP4301-07 · R07). SSO 주소는 URL 파서(`isHttpsUrl`), 비밀 파일 참조는 UNC · 장치 경로를 정규화 전에 거절(`isUncOrDevicePath`, R03 · R04).
- **만료 정기 작업**(domain `EXPIRY_JOBS` · `EXPIRY_JOB_CRONS`(UTC) · `EXPIRY_NOTICE_DAYS` · `SESS_REV_CHANNEL`): `iam.users_expire`(매일 00:05 KST — domain `USERS_EXPIRE_WHERE` 한 식: until < 오늘(KST)이고 처리 표시 expired_at이 없거나 처리한 날(KST) ≤ until이면 sess_rev + 1 · NOTIFY · 감사 ‘사용 기한 만료’ · expired_at) · `org.admin_requests_expire`(매시) · `iam.delegations_end`(201 표가 생기면) · `iam.expiry_notice`(30 · 7 · 1일 전) · `notify.mail_send`. collab 닫기 이유 ‘사용 기한 지남’은 model-doc 계약이라 305.
- **이어받을 것**: 302(BE) = auth 모듈 — 조각을 앱 문서로 · open-operations.json 5줄 · authLogin x-errors AUTH_SSO_ONLY · 변경 전용 세션 SESSION_PASSWORD_EXPIRED · /auth/me · 로그인 칸 · Origin 검사에서 SAML ACS 제외 · `@node-saml/node-saml` · `openid-client` 사용 · 앱 sess-rev 채널을 domain `SESS_REV_CHANNEL`로. 303(worker) = `EXPIRY_JOBS` 등록 · outbox `auth.break_glass` · `org.admin_request` 처리기 · `nodemailer` 발송 · notify.mails. org 확인 요청을 만드는 트랜잭션에서 outbox `org.admin_request`를 쓰는 한 줄은 102(또는 302) 몫. 304(FE) = 로그인 · 설정 › 기관 메일 · 인증 막대 · 세션 알림. 306(도구) = 모의 IdP · Mailpit(SSO_ENV_KEYS · SMTP 참조 값).

### 4-14. 위임 · 감리 · 마이페이지 — 조각 `iam-me.openapi.json`(새) + org · approvals 조각에 더함(T-P4-201)

**새 operation 9개**(iam-me 5 · org 4). 마이그레이션 `0038_p4_201_deleg`(iam.delegations · appr.org_policies goal_pct · sla_days · org.admin_requests 요청 종류 role_change · 사람마다 하나 색인 · 받는 사람 제약 · appr.doc_history act handover — 되돌리기 `packages/db/rollback/0038-down.sql`). PERMS · `rbac-matrix` · `perm-matrix.json` · 오류 코드 변경 없음. **권한 영향 있음 — 세션 전용 operation 8개**(iam-me 5 `iamGetMyAccount` · `iamGetMyPermissions` · `iamGetMyDelegation` · `iamSetMyDelegation` · `iamEndMyDelegation`, org 3 `orgGetMyRoleRequest` · `orgCreateMyRoleRequest` · `orgWithdrawMyRoleRequest` — 모두 세션 사용자 자신 대상, 시험용 목록 `test/fixtures/iam-me.open-operations.json` · `org.open-operations.json`, 202가 앱 `open-operations.json`에 같은 줄을 더한다).

| 조각 · 칸 | operation · 칸 | 행 · followups |
|---|---|---|
| `iam-me`(새) | 내 계정 `iamGetMyAccount`(소속 · 사업 · 기한 · 남은 날 · 조회 범위(예외면 사유) · 확인 대기 역할 · canDelegate) · 권한표 `iamGetMyPermissions`(PERMS × 역할 열 + 나) | BH-mypage-012 · 014 |
| `iam-me` | 결재 위임 `iamGetMyDelegation`(열린 위임 · 대리인 후보) · `iamSetMyDelegation`(PUT — 바로 적용, 열린 위임은 replaced로 닫고 새 행) · `iamEndMyDelegation`(delegationId + If-Match) | BH-mypage-023 ~ 030 · R-08 |
| `iam-me` | 감사 목록 응답 칸 `AuditViewScope`(scope — kind all · auditor, 감리 시스템) — `x-adds-to` AuditEventPage | **F-003** · BH-audit-003 |
| `org` | 역할 · 시스템 변경 요청 `orgGetMyRoleRequest`(대기 + 선택지) · `orgCreateMyRoleRequest` · `orgWithdrawMyRoleRequest` — 관리 변경 요청 kind `role_change`(D-123 ⑦ — 같은 표) · `RoleChangeValues` | **F-1260** · BH-mypage-015 ~ 022 |
| `org` | 사업 기간 변경 미리보기 `orgGetProjectPeriodPlan`(settings — usersFollow) | **F-1365** |
| `org` | 운영 목표 `OpsGoal`(goalPct · slaDays — `x-adds-to` ApprovalPolicy) · `OpsGoalUpdate`(선택 칸 — `x-adds-to` ApprovalPolicyUpdate) | **F-1357** · BH-settings-025 ~ 029 · 039 |
| `approvals` | `ApprovalHistoryEntry.act` + `handover`(인계) · `forName`(대리 원 담당자 이름 — 선택 칸) | **F-1372** · BH-approvals-089 · 124 |

- **위임 판정**(rules `delegation.ts` — 값 · 문구 domain `delegation.ts`): 위임할 수 있는 사람 = DA · 기관 담당자(`canDelegate`, 아니면 행 숨김), 대리인 후보 = 나와 같은 결재 역할(DA · 업무 담당자 · 기관 담당자 중) · 내부 · 활성 · 임시 비밀번호 아님 · 나 아님(`delegCandidates` — 조회 범위가 내 담당 시스템을 덮음(조회 범위 기관 전체면 통과, 담당 시스템뿐이면 담당 ⊇ 내 담당 — 전체 담당이면 전체 담당만) — `delegAgentFits`, 등록 · 후보 · 끝 · 실행 순간이 같은 함수(D-144 ② 수정 (c) — 담당 시스템 ⊇로 하면 대리인이 원래 자기 자격으로 처리할 수 있어 위임이 아무것도 주지 않으므로 정보 노출만 막음)). 저장 거절 `delegationDeny` 순서: not_approver(403) → bad_period → self → not_candidate → mutual(고른 사람이 지금 나에게 위임 중 — 목업 BH-mypage-028 그대로, 기간 겹침은 보지 않음 · D-144 ⑦)(409 detail.reason). 사람마다 열린 위임 하나(DB `delegations_open_uq`). 끝 = 본인(self) · 새 위임(replaced) · 기간 지남(period — worker `iam.delegations_end`) · 자격 잃음(invalid — `delegationEnd`, 임시 비밀번호는 끝내지 않음).
- **대리 처리**(rules `access.ts` — 이미 있던 `canUserAct` · `canUserActFor` · `actingFor` + 새 `proxyDeny`): 대리인이 얻는 행동 = **원 담당자가 지금 직접 처리할 수 있는 차례뿐**(원 담당자의 역할 · 담당 시스템 · 자기 승인 정책 · 독립성). 대리인은 같은 결재 역할(업무 검토는 그 영역 할당)이 있어야 하고 임시 비밀번호면 안 된다. **재위임 없음**(받은 위임은 넘어가지 않음 — `delegatorsOf`는 직접 위임만), **자기 신청 대리 승인 금지**, 앞 단계를 승인했으면 다음 단계 대리 금지. 실행 순간 거절 이유 `proxyDeny` = not_delegated · agent_role · own_request · orig_cannot · independence(문구 domain `PROXY_DENY_TEXT` — BH-approvals-111). 이력 = for_id(이미 있음) + 화면 ‘(대리 — 원 담당자)’(domain `apprProxySuffix`).
- **감사 조회 범위**(rules `audit-scope.ts` — F-003): `auditScopeOf` = all(감리 역할을 빼도 audit.view) · auditor(감리 역할로만 — 조회 범위 시스템, 예외면 전체) · none(403). 감리 = 기관 관리 기록(kind admin) 제외 · 담당 밖 sys_code 제외(기관 전체 null은 보임) · 결재 문서 기록은 승인 완료(done) 문서만(진행 중 · 반려 · 회수 제외 — D-144 ⑤, 결재함 열람 규칙과 따로; `AuditRowR.docStep` · 질의 `docSteps: ['done']`) · 그 밖의 기록은 내려받기 · 공표 · 사전 반영 · 영구 삭제만. 질의 = `auditScopeFilter`(apps/api `audit/scope.ts` · `AUDITOR_ACT_RULES`가 202에서 이것으로 바뀐다). 권한 검사 표 = rules `buildAuditScopeMatrix` · `AUDIT_SCOPE_TARGETS`(담당 안 · 밖 · 기관 전체 · 관리 기록 · 끝난 · 진행 중 문서) — **기준 파일(perm-matrix.json)에는 아직 넣지 않았다**(넣으면 권한표 기준 파일 변경 — 조정자 결정). 감리의 결재 문서 열람(끝난 문서 · 조회 범위 안)은 이미 있던 `docVisibility`(appr.viewall) 그대로.
- **역할 · 시스템 변경 요청**(domain `parseRoleChangeRequest` · `roleChangeLabel` · `roleChangeTitle`, rules `roleChangeOptions` · `roleChangePrefill` · `roleChangeDeny`): 403 화면 · 모델 화면에서 온 `?req=` · `?sys=`로 창을 미리 채운다(BH-mypage-021 · 022 — 목록 순서대로 처음 맞는 값). 범위 거부 403의 모양은 D-123 ⑤ 그대로(systemCode = 사용자가 넣은 값만). 처리 = Admin(`adminConfirmPerm` role_change → users), **확인해도 역할을 바로 바꾸지 않는다**(설정 › 사용자에서 바꾸고 높은 역할은 role_grant · role_widen 두 사람 확인). 확인 판정 = `roleChangeConfirmCheck`(D-144 ④): 요청한 변경을 반영한 뒤 확인 = ok · 반영 전 확인 = 409 `not_applied`(대기 그대로) · 반영 없이 다른 변경 · 대상 중지 · 기한 지남 = stale. **존재 숨김**(D-144 ③): 선택지 · 미리 채우기 · 이름 표시는 조회 범위 안 시스템만(`visibleSystems`), 조회 범위가 담당인 사람에게 범위 밖 코드는 넣은 코드 그대로(`roleChangePrefill(q, opts, systems, me)` · `roleChangeDeny(opts, v, me)` — 범위 밖 · 없는 시스템이 같은 모양).
- **운영 목표**(domain `ops-goal.ts`): 칸 검사 `opsGoalError`(BH-settings-025 ~ 028 문구) · 저장 막힘 `opsGoalSaveBlocked` · 서버 `parseOpsGoal` · 감사 `opsGoalAuditWhy`(‘설정 변경 — 운영 목표’). 저장 = 정책 판(org_policies)과 함께, 바로 적용 — 결재 기한은 현재 기관 설정 하나를 진행 중 문서 모두에 적용(문서별 정책 판 없음 — D-144 ⑥ · 목업 app.js 2708줄). 사유 why는 지금처럼 필수(F-1359 — 바꾸지 않음, UX 확인 몫).
- **환경(표 밀도 · 테마 · 시작 화면)**: 서버 저장 계약을 만들지 않는다 — 브라우저 저장 유지(D-123 ⑧ · P6).
- **이어받을 것**: 202(BE) = iam-me · org 조각을 앱 문서로 · `open-operations.json` 8줄 · `loadUsers`에 Actor.deleg(iam.delegations 열린 행) · 대리 승인 · 반려 직전 `proxyDeny` · 감사 목록을 `auditScopeFilter`로 + scope 칸 · 이력 forName · 사업 종료 인계 이력 act를 comment → handover(102 한 줄) · worker `iam.delegations_end`(303) · `npm run api:generate`(지금 앱 계약 대조 시험 7건이 빨강 — org-contract 5 · approvals-contract 2, 조각이 앞섬). 203 · 204(FE 마이페이지) · 205(결재함 대리) · 206(감사 감리 범위) · 105(운영 목표 화면 — BE 저장은 202 또는 105 예외, 조정자 배정) · 104(사업 기간 미리보기 수).
- **F-1399(D-141)**: 앱 사용자 목록 · 상세 응답의 `pendingWait`(boolean) = 그 사용자에게 대기 중인 관리 변경 요청(받는 사람)이 있는가만 — 요청 id · 내용 · 신청자는 싣지 않는다(요청 상세 열람 범위는 102 그대로). 사용자 목록을 볼 수 있는 사람(users)은 이 사실만 안다. 앱 문서(apps/api) 칸이고 조각에는 없다.

## 5. 생성기 선택 — `@hey-api/openapi-ts` **0.99.0**(정확한 판, 루트 devDependencies)

| 기준 | openapi-typescript 7.13.0 | **@hey-api/openapi-ts 0.99.0** | orval 8.51.0 |
|---|---|---|---|
| OpenAPI 3.1 | 예 | 예 | 예 |
| ESM | 예 | 예 | 예 |
| TypeScript 6.0과 맞음 | **아니오** — peer `typescript ^5.x` → `npm ls` invalid(저장소는 ~6.0.3) | 예 — peer `>=5.5.3 \|\| >=6.0.0` | peer에 TS 없음 · 대신 `prettier` · `typedoc` peer |
| 런타임 의존 | 0(타입만, fetch는 openapi-fetch 따로) | **0** — 타입 플러그인만 쓴다(fetch는 우리 `fetch.ts`) | 생성 클라이언트가 fetch · axios 등 + 생성기 의존 26개(`@orval/*` 17개) |
| 설치(lock) | 의존 6개(`^` 범위) | 새 패키지 33개 · 모두 dev · **하위 의존 판도 정확히 고정** · install script 0 | 가장 큼 |
| 결정성 | 확인 안 함(위에서 탈락) | **두 번 생성 = 같은 글자**(시험 `codegen.test.ts`로 고정) · 입력은 객체로 넘겨 파일 경로가 새지 않게 | 확인 안 함 |
| 위험 | — | 0.x — 부 판에 깨지는 변화 가능 → 판 정확히 고정, 올릴 때 §5-1 | — |

### 5-1. 생성기 판 올리기
1. 루트 `package.json`의 판을 정확히 바꾸고(`^` · `~` 금지) `npm install`.
2. `npm run api:generate`(지금 문서) → 생성물 차이를 검토 · `npm test` · `npm run build`.
3. 차이와 이유를 커밋 본문에 적는다. 설계 [01 §14](01-backend-architecture-v1.md) 버전 표의 ‘OpenAPI 클라이언트 생성기’ 행도 바꾼다.

## 6. 변경 기록
- 2026-12-02 T-P1-02: 처음 작성 — 계약 조각 규칙 · x-perm · x-errors · api-client 구조 · 검사 규칙 C1 ~ C9 · 생성기 선택.
- 2026-12-02 T-P1-02 수정 1(리뷰 TP102-01 ~ 03): `$ref` 끝까지 풀기 · 못 푸는 참조 위반(§1 참조 행 · C11 · C12) · 오류 예시 `code` 필수 · 범위 상태 계열 · `default` 검사(C9) · 공개 · 세션 표시 조건과 허용 목록(§1-1 · §1-1-1 · C10) · 02b x-perm 대조 절차(§4-1) · 02c 목록 갱신(§4-2).
- 2026-12-02 T-P1-02 수정 2(재리뷰 TP102-04 · 05): Path Item 참조 연쇄의 모든 자리에서 `$ref` + operation 병기 위반(§1 참조 행 · C12) · 하위를 거쳐 돌아오는 순환(재귀 스키마)도 순환으로 위반(§1 참조 행 · C11) — 재귀 스키마는 허용하지 않는다(기존 ‘순환 금지’ 그대로, 뜻만 분명히).
- 2026-12-02 T-P1-F114(F-114 · F-112): 허용 목록 항목에 `method` · `path` 필수 — operationId · 메서드 · 경로 · 표시 넷을 대조(§1-1-1 · C10, 목록 모양 · 예시 갱신) · `webhooks` · `callbacks`가 있으면 ‘지원 전’으로 위반(C13 신설). 허용 목록 내용은 그대로(`authLogin` `@public` 하나, `POST /api/v1/auth/login`).
- 2026-12-03 T-P1-02c: 허용 목록을 실제 문서 기준으로(@session 3건 추가 — 권한 영향 있음) · 실제 문서로 생성물 커밋 · `api:verify`(T5)를 루트 스크립트와 `ci`(build 뒤)에 이음(§4-2).
- 2026-12-11 T-P3-011: 모델 · 판정 보강 · 전체 검색 조각(§4-4) — 허용 목록 · PERMS 변경 없음. 수정 1: 완전히 지우기 항목 키(`itemIds` → `itemKeys`) · 같은 키 재요청 근거(`fp`) · 지움 응답에서 항목 목록 뺌 · 검색 열람 필터 순서.
- 2026-12-11 T-P3-201: 후보 큐 · 공표 차수 · 영구 삭제 · 재진단 조각(§4-5) — 허용 목록 · PERMS 변경 없음.
- 2026-12-11 T-P3-701: 알림 · SSE · 결재 집계(§4-3) · 허용 목록 @session 5건 추가(`eventsSubscribe` · `notifyGetPrefs` · `notifyList` · `notifyMarkRead` · `notifySetPrefs` — 권한 영향 있음, PERMS 그대로).
- 2026-12-11 T-P3-301: 검수 기준 · 도메인 그룹 조각(§4-6). 공개 · 세션 허용 목록과 PERMS는 그대로.
- 2026-12-11 T-P3-401: 데이터 타입 · 타입 추가 요청 조각(§4-7) · 화면 사건 감사에 양식 내려받기(`import.template_download` — x-perm에 model.view 추가). 공개 · 세션 허용 목록과 PERMS는 그대로.
- 2026-12-11 T-P3-801: 개인정보 보호조치 조각(§4-8 — 이미 있는 조각에 더할 선택 칸). 새 operation · 허용 목록 · PERMS 변경 없음.
- 2026-12-11 T-P3-601: 용어 자동분석 · 공통표준 새 판 · 복합어 경고 조각(§4-10). 허용 목록 · PERMS 변경 없음.
- 2026-12-11 T-P3-601 수정 1: 판 보관은 함수로만 · 충족 · 코드값 비교 · 모델 사용 수는 응답 때 · 저장한 분석의 칸(maxStep · requests · filter · listAll · current) · name_only의 was(§4-10).
- 2026-12-11 T-P3-901: 표준코드 · 컬럼 코드 그룹 · 왕복 확인 조각(§4-9). 허용 목록 · PERMS 변경 없음.
- 2026-12-13 T-P4-001: P3에서 넘어온 계약 묶음(§4-11 — 공통 코드 목록 칸 · 산출물 양식 · 표지 · 기준본 조회 · applyScope · 사전 문서 rulesVerAtSubmit · 범위 거부의 시스템 코드 · 판정 문맥 공용화) · GET term-draft 204(§4-10, F-1240). 새 operation 1개, 허용 목록 · PERMS · 마이그레이션 변경 없음.
- 2026-12-13 T-P4-101: 사업 · 관리 변경 확인 요청 · 기관 정보 조각 org.openapi.json(새, §4-12) · 결재 정책 · 시스템 최종 승인 느슨해짐 확인 흐름(F-322) · 사전 일괄 보강(F-1315 · F-1324 · BH-excel-import-123) · 마이그레이션 0036. 세션 전용 operation 4개(권한 영향 있음 — 조각 허용 목록에만, 102가 open-operations.json에 더함). PERMS 그대로.
- 2026-12-13 T-P4-301: 인증 방식 · SSO · 비상 로그인 · 메일 · 만료 조각 auth-sso.openapi.json(새, §4-13) · 오류 코드 AUTH_SSO_ONLY · SESSION_PASSWORD_EXPIRED · 마이그레이션 0037. 공개 operation 5개(권한 영향 있음 — 조각 허용 목록) · 행위자 확인 제외 2개. PERMS 변경 없음.
- 2026-12-13 T-P4-201: 위임 · 감리 · 마이페이지 조각 iam-me.openapi.json(새, §4-14) · org(역할 · 시스템 변경 요청 · 사업 기간 미리보기 · 운영 목표 칸) · approvals(이력 act handover · forName) · 마이그레이션 0038. 세션 전용 operation 8개(권한 영향 있음 — 자기 자신 대상, PERMS 그대로). F-1399: 앱 사용자 목록 · 상세 pendingWait 칸 설명(§4-14 끝).
