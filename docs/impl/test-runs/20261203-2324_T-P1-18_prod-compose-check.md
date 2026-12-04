# T-P1-18 운영 compose 기동 점검

- 판정: **통과** — 확인 132건 · 통과 132 · 실패 0
- 실행: `node scripts/prod-compose-check.mjs --record docs/impl/test-runs/20261203-2324_T-P1-18_prod-compose-check.md` · 2026-12-03T23:25:28Z · 커밋 a81d1d3e67132093daa9e7e6ea94f6609ffd64fe · Docker 29.8.2 · Compose 5.5.1
- 대상: 이미지 태그 `0.1.0-b20261203` · compose `infra/compose.prod.yml` · 시험 프로젝트 `neodb-t18check-20261203t232458-68a60e`(운영 이름 neodb와 따로)
- 자원 · 설정: 운영 값 그대로(덮어쓰기 파일 없음)
- 비밀 파일 권한 방식: `NEODB_PERMS_CHECK=warn` (마운트에서 본 모드 · UID = 555 0 · 555 0)
- 이미지 `neodb/api:0.1.0-b20261203`: 464MB · 사용자 1000:1000 · sha256:ce696b230fdc…
- 이미지 `neodb/postgres:0.1.0-b20261203`: 670MB · 사용자 999:999 · sha256:3461c2a41772…

| # | 항목 | 결과 | 확인 수 |
|---|---|---|---|
| ⓪ | 준비 — 이미지 있음 · 시험 프로젝트 잔여물 없음 · 임시 비밀 파일 | 통과 | 8/8 |
| ① | compose config — 필수 변수 · 정책 | 통과 | 5/5 |
| 기동 | docker compose -p neodb-t18check-20261203t232458-68a60e up -d → api healthy 대기 | 통과 | 2/2 |
| ② | db-migrate 종료 코드 0 · 마이그레이션 기록 소유 neodb_owner | 통과 | 6/6 |
| ③ | api 2개 /readyz 200 · compose 상태 healthy | 통과 | 6/6 |
| ④ | api의 DB 사용자 = neodb_app(슈퍼유저 아님) · audit.events 수정 거부 · 역할 비밀번호 = SCRAM 검증값 | 통과 | 12/12 |
| ⑤ | 비루트 · 읽기 전용 루트 · /tmp 쓰기 · 권한(capabilities) 0 · no-new-privileges · 자원 제한 · 로그 드라이버 | 통과 | 39/39 |
| ⑥ | 망 분리 — DB는 net-data에만 · net-data 바깥 차단 · 게시 포트 0 | 통과 | 15/15 |
| ⑦ | 비밀값 — inspect · history · 라벨 · config · 로그에 없음 · 파일 권한 · 진입 스크립트 오류 경로 | 통과 | 21/21 |
| ⑧ | 이미지 내용 — 소스 · 개발 도구 · .env 없음 · OCI 라벨 7개 · 크기 | 통과 | 11/11 |
| ⑨ | 정리 — docker compose -p neodb-t18check-20261203t232458-68a60e down -v --remove-orphans · 잔여물 0 · 개발 DB 그대로 | 통과 | 7/7 |

## ⓪ 준비 — 이미지 있음 · 시험 프로젝트 잔여물 없음 · 임시 비밀 파일

- 통과 — 이미지 neodb/api:0.1.0-b20261203 `없으면 node scripts/prod-images.mjs 먼저`
- 통과 — 이미지 neodb/postgres:0.1.0-b20261203 `없으면 node scripts/prod-images.mjs 먼저`
- 통과 — 같은 이름의 컨테이너 없음
- 통과 — 같은 이름의 볼륨 없음
- 통과 — 같은 이름의 네트워크 없음
- 통과 — 개발 DB(neodb-dev-postgres) 상태 기록 `실행 중 여부: running`
- 통과 — 비밀 파일 9개(평문 5 · SCRAM 검증값 4) — 저장소 밖 임시 폴더 `9개`
- 통과 — 비밀 파일 권한 방식 정함: warn `마운트에서 본 모드 · UID = 555 0 · 555 0`

## ① compose config — 필수 변수 · 정책

- 통과 — config 통과(필수 변수 채움)
- 통과 — 정책 표 위반 0
- 통과 — NEODB_VERSION 없으면 실패 `종료 코드 1`
- 통과 — NEODB_SECRETS_DIR 없으면 실패 `종료 코드 1`
- 통과 — config 출력에 비밀값 없음

## 기동 docker compose -p neodb-t18check-20261203t232458-68a60e up -d → api healthy 대기

- 통과 — up -d 종료 코드 0 ` Container neodb-t18check-20261203t232458-68a60e-api-2 Starting  ⏎  Container neodb-t18check-20261203t232458-68a60e-api-2 Started  ⏎  Container neodb-t18check-20261203t232458-68a60e-api-1 Starting  ⏎  Container neodb-t18check-20261203t232458-68a60e-api-1 Started`
- 통과 — api 2개 running · healthy `running healthy / running healthy`

## ② db-migrate 종료 코드 0 · 마이그레이션 기록 소유 neodb_owner

- 통과 — db-migrate 종료(exited) · 코드 0 `exited 0`
- 통과 — 재시작 정책 no `no`
- 통과 — 로그: 소유 계정 주소로 실행 `마이그레이션을 적용했습니다 ⏎ neodb-entrypoint: 경고 — 비밀 파일 권한이 맞지 않습니다(지금 모드 555 · 소유 UID 0 — 이 컨테이너 UID 1000 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-owner`
- 통과 — 마이그레이션 기록 3건 · 기록 표 소유 neodb_owner `3 neodb_owner`
- 통과 — 모든 업무 · 감사 표 소유 neodb_owner `neodb_owner`
- 통과 — DB 소유 neodb_owner

## ③ api 2개 /readyz 200 · compose 상태 healthy

- 통과 — neodb-t18check-20261203t232458-68a60e-api-1 /readyz 200 · db up `{"status":200,"body":{"ok":true,"db":"up","sessRev":"listening"}}`
- 통과 — neodb-t18check-20261203t232458-68a60e-api-1 healthy
- 통과 — neodb-t18check-20261203t232458-68a60e-api-2 /readyz 200 · db up `{"status":200,"body":{"ok":true,"db":"up","sessRev":"listening"}}`
- 통과 — neodb-t18check-20261203t232458-68a60e-api-2 healthy
- 통과 — compose ps: postgres 1 · api 2 실행 · 모두 healthy `neodb-t18check-20261203t232458-68a60e-api-1=healthy, neodb-t18check-20261203t232458-68a60e-api-2=healthy, neodb-t18check-20261203t232458-68a60e-postgres=healthy`
- 통과 — compose ps: 게시 포트 0 `neodb-t18check-20261203t232458-68a60e-api-1:0, neodb-t18check-20261203t232458-68a60e-api-2:0, neodb-t18check-20261203t232458-68a60e-postgres:0`

## ④ api의 DB 사용자 = neodb_app(슈퍼유저 아님) · audit.events 수정 거부 · 역할 비밀번호 = SCRAM 검증값

- 통과 — pg_stat_activity: 원격 연결은 api 두 컨테이너 주소 · 모두 neodb_app `neodb-t18check-20261203t232458-68a60e-api-2 neodb_app ×2 / neodb-t18check-20261203t232458-68a60e-api-1 neodb_app ×2`
- 통과 — neodb_app · neodb_owner 슈퍼유저 아님
- 통과 — 앱 계정 접속: current_user neodb_app · 슈퍼유저 아님 · 소유 주소 없음 `{"ownerUrl":false,"user":"neodb_app","superuser":false,"select":0,"update":"42501","delete":"42501","ddl":"42501"}`
- 통과 — audit.events SELECT 허용 `0`
- 통과 — audit.events UPDATE 거부(42501) — I-03 `42501`
- 통과 — audit.events DELETE 거부(42501) `42501`
- 통과 — DDL(CREATE TABLE) 거부(42501) `42501`
- 통과 — neodb_owner 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로(F-147)
- 통과 — neodb_app 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로(F-147)
- 통과 — neodb_ro 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로(F-147)
- 통과 — neodb_backup 비밀번호 = 넘긴 SCRAM-SHA-256 검증값 그대로(F-147)
- 통과 — pg_hba: trust 없음(소켓 peer · TCP scram-sha-256) `local:-:peer host:127.0.0.1:scram-sha-256 host:::1:scram-sha-256 local:-:peer host:127.0.0.1:scram-sha-256 host:::1:scram-sha-256 host:all:scram-sha-256`

## ⑤ 비루트 · 읽기 전용 루트 · /tmp 쓰기 · 권한(capabilities) 0 · no-new-privileges · 자원 제한 · 로그 드라이버

- 통과 — postgres: UID 999(루트 아님) · PID 1도 같음 `uid=999 gid=999 pid1=999 `
- 통과 — postgres: 루트 파일 시스템 쓰기 거부(Read-only file system) `touch: cannot touch '/t18probe': Read-only file system`
- 통과 — postgres: /tmp 쓰기 성공 `ok`
- 통과 — postgres: CapEff · CapPrm = 0 `CapEff=0000000000000000 CapPrm=0000000000000000`
- 통과 — postgres: NoNewPrivs = 1 `1`
- 통과 — postgres: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init `ro=true drop=ALL add=null sec=no-new-privileges:true init=true`
- 통과 — postgres: 자원 제한 = compose 값(메모리 12884901888 · CPU 3 · PID 512) `Memory=12884901888 MemorySwap=12884901888 NanoCpus=3000000000 PidsLimit=512`
- 통과 — postgres: 로그 드라이버 local · 100m × 10 `{"Type":"local","Config":{"max-file":"10","max-size":"100m"}}`
- 통과 — postgres: 재시작 정책 always `always`
- 통과 — api-1: UID 1000(루트 아님) · PID 1도 같음 `uid=1000 gid=1000 pid1=1000 `
- 통과 — api-1: 루트 파일 시스템 쓰기 거부(Read-only file system) `touch: cannot touch '/t18probe': Read-only file system`
- 통과 — api-1: /tmp 쓰기 성공 `ok`
- 통과 — api-1: CapEff · CapPrm = 0 `CapEff=0000000000000000 CapPrm=0000000000000000`
- 통과 — api-1: NoNewPrivs = 1 `1`
- 통과 — api-1: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init `ro=true drop=ALL add=null sec=no-new-privileges:true init=true`
- 통과 — api-1: 자원 제한 = compose 값(메모리 1073741824 · CPU 1 · PID 256) `Memory=1073741824 MemorySwap=1073741824 NanoCpus=1000000000 PidsLimit=256`
- 통과 — api-1: 로그 드라이버 local · 100m × 10 `{"Type":"local","Config":{"max-file":"10","max-size":"100m"}}`
- 통과 — api-1: 재시작 정책 always `always`
- 통과 — api-2: UID 1000(루트 아님) · PID 1도 같음 `uid=1000 gid=1000 pid1=1000 `
- 통과 — api-2: 루트 파일 시스템 쓰기 거부(Read-only file system) `touch: cannot touch '/t18probe': Read-only file system`
- 통과 — api-2: /tmp 쓰기 성공 `ok`
- 통과 — api-2: CapEff · CapPrm = 0 `CapEff=0000000000000000 CapPrm=0000000000000000`
- 통과 — api-2: NoNewPrivs = 1 `1`
- 통과 — api-2: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init `ro=true drop=ALL add=null sec=no-new-privileges:true init=true`
- 통과 — api-2: 자원 제한 = compose 값(메모리 1073741824 · CPU 1 · PID 256) `Memory=1073741824 MemorySwap=1073741824 NanoCpus=1000000000 PidsLimit=256`
- 통과 — api-2: 로그 드라이버 local · 100m × 10 `{"Type":"local","Config":{"max-file":"10","max-size":"100m"}}`
- 통과 — api-2: 재시작 정책 always `always`
- 통과 — db-migrate: UID 1000(루트 아님) · PID 1도 같음 `uid=1000 gid=1000 pid1=1000 `
- 통과 — db-migrate: 루트 파일 시스템 쓰기 거부(Read-only file system) `touch: cannot touch '/t18probe': Read-only file system`
- 통과 — db-migrate: /tmp 쓰기 성공 `ok`
- 통과 — db-migrate: CapEff · CapPrm = 0 `CapEff=0000000000000000 CapPrm=0000000000000000`
- 통과 — db-migrate: NoNewPrivs = 1 `1`
- 통과 — db-migrate: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init `ro=true drop=ALL add=null sec=no-new-privileges:true init=true`
- 통과 — db-migrate: 자원 제한 = compose 값(메모리 536870912 · CPU 0.5 · PID 128) `Memory=536870912 MemorySwap=536870912 NanoCpus=500000000 PidsLimit=128`
- 통과 — db-migrate: 로그 드라이버 local · 100m × 10 `{"Type":"local","Config":{"max-file":"10","max-size":"100m"}}`
- 통과 — db-migrate: 재시작 정책 no `no`
- 통과 — postgres: shm_size = compose 값 `1073741824`
- 통과 — postgres: 운영 설정 파일로 떠 있음(shared_buffers 8GB · archive_mode on) `/etc/postgresql/postgresql.conf 8GB on`
- 통과 — api: 업로드 볼륨 /data/files 소유 1000 · 쓰기 성공 `1000 750 files=ok`

## ⑥ 망 분리 — DB는 net-data에만 · net-data 바깥 차단 · 게시 포트 0

- 통과 — neodb-t18check-20261203t232458-68a60e-net-app: internal · 붙은 컨테이너 = [api-1, api-2] `internal=true [neodb-t18check-20261203t232458-68a60e-api-1, neodb-t18check-20261203t232458-68a60e-api-2]`
- 통과 — neodb-t18check-20261203t232458-68a60e-net-data: internal · 붙은 컨테이너 = [api-1, api-2, postgres] `internal=true [neodb-t18check-20261203t232458-68a60e-api-1, neodb-t18check-20261203t232458-68a60e-api-2, neodb-t18check-20261203t232458-68a60e-postgres]`
- 통과 — net-edge: 붙는 서비스가 없어 만들어지지 않음(T-P1-19 자리)
- 통과 — net-app 탐침 → api:4310/readyz 200(탐침이 동작함) `{"api":200,"pgName":"EAI_AGAIN","pgSvc":"EAI_AGAIN","pgTcp":"EAI_AGAIN"}`
- 통과 — net-app 탐침 → neodb-postgres 이름 해석 · 5432 접속 실패 `{"api":200,"pgName":"EAI_AGAIN","pgSvc":"EAI_AGAIN","pgTcp":"EAI_AGAIN"}`
- 통과 — net-app 탐침 → postgres의 net-data 주소로 직접 5432 접속 실패 `{"pgIp":"ENETUNREACH"}`
- 통과 — net-data 탐침 → neodb-postgres:5432 접속 성공(탐침이 동작함) `{"pg":"open","outIp":"ENETUNREACH","outDns":"EAI_AGAIN","outHttp":"EAI_AGAIN"}`
- 통과 — net-data 탐침 → 바깥(1.1.1.1:443 · example.com) 접속 실패 `{"pg":"open","outIp":"ENETUNREACH","outDns":"EAI_AGAIN","outHttp":"EAI_AGAIN"}`
- 통과 — net-app 탐침 → 바깥 접속 실패(internal) `{"outIp":"ENETUNREACH","outHttp":"EAI_AGAIN"}`
- 통과 — 대조 탐침(bridge) 실행됨 `{"outIp":"open"}`
- 통과 — postgres: 게시 포트 0 `바인딩 0`
- 통과 — api-1: 게시 포트 0 `바인딩 0`
- 통과 — api-2: 게시 포트 0 `바인딩 0`
- 통과 — 호스트 127.0.0.1:4310 — 이 스택이 연 포트 아님 `접속 불가(ECONNREFUSED)`
- 통과 — 호스트 127.0.0.1:5432 — 이 스택이 연 포트 아님 `접속 불가(ECONNREFUSED)`

## ⑦ 비밀값 — inspect · history · 라벨 · config · 로그에 없음 · 파일 권한 · 진입 스크립트 오류 경로

- 통과 — 16곳(inspect · 로그 · exec env · history · 이미지 inspect · config)에 비밀값 9개 없음
- 통과 — 컨테이너 설정 · exec 환경에 DATABASE_URL · DATABASE_OWNER_URL · PASSWORD 값 없음
- 통과 — DB 주소는 api 프로세스 환경에만(DATABASE_URL 1 · 소유 주소 0) · PID 1(docker-init)에는 없음 `{"node":"1","owner":"0","init":"0"}`
- 통과 — api: /run/secrets에 neodb-secret-db-app만 `neodb-secret-db-app 555 0`
- 통과 — postgres: /run/secrets에 super + 검증값 4개만(평문 app · owner 없음) `neodb-secret-db-app-scram neodb-secret-db-backup-scram neodb-secret-db-owner-scram neodb-secret-db-ro-scram neodb-secret-db-super 555 0`
- 통과 — 기동 때 권한 방식 warn `마운트에서 본 모드 · UID = 555 0 · 555 0`
- 통과 — 진입(api) 0400 + enforce → 실행 · 주소 꼴 맞음 · 소유 주소 없음 `0 url-ok ⏎ no-owner`
- 통과 — 진입(api) 0444 + enforce → 종료 78 · 실행 안 함 `78 neodb-entrypoint: 비밀 파일 권한이 맞지 않습니다(지금 모드 444 · 소유 UID 1000 — 이 컨테이너 UID 1000 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) 0600 + enforce → 종료 78 `78 neodb-entrypoint: 비밀 파일 권한이 맞지 않습니다(지금 모드 600 · 소유 UID 1000 — 이 컨테이너 UID 1000 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) CRLF로 끝나는 비밀 파일 → 종료 78 `78 neodb-entrypoint: 비밀 파일에 CR(CRLF 줄 끝)이 있습니다 — LF로 저장하거나 줄바꿈 없이 저장하세요: /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) 0444 + warn → 경고 뒤 실행 `0 neodb-entrypoint: 경고 — 비밀 파일 권한이 맞지 않습니다(지금 모드 444 · 소유 UID 1000 — 이 컨테이너 UID 1000 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) 비밀 파일 없음 → 종료 78 `78 neodb-entrypoint: 비밀 파일이 없습니다: /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) 빈 비밀 파일 → 종료 78 `78 neodb-entrypoint: 비밀 파일이 비어 있습니다: /run/secrets/neodb-secret-db-app`
- 통과 — 진입(api) NEODB_DB_ROLE 없음 → 종료 78 `78 neodb-entrypoint: NEODB_DB_ROLE은 app(api) 또는 owner(db-migrate)여야 합니다`
- 통과 — 틀린 소유 비밀번호로 db-migrate → 실패(28P01) · 출력에 값 없음 `1   code: 28P01`
- 통과 — 진입 스크립트 · 마이그레이션 출력 9건에 넣은 값 없음
- 통과 — 진입(postgres) 0400 + 검증값 → 통과 `0 postgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+5)`
- 통과 — 진입(postgres) 0444 + enforce → 종료 78 `78 neodb-postgres-entrypoint: 비밀 파일 권한이 맞지 않습니다(지금 모드 444 · 소유 UID 999 — 이 컨테이너 UID 999 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-super`
- 통과 — 진입(postgres) 데이터가 있는 볼륨으로 다시 기동 · 0444 + enforce → 종료 78 `78 neodb-postgres-entrypoint: 비밀 파일 권한이 맞지 않습니다(지금 모드 444 · 소유 UID 999 — 이 컨테이너 UID 999 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-super`
- 통과 — 진입(postgres) 검증값 자리에 평문 → 종료 78(F-147 — 평문으로 초기화하지 않음) `78 neodb-postgres-entrypoint: SCRAM-SHA-256 검증값 꼴이 아닙니다(scripts/prod-secrets.mjs로 만든 파일이어야 합니다): /run/secrets/neodb-secret-db-app-scram`
- 통과 — 진입(postgres) 출력 4건에 넣은 값 없음

## ⑧ 이미지 내용 — 소스 · 개발 도구 · .env 없음 · OCI 라벨 7개 · 크기

- 통과 — api 이미지: .env 파일 0 · .ts 파일 0 · 시험 · 문서 폴더 0 `env=0 ts=0 tests=0 `
- 통과 — api 이미지: typescript · vitest · drizzle-kit · react · vite · esbuild · eslint 등 없음
- 통과 — api 이미지: 패키지 관리자(npm · npx · corepack · yarn) 없음 `0`
- 통과 — api 이미지: 마이그레이션 SQL 3개 · 기록 파일 · migrate 스크립트(시험 계정 시드 없음) `sql=3 journal=ok scripts=migrate.js,seed.js,`
- 통과 — api 이미지: workspace 연결 api · db · domain · rules `api,db,domain,rules,`
- 통과 — api 이미지: Node 26.14.x · NODE_ENV=production · 코드 소유 root(실행 UID가 못 고침) · argon2 네이티브 모듈 동작 `node=v26.14.0 env=production owner=0 argon2=true`
- 통과 — postgres 이미지: 초기화 파일 4개(00 · 10 · 15 · 20) · 실행 권한 없음(소싱) · CRLF 0 `initdb=00-neodb-role-secrets.sh,10-roles.sql,15-neodb-role-secrets-unset.sh,20-database.sql, exec=0 crlf=0`
- 통과 — postgres 이미지: postgresql.conf = 저장소 운영 설정(LF 기준 해시) · PostgreSQL 18 `conf 같음 postgres (PostgreSQL) 18.7 (Debian 18.7-1.pgdg13+5)`
- 통과 — postgres 이미지: gosu 없음(루트로 시작해 사용자를 바꾸는 길 없음) `0`
- 통과 — neodb/api:0.1.0-b20261203: OCI 라벨 7개 · version = 태그 · linux/amd64
- 통과 — neodb/postgres:0.1.0-b20261203: OCI 라벨 7개 · version = 태그 · linux/amd64

## ⑨ 정리 — docker compose -p neodb-t18check-20261203t232458-68a60e down -v --remove-orphans · 잔여물 0 · 개발 DB 그대로

- 통과 — down -v 종료 코드 0 ` Network neodb-t18check-20261203t232458-68a60e-net-app Removed  ⏎  Network neodb-t18check-20261203t232458-68a60e-net-data Removed`
- 통과 — 임시 비밀 폴더 지움
- 통과 — 시험 프로젝트 컨테이너 잔여물 0
- 통과 — 시험 프로젝트 볼륨 잔여물 0
- 통과 — 시험 프로젝트 네트워크 잔여물 0
- 통과 — 개발 DB(neodb-dev-postgres) 그대로(같은 컨테이너 · 같은 시작 시각)
- 통과 — 점검 전 이름 있는 볼륨 17개 · 네트워크 15개가 모두 남아 있음

## 참고

- 이 호스트의 마운트는 비밀 파일을 '555 0 · 555 0'(모드 UID)로 보여 0400 · 소비 UID 소유를 실을 수 없다 — 기동은 NEODB_PERMS_CHECK=warn으로 돌렸다(운영 기본 enforce는 ⑦의 진입 스크립트 시험으로만 확인)
- 대조: 기본 bridge 네트워크의 같은 탐침은 1.1.1.1:443 = open(이 PC가 인터넷에 닿으면 open — 닿지 않는 PC면 ‘바깥 접속 실패’ 확인은 internal 설정으로만 뒷받침된다)
- api 프로세스 자신의 환경(/proc/<pid>/environ)에는 DATABASE_URL이 있다 — 앱이 환경 변수로 읽는 구조라 피할 수 없고, 같은 UID · 루트만 읽을 수 있다. docker inspect · docker exec env · PID 1에는 없다
- 점검하는 동안 이름 없는 볼륨 1개가 사라졌다 — 이 점검이 만든 것이 아니다(점검 전부터 있던 것, 같은 Docker를 쓰는 다른 작업의 임시 볼륨)

## 이미지 · SBOM · 스캔 (node scripts/prod-images.mjs --scan — 같은 커밋)

- 이미지 목록: `dist/images/images.json`(git 제외) — 커밋 a81d1d3e67132093daa9e7e6ea94f6609ffd64fe · 수정 없음(dirty false) · linux/amd64 · Docker 29.8.2
- `neodb/api:0.1.0-b20261203`: 464MB · 사용자 1000:1000 · 기반 `node:26.14-trixie-slim@sha256:0266f6c9d930…`(여러 플랫폼 목록 다이제스트) · ID sha256:ce696b230fdc…
- `neodb/postgres:0.1.0-b20261203`: 670MB · 사용자 999:999 · 기반 `postgres:18.7@sha256:64c8b0d31e4a…`(여러 플랫폼 목록 다이제스트) · ID sha256:3461c2a41772…
- SBOM `dist/images/sbom/neodb-api_0.1.0-b20261203.cdx.json`: CycloneDX 1.7 · 구성 요소 2774개(npm 120 · deb 80 · generic 1 · operating-system 1 · file 2572) · 1041KB · syft 1.57.2(네트워크 없는 컨테이너)
- SBOM `dist/images/sbom/neodb-postgres_0.1.0-b20261203.cdx.json`: CycloneDX 1.7 · 구성 요소 8030개(deb 148 · operating-system 1 · file 7881) · 2505KB · syft 1.57.2(네트워크 없는 컨테이너)
- 스캔 `neodb/api:0.1.0-b20261203`: **고위험(High + Critical) 74건** — 고칠 판이 있는 것 0건 · High 74 · Medium 67 · Negligible 54 · Low 12 · Unknown 3 · grype 0.122.1 · 취약점 DB 2026-12-03T06:27:31Z
- 스캔 `neodb/postgres:0.1.0-b20261203`: **고위험(High + Critical) 110건** — 고칠 판이 있는 것 0건 · Negligible 116 · High 109 · Medium 110 · Critical 1 · Low 34 · Unknown 7 · grype 0.122.1 · 취약점 DB 2026-12-03T06:27:31Z
- 판정: **I-04 인수 기준 ‘이미지 스캔 고위험 0’은 미충족**(스캔은 실행됨). 고위험은 모두 기반 이미지의 Debian 패키지이고 배포판이 고치지 않기로 한 것(wont-fix)이다 — npm 의존성 고위험 0. 처리(기반 교체 · 허용 목록 · 고칠 판 있는 것만 세기)는 조정자 결정 · CI I-09.
