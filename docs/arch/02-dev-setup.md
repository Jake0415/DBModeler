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
npm run db:migrate            # packages/db/migrations 적용
npm run db:seed               # 최초 관리자(admin) — 임시 비밀번호를 한 번만 출력, 24시간
```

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

## worktree (Orca 작업)
- 준비: `scripts/worktree-env.ps1`(Orca 설정 스크립트 `-Seed -TestAccounts`) — worktree 전용 DB · 포트 · `.env`와 **의존성 접합**. main 체크아웃에서는 실행되지 않는다.
- 의존성: Orca는 루트 `node_modules`만 main 체크아웃으로 접합한다. 스크립트가 main에 있는 `apps/*/node_modules` · `packages/*/node_modules`(루트로 끌어올려지지 않은 의존성 — F-059 정리 뒤 지금은 없음, 안전망으로 남김)를 같은 경로에 접합(Junction)으로 만든다. 다시 실행해도 그대로(멱등)이다. ‘main 접합’ = 접합(Junction)이고 대상이 main 체크아웃의 같은 상대 경로 `node_modules`인 것 — 만들기와 떼기가 같은 판정을 쓴다. 그 밖(실제 폴더 · 다른 곳을 가리키는 접합 · 심볼릭 링크)은 건드리지 않고 경고만 낸다. DB · `.env`는 두고 접합만 맞추려면 `-ModulesOnly`.
- 의존성 판 정리(F-059, 2026-12-02): `npm dedupe` + lock 재생성으로 tslib 2.9.1 · find-my-way 9.10.2 · light-my-request 6.8.1 · `@nestjs/*` · file-type 22.3.0을 루트 한 판으로 맞췄다(판은 올림만). 깨끗한 `npm ci` 뒤 `apps/api/node_modules`는 생기지 않는다 — 다시 생기면 lock이 갈린 것이니 계약 담당에게 알린다.
- main에 새 워크스페이스 안쪽 `node_modules`가 생기면(main에서 `npm install` 뒤) worktree에서 `-ModulesOnly`를 다시 실행한다.
- `-Drop`(아카이브 후크 — `orca worktree rm --run-hooks`)은 DB를 지우기 전에 **main 접합만** 떼어 낸다. 비재귀 삭제라 접합 대상(main 쪽 폴더)은 지워지지 않는다. 실제 폴더는 경고만 하고 그대로(worktree와 함께 지워진다). 다른 곳을 가리키는 접합 · 심볼릭 링크 · 떼지 못한 접합이 남으면 **DB를 지우지 않고 실패**한다 — 후크가 실패하면 Orca가 폴더 삭제를 멈추므로 링크 대상이 지워지지 않는다. 경고에 나온 링크를 `rmdir <경로>`(`/s` 없이)로 떼어 낸 뒤 다시 지운다. 접합을 손으로 지울 때도 `rmdir <경로>`(`/s` 없이)로.
- 스위치 조합: 모드는 하나만(기본 · `-ModulesOnly` · `-Drop` · `-Prune`). `-Reset` · `-Seed` · `-NoMigrate` · `-Adopt` · `-TestAccounts`는 기본 실행에서만, `-Name`은 기본 · `-Drop`에서만, `-Target`은 `-Prune`에서만(필수) 쓴다. 맞지 않는 조합은 아무것도 바꾸기 전에(접합 · Docker · `.env` 전) 종료 코드 1로 거부한다. main 체크아웃에서는 `-Prune`만 실행된다.

## 구성 (B0 지금)
| 위치 | 내용 |
|---|---|
| `packages/domain` | 역할 · 소속 · 결재 단계 · 정책 타입, 화면 이름(ROLE_NAME) |
| `packages/rules` | 권한표 PERMS · `canUser` · `canUserAct`(자기 승인 · 위임 · 독립성) · `lineGaps` · `canUserSeeDoc` — 목업 `app.js`에서 순수 함수로 옮김, 테스트 15건 |
| `packages/db` | Drizzle 스키마(`iam` 계정 · 역할 · 담당 · 세션 · 예약 ID, `audit.events`) · 마이그레이션 · 시드 |
| `apps/api` | NestJS(Fastify) — `/healthz` · `/readyz` · `POST /auth/login|logout|password` · `GET /auth/me` · `GET /audit`, 전역 가드(세션 · 같은 출처 쓰기 · 임시 비밀번호 전용 세션 · `@Can` 권한) |
| `infra/docker-compose.dev.yml` | 개발용 PostgreSQL |

## API 동작 (확인함)
- 로그인: 비밀번호를 먼저 확인 — 틀리면 없는 ID · 잠김 · 중지와 상관없이 ‘ID 또는 비밀번호가 맞지 않습니다’. 5회 틀리면 10분 잠김.
- 세션: httpOnly 쿠키 `neodb_sid`, 토큰 원문은 저장하지 않고 SHA-256만. 유휴 30분 · 절대 12시간. `users.sess_rev`가 오르면(권한 회수 · 중지 · 비밀번호 변경) 열린 세션이 모두 끝난다.
- 임시 비밀번호: 로그인은 되지만 비밀번호 변경 · 로그아웃 · `/me`만 된다(24시간 · 첫 로그인 변경).
- 권한 거부: 403 `{ code: 'forbidden', message: '{역할}만 할 수 있습니다 — {할 수 있는 일}' }`.
- 감사: 로그인 · 실패 · 잠김 · 비밀번호 변경 · 최초 관리자 발급이 `audit.events`에 남는다.

## 다음 (B0 남은 일)
- `apps/collab`(Hocuspocus — 세션 인증 · 조회 전용 · 쓰기 고정 스파이크), `apps/worker`(pg-boss), `apps/web`(목업 → React 셸)
- 운영 compose · nginx · 오프라인 설치 묶음 · 백업/복원 리허설 · CI
