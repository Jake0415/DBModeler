# 개발 환경 — NeoDB 모노레포 (B0)

> 백엔드 구성안: [01-backend-architecture-v1.md](01-backend-architecture-v1.md). 이 문서는 지금 동작하는 것만 적는다.

## 준비물
- Node 26 LTS(`.nvmrc` 26.14.0), npm 11.21(`packageManager`) — pnpm은 쓰지 않는다(npm 워크스페이스). 설치는 `npm ci`(lock 기준).
- **모든 workspace 패키지는 ESM**(`"type": "module"`, tsconfig `nodenext`) — NestJS 12가 ESM 전용. 상대 import는 `./x.js`처럼 확장자를 붙이고, `__dirname` 대신 `import.meta.url`을 쓴다. 버전 기준선 · 갱신 절차는 [01 §14](01-backend-architecture-v1.md)
- Docker(개발용 PostgreSQL)

## 처음 한 번
```
npm ci                        # lock 기준 설치(01 §14.1)
cp .env.example .env          # 개발 기본값
npm run db:up                 # PostgreSQL 18.7(T-P0-04, 2026-12-02) → localhost:55432 (infra/data/pg에 저장)
npm run db:migrate            # packages/db/migrations 적용(소유 계정 DATABASE_OWNER_URL)
npm run db:seed               # 최초 관리자(admin) — 임시 비밀번호를 한 번만 출력, 24시간
```

### DB 역할 · 주소 두 개(T-P1-17 — 인프라 03 §6.1 · §14 I-03)
개발에서도 운영과 같은 역할로 권한 분리를 시험한다.

| 역할 | 권한 | 쓰는 곳 · 주소 |
|---|---|---|
| `neodb_owner` | DB · 스키마 · 표 · 함수 소유, DDL | `npm run db:migrate` · `db:seed` · `db:seed:test` — **`DATABASE_OWNER_URL`** |
| `neodb_app` | `iam` SELECT/INSERT/UPDATE/DELETE, `audit` **INSERT · SELECT만**(UPDATE · DELETE · TRUNCATE 거부), 파티션 함수 실행 | api(· collab · worker) — **`DATABASE_URL`** |
| `neodb_ro` | 두 스키마 SELECT, 기본 트랜잭션 읽기 전용 | 점검 · 보고(선택) |
| `neodb_backup` | `REPLICATION` · 설정 읽기 · 체크포인트 · 백업 함수 실행(업무 표 읽기 없음) | 백업(I-06) |

- `DATABASE_OWNER_URL`이 없으면 migrate · seed · seed:test는 **실패**한다(`DATABASE_URL`로 넘어가지 않는다). 대상 알림은 `대상 DB: <DB> (<호스트>, DATABASE_OWNER_URL · 사용자 neodb_owner)` — 비밀번호 없이.
- `DATABASE_URL`이 없으면 앱(api · worker · collab — `createDb()`)도 **시작하지 않는다**: 기본값(개발 DB 슈퍼유저)으로 넘어가지 않고 `DATABASE_URL이 없습니다 — …` 이유를 보이며 멈춘다(T-P1-17 수정 1).
- 비밀번호는 파일에 쓰지 않는다: 개발 = `infra/docker-compose.dev.yml`의 `NEODB_*_PASSWORD`(개발 전용 값, `.env.example` 주소 · `worktree-env.ps1`과 같음), 운영 = 비밀 파일을 읽어 같은 이름의 환경 변수로 초기화 psql에만 넘긴다(I-05).
- 역할은 클러스터 공용(main · 모든 worktree가 같이 쓴다)이라 **넘긴 비밀번호는 새로 만드는 역할에만** 쓴다. 있는 역할의 비밀번호는 `npm run db:roles -- --reset-passwords` · `scripts/worktree-env.ps1 -ResetRolePasswords`(환경 변수 `NEODB_RESET_ROLE_PASSWORDS=1`)일 때만 바꾼다. 비밀번호를 다루는 세션은 서버 로그를 끄고(`log_statement` · `log_min_duration_statement` 등, 그 세션만) 오류를 한 줄로만 보인다 — 스크립트 실패 출력에서도 역할 비밀번호 값은 `***`.
- 만드는 곳: 새 볼륨은 `infra/postgres/initdb`(`10-roles.sql` 역할 → `20-database.sql` DB 소유 · 접속 · 기존 개체 소유 이전)가 자동으로. 업무 표 권한 · 기본 권한 · 파티션 함수 `SECURITY DEFINER`(F-099) · `pg_trgm`은 마이그레이션 `0002`(소유 계정으로만 — 역할이 없거나, 다른 계정이거나, 소유가 안 옮겨진 DB거나, 업무 역할이 다른 역할을 물려받았으면 이유를 보이며 멈춘다). 0002는 업무 스키마의 기존 권한(직접 · PUBLIC · 열 · 기본 권한)을 먼저 모두 회수한 뒤 허용분만 주고, 끝에 허용 표 밖 권한이 남았는지 점검한다(남으면 전체 되돌림). 허용 표의 권한은 모두 **재부여 옵션(`WITH GRANT OPTION`) 없음**이 기준이다 — 소유 계정 이름으로 준 재부여 옵션은 0002가 회수하고, 다른 역할이 준 것(또는 세 스키마에 다른 역할이 걸어 둔 기본 권한)이 남으면 허용된 권한이라도 같이 멈춘다(T-P1-17 수정 2).
- 설정 파일: 운영 `infra/postgres/postgresql.conf`(§6.1 값), 개발 `infra/postgres/postgresql.dev.conf`(같은 키 · 낮춘 값 · WAL 보관 끔) — compose가 `config_file`로 넣는다. 통합 시험 컨테이너도 같은 SQL · 개발 설정으로 뜬다(`apps/api/test/integration/pg.ts` `startRolePg`), 앱 시험 연결은 `neodb_app`.
- 새 업무 스키마를 만드는 마이그레이션은 같은 마이그레이션에서 `GRANT USAGE ON SCHEMA <s> TO neodb_app, neodb_ro` + `ALTER DEFAULT PRIVILEGES FOR ROLE neodb_owner IN SCHEMA <s> …`를 준다(스키마 단위로만 — 전역 기본 권한은 `audit`에도 UPDATE · DELETE를 연다).

### 이미 있는 개발 볼륨에 역할 맞추기(한 번 — 초기화 SQL은 새 볼륨에서만 돈다)
1. `.env`에 두 주소(`.env.example` 참고): `DATABASE_URL=postgres://neodb_app:…/neodb`, `DATABASE_OWNER_URL=postgres://neodb_owner:…/neodb`.
2. `npm run db:up` — compose가 바뀌었으면 컨테이너를 다시 만든다(볼륨 · 행은 그대로, 설정 파일 · 환경 변수 반영).
3. `npm run db:roles` — 슈퍼유저 `neodb`로 같은 SQL을 `DATABASE_OWNER_URL`의 DB(또는 `-- --db <이름>`)에 실행: 역할 만들기 · 속성 · 소속 다시 맞춤 · 개체 소유를 `neodb_owner`로(행은 건드리지 않음). 다시 실행해도 안전하다. 첫 SQL 전에 대상을 대조한다 — 주소가 이 컨테이너(호스트 localhost · 포트 = 컨테이너 공개 포트, 개발 55432)를 가리키는지, DB가 컨테이너에 있는지, 시스템 DB(`postgres` · `template0` · `template1`)가 아닌지. 어긋나면 아무것도 바꾸지 않고 멈춘다. 주소는 실제 연결(node-postgres)과 같은 해석으로 읽는다 — 쿼리 매개변수 `host` · `port`와 소켓 경로가 주소 본문보다 우선하므로, 소켓 경로이거나 접속 대상 · 세션을 바꾸는 쿼리 매개변수(`host` · `port` · `hostaddr` · `dbname` · `user` · `options` 등 — 받는 것은 `sslmode` · `ssl` · `application_name` · `connect_timeout`뿐)가 있으면 첫 SQL 전에 멈춘다(T-P1-17 수정 2). 있는 역할의 비밀번호까지 다시 맞추려면 `-- --reset-passwords`.
4. `npm run db:migrate` — 0002가 업무 표 권한을 맞춘다.
- 되돌리기: `.env`의 `DATABASE_URL`을 다시 슈퍼유저 주소로 바꾸면 앱은 예전처럼 돈다(권한 · 소유 변경은 남아도 슈퍼유저에는 영향 없음).

### PostgreSQL 16 → 18 전환(16으로 쓰던 체크아웃 한 번)
18 이미지는 16 데이터 폴더를 읽지 못하고 초기화를 멈춘다. 주 버전 업그레이드라 데이터 폴더를 새로 만든다.
1. `npm run db:down` — 16 컨테이너를 내린다(`docker rm neodb-dev-postgres`).
2. `infra/data/pg`를 백업 이름(예: `infra/data/pg16-backup-<날짜>`)으로 옮긴다. 필요한 데이터가 있으면 먼저 `pg_dump`.
3. `npm run db:up` → `npm run db:migrate` → `npm run db:seed`(시험 계정은 `npm run db:seed:test`).
4. worktree DB는 각 worktree에서 `scripts/worktree-env.ps1 -Reset -Seed`로 다시 만든다.

## 날마다
```
npm run build                 # tsc -b (domain → rules → db → api)
npm test                      # vitest — packages/rules 권한 · 결재 판정
npm run lint                  # ESLint 9(flat, typescript-eslint 권장) — 오류 0이어야 한다
npm run test:integration      # 통합 시험(Testcontainers Postgres — Docker 필요, 없으면 실패)
npm run ci                    # build → lint → test → test:integration 차례로, 하나라도 실패하면 멈춤
npm run dev:api               # http://localhost:4310/api/v1  (healthz · readyz는 /healthz · /readyz)
```
- lint 대상은 `npm run lint` 스크립트가 `packages` · `apps` · `scripts` · 루트 `*.config.{ts,mjs}`로 고정한다(F-090). git에 없는 로컬 폴더(목업 사본 등)는 보지 않으니 `eslint .`이 아니라 `npm run lint`를 쓴다.
- 스키마를 바꾸면 `packages/db/src/schema.ts` 수정 → `npm run db:generate`(SQL 생성, 검토 후 커밋) → `npm run db:migrate`.
- 통합 시험(`apps/*/test/integration`)은 `npm test`에 들어가지 않는다. 컨테이너 이미지는 `infra/docker-compose.dev.yml`의 고정값(`postgres:…@sha256:…`)을 그대로 읽는다 — 이미지를 바꾸면 그 파일 한 곳만.
- 끝낼 때 `npm run db:down`(데이터는 `infra/data/pg`에 남는다).

## 작업 worker (T-P2-200 — `apps/worker`, pg-boss 12)
```
npm run worker:install        # 소유 계정(DATABASE_OWNER_URL)으로 pg-boss 스키마 설치 · 큐 만들기 · neodb_app 권한 — 다시 실행 안전
npm run dev:worker            # 앱 계정(DATABASE_URL = neodb_app)으로 시작 — 상태 확인 http://localhost:4330/healthz · /readyz
```
- **설치 먼저**: 런타임은 `neodb_app`으로 스키마 변경 없이 시작한다(`migrate: false` · `createSchema: false` · `reindex: false`). 설치를 안 했거나 pg-boss 판이 올라 스키마가 낮으면, 또는 등록표에 큐를 더하거나 재시도 · 시간 제한을 바꾸면 이유(‘`npm run worker:install`을 먼저 실행하세요’)를 보이며 시작 실패 — 설치 명령을 다시 돌린다.
- 설치 명령이 하는 일: ① pg-boss가 자체 스키마 `pgboss`(소유 = `neodb_owner`)에 표 · 함수를 만들거나 판을 올린다 ② `apps/worker/src/jobs/index.ts` 등록표의 큐를 만들고(`partition: false` — 표를 만들지 않는 행 추가) 설정을 맞춘다 ③ `neodb_app`에 `pgboss` 스키마 USAGE · 모든 표 SELECT/INSERT/UPDATE/DELETE · 시퀀스 USAGE/SELECT/UPDATE · 함수 EXECUTE를 다시 준다(CREATE · TRUNCATE 없음, PUBLIC은 회수). 권한 받을 계정 = `DATABASE_URL`의 사용자(소유 계정과 같으면 실패). `packages/db` 마이그레이션은 쓰지 않는다.
- 환경 변수(`.env.example`): `DATABASE_URL`(필수) · `WORKER_CONCURRENCY`(작업마다 동시 처리 수, 1 ~ 16, 기본 2) · `WORKER_HEALTH_PORT`(0 ~ 65535, 기본 4330, 0 = 빈 포트) · `WORKER_SHUTDOWN_TIMEOUT_SEC`(1 ~ 300, 기본 30). 없거나 틀리면 이유를 모두 보이며 시작 실패. worktree 여럿에서 동시에 띄우면 `WORKER_HEALTH_PORT`를 서로 다르게 준다.
- 정상 종료: Ctrl+C · SIGTERM → `/readyz` 503 · 새 작업 받기 중지 → 실행 중 작업을 `WORKER_SHUTDOWN_TIMEOUT_SEC`까지 기다림 → pg-boss 정지 → 종료 코드 0. 넘기면 남은 작업은 pg-boss가 재시도 규칙대로 `retry` · `failed`로 돌려놓고 이유를 로그에 남긴다. 두 번째 신호는 즉시 종료(코드 1).
- 작업 더하기: `defineJob({ name: '<모듈>.<동작>', timeoutSec, retry?, dedupeKey?, handler })`(`apps/worker/src/jobs/registry.ts`)으로 정의하고 `jobs/index.ts` 목록에 넣는다 → `npm run worker:install`. 재시도를 다 쓴 작업은 `failed` 상태로 남는다(실패 목록 — `pgboss.job`의 `state = 'failed'`, 화면은 아직 없음).
- 로그는 한 줄 JSON(`at` · `level` · `svc: worker` · `msg`). 운영 compose(`job-worker`) · Dockerfile 연결은 아직 없다.

## worktree (Orca 작업)
- 준비: `scripts/worktree-env.ps1`(Orca 설정 스크립트 `-Seed -TestAccounts`) — worktree 전용 DB · 포트 · `.env`와 **의존성 접합**. main 체크아웃에서는 실행되지 않는다.
- DB 역할(T-P1-17): 공용 개발 컨테이너에 역할 4개를 맞추고(`10-roles.sql`, 다시 실행 안전), worktree DB를 `neodb_owner` 소유로 만든 뒤 `20-database.sql`(기존 worktree DB면 개체 소유도 이전)을 돌린다. `.env`에 `DATABASE_URL`(neodb_app) · `DATABASE_OWNER_URL`(neodb_owner) 두 주소를 쓴다.
- 의존성: Orca는 루트 `node_modules`만 main 체크아웃으로 접합한다. 스크립트가 main에 있는 `apps/*/node_modules` · `packages/*/node_modules`(루트로 끌어올려지지 않은 의존성 — F-059 정리 뒤 지금은 없음, 안전망으로 남김)를 같은 경로에 접합(Junction)으로 만든다. 다시 실행해도 그대로(멱등)이다. ‘main 접합’ = 접합(Junction)이고 대상이 main 체크아웃의 같은 상대 경로 `node_modules`인 것 — 만들기와 떼기가 같은 판정을 쓴다. 그 밖(실제 폴더 · 다른 곳을 가리키는 접합 · 심볼릭 링크)은 건드리지 않고 경고만 낸다. DB · `.env`는 두고 접합만 맞추려면 `-ModulesOnly`.
- 의존성 판 정리(F-059, 2026-12-02): `npm dedupe` + lock 재생성으로 tslib 2.9.1 · find-my-way 9.10.2 · light-my-request 6.8.1 · `@nestjs/*` · file-type 22.3.0을 루트 한 판으로 맞췄다(판은 올림만). 깨끗한 `npm ci` 뒤 `apps/api/node_modules`는 생기지 않는다 — 다시 생기면 lock이 갈린 것이니 계약 담당에게 알린다.
- main에 새 워크스페이스 안쪽 `node_modules`가 생기면(main에서 `npm install` 뒤) worktree에서 `-ModulesOnly`를 다시 실행한다.
- `-Drop`(아카이브 후크 — `orca worktree rm --run-hooks`)은 DB를 지우기 전에 **main 접합만** 떼어 낸다. 비재귀 삭제라 접합 대상(main 쪽 폴더)은 지워지지 않는다. 실제 폴더는 경고만 하고 그대로(worktree와 함께 지워진다). 다른 곳을 가리키는 접합 · 심볼릭 링크 · 떼지 못한 접합이 남으면 **DB를 지우지 않고 실패**한다 — 후크가 실패하면 Orca가 폴더 삭제를 멈추므로 링크 대상이 지워지지 않는다. 경고에 나온 링크를 `rmdir <경로>`(`/s` 없이)로 떼어 낸 뒤 다시 지운다. 접합을 손으로 지울 때도 `rmdir <경로>`(`/s` 없이)로.
- 스위치 조합: 모드는 하나만(기본 · `-ModulesOnly` · `-Drop` · `-Prune`). `-Reset` · `-Seed` · `-NoMigrate` · `-Adopt` · `-TestAccounts`는 기본 실행에서만, `-Name`은 기본 · `-Drop`에서만, `-Target`은 `-Prune`에서만(필수) 쓴다. 맞지 않는 조합은 아무것도 바꾸기 전에(접합 · Docker · `.env` 전) 종료 코드 1로 거부한다. main 체크아웃에서는 `-Prune`만 실행된다.

## SSO · 메일 시험 도구 (T-P4-306 — 개발 · 시험 전용)
모의 IdP(SAML 2.0 · OIDC)와 로컬 SMTP 수신기(Mailpit). 운영 compose · 설치 묶음에는 들어가지 않는다(P6). 실제 기관 IdP · 메일 서버 계정은 사람만 줄 수 있다 — 자리만 있다(설정 › 기관 SMTP · 설정 › 인증, `NEODB_SSO_*`).
- 띄우기 · 내리기(저장소 루트): `docker compose -p neodb-sso-mail -f infra/dev/compose.sso-mail.yml up -d` · `... down`. worktree 작업이 따로 띄울 때는 `-p neodb-<작업ID>`로 이름을 붙이고 끝나면 내린다. 포트는 한 벌만 열리므로(127.0.0.1) 동시에 두 벌을 띄우려면 `MOCK_IDP_PORT` · `MAILPIT_UI_PORT` · `MAILPIT_SMTP_PORT`를 바꾼다.
- 이미지(태그@sha256 고정): `node:26-alpine`(Node.js — MIT, 이미지는 Docker 공식) · `axllent/mailpit:v1.29`(MIT). 모의 IdP는 의존성 없는 스크립트 `infra/dev/mock-idp/*.mjs`(컨테이너 없이 `node infra/dev/mock-idp/server.mjs`도 된다 — 이때는 **127.0.0.1에만** 바인딩한다. 바깥 인터페이스는 컨테이너 안에서만 `MOCK_IDP_HOST=0.0.0.0`으로 명시하고 호스트 게시는 127.0.0.1뿐).
- 키 · 인증서: 처음 시작할 때 `infra/data/mock-idp/`(.gitignore)에 만든다 — TLS CA(`tls-ca.pem`) · 서버 인증서(localhost · mock-idp · 127.0.0.1) · SAML 서명 인증서(`saml-idp.pem`) · OIDC 서명 키 · OIDC 클라이언트 비밀값(`oidc-client-secret`). 모두 CN에 `TEST ONLY`. 폴더를 지우면 다음 시작 때 새로 만든다(API 설정의 인증서도 새 것을 읽게 된다). 폴더가 없으면 Docker가 root 소유로 만들므로 compose의 `mock-idp-data`(root로 한 번 실행)가 폴더 · 파일을 **호스트 API 실행 계정**(`HOST_UID`:`HOST_GID`, 기본 1000:1000) 소유로 맞추고 모의 IdP도 그 UID로 돈다 — 호스트에서 도는 API가 CA · SAML 인증서 · OIDC 비밀값(0600)을 읽어야 하므로 권한을 넓히지 않고 소유자를 맞추는 방법을 택했다(TP4306-R01). **Linux에서 계정 UID가 1000이 아니면** `HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose … up -d`. Docker Desktop(Windows · macOS)은 바인드 소유권을 쓰지 않아 그대로 지나간다. 비밀값 내용은 로그 · 문서에 쓰지 않는다.

| 항목 | 값(기본) |
|---|---|
| 모의 IdP | `https://localhost:18443` — 첫 화면에 사용자 · 거절 사례 표 |
| OIDC | 발급자 `https://localhost:18443` · discovery `/.well-known/openid-configuration` · JWKS `/oidc/jwks` · code + PKCE(S256 필수) · client_id `neodb-dev` · 비밀값 `client_secret_basic`/`post` · redirect_uri는 localhost 아무 주소(목록은 `MOCK_OIDC_REDIRECT_URIS`) |
| SAML | IdP entityID `https://localhost:18443/saml/metadata` · metadata 같은 주소 · SSO `/saml/sso`(HTTP-Redirect · POST 요청) → ACS로 HTTP-POST 응답 · 응답 · 단언 둘 다 RSA-SHA256 서명 · NameID = 불변 식별자 sub(persistent — 302 계약 ④, `MOCK_SAML_NAMEID=login`이면 로그인 ID · unspecified → no_subject 확인용) · 속성 uid(= 로그인 ID, **첫 연결 클레임**) · employee_no · displayName · sub |
| Mailpit | SMTP `127.0.0.1:11025`(암호화 없음, 인증 아무 값) · 웹 화면 · API `http://localhost:18025` |

- API(302)에 줄 값 — 모의 IdP의 TLS는 시험 전용 CA라 **API 프로세스에 `NODE_EXTRA_CA_CERTS=<저장소>/infra/data/mock-idp/tls-ca.pem`**. 비밀 참조 범위(D-136 ③) 때문에 `NEODB_SECRETS_DIR=<저장소>/infra/data/mock-idp`. SAML: IdP 주소 `https://localhost:18443/saml/sso` · `NEODB_SSO_ISSUER=https://localhost:18443/saml/metadata` · `NEODB_SSO_SP_ENTITY_ID`(우리 SP 이름, 예 `urn:neodb:dev:sp`) · `NEODB_SSO_IDP_CERT_FILE=…/saml-idp.pem` · **연결 클레임 `NEODB_SSO_ID_CLAIM=uid`**(설정 › 인증 idClaim — 비우면 NameID = 불변 식별자라 로그인 ID와 맞지 않는다). OIDC: IdP 주소 · 발급자 `https://localhost:18443` · `NEODB_SSO_CLIENT_ID=neodb-dev` · `NEODB_SSO_CLIENT_SECRET_FILE=…/oidc-client-secret` · `NEODB_PUBLIC_URL`(우리 바깥 주소). 같은 값을 `e2e/fixtures/mock-idp.ts` `mockIdpSsoEnv()`가 돌려준다(경로만).
- 메일(설정 › 기관 SMTP): 서버 `127.0.0.1` · 포트 `11025` · 보안 없음. 컨테이너 안에서 보내면 서버 이름 `mailpit` · 포트 `1025`(같은 compose 망) 또는 `host.docker.internal:11025`.
- 고정 시험 사용자(발급자 + 불변 식별자 sub, 비밀번호 없음 — 로그인 화면에서 고른다). 우리 쪽 SSO 계정(tsso1 · tsso2)은 시험 시드에 아직 없다 — 쓰는 작업(302 · 307)이 만든다.

| 키 | sub | 로그인 ID | 기대 |
|---|---|---|---|
| tsso1 · tsso2 | mock-sub-0001 · 0002 | tsso1 · tsso2 | SSO 계정이면 첫 로그인에 연결 · 그 뒤 로그인 |
| tsso1-reused | mock-sub-9001 | tsso1 | 같은 로그인 ID(SAML uid · OIDC preferred_username) · 다른 불변 식별자(NameID · sub) → tsso1이 먼저 연결된 뒤 link_conflict |
| tadm | mock-sub-0100 | tadm | local 계정 → local_account |
| tstop · texp | mock-sub-0101 · 0102 | tstop · texp | stopped · account_expired |
| nobody | mock-sub-0404 | nobody-sso | unlinked |

- 거절 사례 켜기: ① IdP 로그인 화면의 ‘거절 사례’ 칸(E2E `mockIdpLogin(page, { user, fault })`) ② `POST /_mock/next {"user","fault","proto","key"}` — 다음 요청 한 번은 화면 없이 바로 응답(E2E `mockIdpNext`, key = OIDC client_id · SAML SP entityID로 좁히기) ③ SAML IdP 주소 쿼리 `?mock_user=…&mock_fault=…`. 비우기 `POST /_mock/reset`, 상태 `GET /_mock/state`.

| 거절 사례 | SAML | OIDC | 우리 쪽 원인(SsoFailReason) |
|---|---|---|---|
| bad_signature | 서명 뒤 NameID를 바꿈 | JWKS에 없는 키로 서명 | signature |
| unsigned | 서명 없음 | — | signature |
| expired | 단언 · 확인 데이터 NotOnOrAfter 지남 | exp 지남 | assertion_expired |
| wrong_audience · wrong_issuer | Audience · Issuer 다름 | aud · iss 다름 | audience · issuer |
| in_response_to_mismatch | 요청과 다른 InResponseTo | — | in_response_to |
| replay | 직전 정상 응답의 단언 ID · 사용자를 그대로 두고 **이번 흐름의 InResponseTo**로 다시 서명(InResponseTo 검사는 지나고 단언 ID 재생 검사에서 걸림) | — | replay |
| nonce_mismatch · nonce_reuse | — | 다른 nonce · 직전 흐름 nonce | nonce |
| sub_mismatch | — | ID 토큰에 연결 클레임(preferred_username · name · employee_no)을 넣지 않아 콜백이 UserInfo를 읽게 하고, UserInfo sub ≠ ID 토큰 sub | subject_mismatch |
| idp_error | Status Responder/AuthnFailed | `error=access_denied` | idp_error |

- E2E: 브라우저는 시험 CA를 모르므로 SSO 시험 파일에 `test.use({ ignoreHTTPSErrors: true })`. 메일은 `e2e/fixtures/mailpit.ts`(`waitForMail({ to, subject })` · `findMail` · `readMail` · `clearMail` — 다른 worktree와 수신기를 같이 쓰므로 비우기보다 받는 사람 · 제목 · `since`로 좁힌다). 주소는 `MOCK_IDP_URL` · `MOCK_IDP_CA_FILE` · `MAILPIT_URL`로 바꾼다.
- 시험: `npx vitest run scripts/test/mock-idp.test.ts` — 같은 프로세스에서 모의 IdP를 띄워 apps/api가 쓰는 `@node-saml/node-saml` · `jose`로 정상은 통과 · 거절 사례는 실패를 확인한다.

## 구성 (B0 지금)
| 위치 | 내용 |
|---|---|
| `packages/domain` | 역할 · 소속 · 결재 단계 · 정책 타입, 화면 이름(ROLE_NAME) |
| `packages/rules` | 권한표 PERMS · `canUser` · `canUserAct`(자기 승인 · 위임 · 독립성) · `lineGaps` · `canUserSeeDoc` — 목업 `app.js`에서 순수 함수로 옮김, 테스트 15건 |
| `packages/db` | Drizzle 스키마(`iam` 계정 · 역할 · 담당 · 세션 · 예약 ID, `audit.events`) · 마이그레이션 · 시드 |
| `apps/api` | NestJS(Fastify) — `/healthz` · `/readyz` · `POST /auth/login|logout|password` · `GET /auth/me` · `GET /audit`, 전역 가드(세션 · 같은 출처 쓰기 · 임시 비밀번호 전용 세션 · `@Can` 권한) |
| `infra/docker-compose.dev.yml` | 개발용 PostgreSQL(역할 비밀번호 환경 변수 · 초기화 SQL · 설정 파일) |
| `infra/postgres` | `postgresql.conf`(운영 §6.1) · `postgresql.dev.conf`(개발) · `initdb/10-roles.sql` · `initdb/20-database.sql`(역할 4개 · DB 소유 · 접속) |

## API 동작 (확인함)
- 로그인: 비밀번호를 먼저 확인 — 틀리면 없는 ID · 잠김 · 중지와 상관없이 ‘ID 또는 비밀번호가 맞지 않습니다’. 5회 틀리면 10분 잠김.
- 세션: httpOnly 쿠키 `neodb_sid`, 토큰 원문은 저장하지 않고 SHA-256만. 유휴 30분 · 절대 12시간. `users.sess_rev`가 오르면(권한 회수 · 중지 · 비밀번호 변경) 열린 세션이 모두 끝난다.
- 임시 비밀번호: 로그인은 되지만 비밀번호 변경 · 로그아웃 · `/me`만 된다(24시간 · 첫 로그인 변경).
- 권한 거부: 403 `{ code: 'forbidden', message: '{역할}만 할 수 있습니다 — {할 수 있는 일}' }`.
- 감사: 로그인 · 실패 · 잠김 · 비밀번호 변경 · 최초 관리자 발급이 `audit.events`에 남는다.

## 다음 (B0 남은 일)
- `apps/collab`(Hocuspocus — 세션 인증 · 조회 전용 · 쓰기 고정 스파이크), `apps/worker`(pg-boss), `apps/web`(목업 → React 셸)
- 운영 compose · nginx · 오프라인 설치 묶음 · 백업/복원 리허설 · CI
