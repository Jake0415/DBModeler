# 운영 compose 기동 점검(T-P1-18 · T-P1-19)

- 판정: **통과** — 확인 182건 · 통과 182 · 실패 0
- 실행: `node scripts/prod-compose-check.mjs --record docs/impl/test-runs/20261204-1025_T-P1-19_prod-compose-check-수정1.md` · 2026-12-04T01:26:58Z · 커밋 5cafef2713077bbec2531be40b35e08dfd42e6a9 · Docker 29.8.2 · Compose 5.5.1
- 대상: 이미지 태그 `0.1.0-b20261204` · compose `infra/compose.prod.yml` · 시험 프로젝트 `neodb-t18check-20261204t012512-9d5e8f`(운영 이름 neodb와 따로)
- 자원 · 설정: 운영 값 그대로(덮어쓰기 파일 없음)
- 비밀 파일 권한 방식: `NEODB_PERMS_CHECK=warn` (마운트에서 본 모드 · UID = 555 0 · 555 0)
- neodb-web(T-P1-19): 게시 127.0.0.1:56866(443 자리) · :56867(80 자리) · net-app 10.231.115.0/24 · web(신뢰 프록시) 10.231.115.10
- 이미지 `neodb/api:0.1.0-b20261204`: 464MB · 사용자 1000:1000 · sha256:cde95eaa147a…
- 이미지 `neodb/postgres:0.1.0-b20261204`: 670MB · 사용자 999:999 · sha256:b728ddb96d43…
- 이미지 `neodb/web:0.1.0-b20261204`: 103MB · 사용자 101:101 · sha256:339381e9aa46…

| # | 항목 | 결과 | 확인 수 |
|---|---|---|---|
| ⓪ | 준비 — 이미지 있음 · 시험 프로젝트 잔여물 없음 · 임시 비밀 파일 | 통과 | 11/11 |
| ① | compose config — 필수 변수 · 정책 | 통과 | 5/5 |
| 기동 | docker compose -p neodb-t18check-20261204t012512-9d5e8f up -d → api healthy 대기 | 통과 | 2/2 |
| ② | db-migrate 종료 코드 0 · 마이그레이션 기록 소유 neodb_owner | 통과 | 6/6 |
| ③ | api 2개 /readyz 200 · compose 상태 healthy | 통과 | 6/6 |
| ④ | api의 DB 사용자 = neodb_app(슈퍼유저 아님) · audit.events 수정 거부 · 역할 비밀번호 = SCRAM 검증값 | 통과 | 12/12 |
| ⑤ | 비루트 · 읽기 전용 루트 · /tmp 쓰기 · 권한(capabilities) 0 · no-new-privileges · 자원 제한 · 로그 드라이버 | 통과 | 48/48 |
| ⑥ | 망 분리 — DB는 net-data에만 · net-data 바깥 차단 · 게시 포트는 web의 443 · 80 자리만 | 통과 | 17/17 |
| ⑦ | 비밀값 — inspect · history · 라벨 · config · 로그에 없음 · 파일 권한 · 진입 스크립트 오류 경로 | 통과 | 21/21 |
| ⑧ | 이미지 내용 — 소스 · 개발 도구 · .env 없음 · OCI 라벨 7개 · 크기 | 통과 | 14/14 |
| ⑩ | neodb-web(nginx) — nginx -t · TLS · 화면 · 80→443 · /api · 보안 헤더 · 요청 ID · 429 · 413 · SSE · WS · 위조 XFF · CSP(Chromium) | 통과 | 33/33 |
| ⑨ | 정리 — docker compose -p neodb-t18check-20261204t012512-9d5e8f down -v --remove-orphans · 잔여물 0 · 개발 DB 그대로 | 통과 | 7/7 |

## ⓪ 준비 — 이미지 있음 · 시험 프로젝트 잔여물 없음 · 임시 비밀 파일

- 통과 — 이미지 neodb/api:0.1.0-b20261204 `없으면 node scripts/prod-images.mjs 먼저`
- 통과 — 이미지 neodb/postgres:0.1.0-b20261204 `없으면 node scripts/prod-images.mjs 먼저`
- 통과 — 이미지 neodb/web:0.1.0-b20261204 `없으면 node scripts/prod-images.mjs 먼저`
- 통과 — 같은 이름의 컨테이너 없음
- 통과 — 같은 이름의 볼륨 없음
- 통과 — 같은 이름의 네트워크 없음
- 통과 — 개발 DB(neodb-dev-postgres) 상태 기록 `실행 중 여부: running`
- 통과 — 비밀 파일 9개(평문 5 · SCRAM 검증값 4) — 저장소 밖 임시 폴더 `9개`
- 통과 — 시험 TLS 인증서 · 키(자체 서명 P-256 · 2일, localhost · 127.0.0.1) — 같은 임시 폴더 `6E:C2:F0:6A:DE:46:3E:39:8A:90:95:F8:BC:CA:78:2E:FD:13:14:DD:C8:6F:24:81:5B:35:77:01:2A:A9:E5:CC`
- 통과 — neodb-web 게시 127.0.0.1:56866(443 자리) · :56867(80 자리) · net-app 10.231.115.0/24 · web 10.231.115.10
- 통과 — 비밀 파일 권한 방식 정함: warn `마운트에서 본 모드 · UID = 555 0 · 555 0`

## ① compose config — 필수 변수 · 정책

- 통과 — config 통과(필수 변수 채움)
- 통과 — 정책 표 위반 0
- 통과 — NEODB_VERSION 없으면 실패 `종료 코드 1`
- 통과 — NEODB_SECRETS_DIR 없으면 실패 `종료 코드 1`
- 통과 — config 출력에 비밀값 없음

## 기동 docker compose -p neodb-t18check-20261204t012512-9d5e8f up -d → api healthy 대기

- 통과 — up -d 종료 코드 0 ` Container neodb-t18check-20261204t012512-9d5e8f-api-1 Healthy  ⏎  Container neodb-t18check-20261204t012512-9d5e8f-api-2 Healthy  ⏎  Container neodb-t18check-20261204t012512-9d5e8f-web Starting  ⏎  Container neodb-t18check-20261204t012512-9d5e8f-web Started`
- 통과 — api 2개 · web running · healthy `running healthy / running healthy / running healthy`

## ② db-migrate 종료 코드 0 · 마이그레이션 기록 소유 neodb_owner

- 통과 — db-migrate 종료(exited) · 코드 0 `exited 0`
- 통과 — 재시작 정책 no `no`
- 통과 — 로그: 소유 계정 주소로 실행 `마이그레이션을 적용했습니다 ⏎ neodb-entrypoint: 경고 — 비밀 파일 권한이 맞지 않습니다(지금 모드 555 · 소유 UID 0 — 이 컨테이너 UID 1000 소유 · 모드 0400이어야 합니다): /run/secrets/neodb-secret-db-owner`
- 통과 — 마이그레이션 기록 3건 · 기록 표 소유 neodb_owner `3 neodb_owner`
- 통과 — 모든 업무 · 감사 표 소유 neodb_owner `neodb_owner`
- 통과 — DB 소유 neodb_owner

## ③ api 2개 /readyz 200 · compose 상태 healthy

- 통과 — neodb-t18check-20261204t012512-9d5e8f-api-1 /readyz 200 · db up `{"status":200,"body":{"ok":true,"db":"up","sessRev":"listening"}}`
- 통과 — neodb-t18check-20261204t012512-9d5e8f-api-1 healthy
- 통과 — neodb-t18check-20261204t012512-9d5e8f-api-2 /readyz 200 · db up `{"status":200,"body":{"ok":true,"db":"up","sessRev":"listening"}}`
- 통과 — neodb-t18check-20261204t012512-9d5e8f-api-2 healthy
- 통과 — compose ps: postgres 1 · api 2 · web 1 실행 · 모두 healthy `neodb-t18check-20261204t012512-9d5e8f-api-1=healthy, neodb-t18check-20261204t012512-9d5e8f-api-2=healthy, neodb-t18check-20261204t012512-9d5e8f-postgres=healthy, neodb-t18check-20261204t012512-9d5e8f-web=healthy`
- 통과 — compose ps: 게시 포트는 web의 443 · 80 자리 둘뿐(127.0.0.1) · 나머지 0 `neodb-t18check-20261204t012512-9d5e8f-api-1:[], neodb-t18check-20261204t012512-9d5e8f-api-2:[], neodb-t18check-20261204t012512-9d5e8f-postgres:[], neodb-t18check-20261204t012512-9d5e8f-web:[127.0.0.1:56866->8443 127.0.0.1:56867->8080]`

## ④ api의 DB 사용자 = neodb_app(슈퍼유저 아님) · audit.events 수정 거부 · 역할 비밀번호 = SCRAM 검증값

- 통과 — pg_stat_activity: 원격 연결은 api 두 컨테이너 주소 · 모두 neodb_app `neodb-t18check-20261204t012512-9d5e8f-api-1 neodb_app ×2 / neodb-t18check-20261204t012512-9d5e8f-api-2 neodb_app ×2`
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
- 통과 — web: UID 101(루트 아님) · PID 1도 같음 `uid=101 gid=101 pid1=101 `
- 통과 — web: 루트 파일 시스템 쓰기 거부(Read-only file system) `touch: /t18probe: Read-only file system`
- 통과 — web: /tmp 쓰기 성공 `ok`
- 통과 — web: CapEff · CapPrm = 0 `CapEff=0000000000000000 CapPrm=0000000000000000`
- 통과 — web: NoNewPrivs = 1 `1`
- 통과 — web: inspect — ReadonlyRootfs · CapDrop ALL · CapAdd 없음 · no-new-privileges · 비특권 · init `ro=true drop=ALL add=null sec=no-new-privileges:true init=true`
- 통과 — web: 자원 제한 = compose 값(메모리 268435456 · CPU 0.5 · PID 64) `Memory=268435456 MemorySwap=268435456 NanoCpus=500000000 PidsLimit=64`
- 통과 — web: 로그 드라이버 local · 100m × 10 `{"Type":"local","Config":{"max-file":"10","max-size":"100m"}}`
- 통과 — web: 재시작 정책 always `always`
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

## ⑥ 망 분리 — DB는 net-data에만 · net-data 바깥 차단 · 게시 포트는 web의 443 · 80 자리만

- 통과 — neodb-t18check-20261204t012512-9d5e8f-net-app: internal · 붙은 컨테이너 = [api-1, api-2, web] `internal=true [neodb-t18check-20261204t012512-9d5e8f-api-1, neodb-t18check-20261204t012512-9d5e8f-api-2, neodb-t18check-20261204t012512-9d5e8f-web]`
- 통과 — neodb-t18check-20261204t012512-9d5e8f-net-data: internal · 붙은 컨테이너 = [api-1, api-2, postgres] `internal=true [neodb-t18check-20261204t012512-9d5e8f-api-1, neodb-t18check-20261204t012512-9d5e8f-api-2, neodb-t18check-20261204t012512-9d5e8f-postgres]`
- 통과 — neodb-t18check-20261204t012512-9d5e8f-net-edge: internal 아님(게시 포트의 길) · 붙은 컨테이너 = [web] `internal=false [neodb-t18check-20261204t012512-9d5e8f-web]`
- 통과 — web의 net-app 주소 = 10.231.115.10(고정) = api NEODB_TRUST_PROXY `web 10.231.115.10 · api NEODB_TRUST_PROXY=10.231.115.10`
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
- 통과 — web: 게시 = 127.0.0.1의 443 · 80 자리 → 8443 · 8080만 `127.0.0.1:56866->8443/tcp, 127.0.0.1:56867->8080/tcp`
- 통과 — 호스트 127.0.0.1:4310 — 이 스택이 연 포트 아님 `접속 불가(ECONNREFUSED)`
- 통과 — 호스트 127.0.0.1:5432 — 이 스택이 연 포트 아님 `접속 불가(ECONNREFUSED)`

## ⑦ 비밀값 — inspect · history · 라벨 · config · 로그에 없음 · 파일 권한 · 진입 스크립트 오류 경로

- 통과 — 21곳(inspect · 로그 · exec env · history · 이미지 inspect · config)에 비밀값 9개 없음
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
- 통과 — web 이미지: 화면 index.html 있음 · 소스 맵 0 · 진입 스크립트 · 기본 사이트 없음 · node 없음 `maps=0 entry=0 confd=0 index=ok owner=0 node=0 uid=101 nginx version: nginx/1.30.8`
- 통과 — web 이미지: nginx 1.30.x · 실행 UID 101 · 설정 · 화면 root 소유 `uid=101 owner=0 nginx/1.30.8`
- 통과 — neodb/api:0.1.0-b20261204: OCI 라벨 7개 · version = 태그 · linux/amd64
- 통과 — neodb/postgres:0.1.0-b20261204: OCI 라벨 7개 · version = 태그 · linux/amd64
- 통과 — neodb/web:0.1.0-b20261204: OCI 라벨 7개 · version = 태그 · linux/amd64

## ⑩ neodb-web(nginx) — nginx -t · TLS · 화면 · 80→443 · /api · 보안 헤더 · 요청 ID · 429 · 413 · SSE · WS · 위조 XFF · CSP(Chromium)

- 통과 — nginx -t 통과(컨테이너 안 — 비루트 · 읽기 전용 루트 · erd-collab 없음) `nginx: the configuration file /etc/nginx/nginx.conf syntax is ok ⏎ nginx: configuration file /etc/nginx/nginx.conf test is successful`
- 통과 — nginx -T 설정이 03 §4 요점 그대로(checkNginxConf 위반 0)
- 통과 — 이미지 안 설정 = 저장소 infra/nginx(3개 파일)
- 통과 — SSE · WebSocket 1시간 유지 = 설정값(proxy_read_timeout 1h — 실제 1시간 유지 대신 설정 확인) `SSE 1h · WS 1h`
- 통과 — 443: 비밀 파일의 시험 인증서로 응답(지문 같음) `TLSv1.3 지문 같음`
- 통과 — 443: TLS 1.3 · TLS 1.2 연결 · HTTP/2(ALPN h2) `TLSv1.3 · TLSv1.2 · ALPN h2`
- 통과 — 443 /: 화면(index.html · #root) 200 · no-cache `200 <!DOCTYPE html> <html lang="ko" class="frame-fit"> <head> <meta charset="UTF-8" /> <meta name="viewport" content="width= cache-control=no-cache`
- 통과 — 443 SPA 경로(/dictionary/terms): index.html로 200 `200 <!DOCTYPE html> <html lang="ko" class="frame-fit"> <head> <meta charset="UTF-8" /> <meta name="viewport" content="width=`
- 통과 — 443 해시 파일(/assets/*.js): 200 · 오래 캐시(max-age ≥ 1년) · 없는 해시 파일은 404 · 소스 맵 없음 `/assets/index-DFMCPQ9L.js 200 max-age=315360000 · 없는 파일 404 · .map 404`
- 통과 — 80: 301 → https://127.0.0.1:56866/dictionary/terms?x=1(HTTPS 게시 포트 · 같은 경로 · 질의) · 이동한 주소가 화면 200 `301 https://127.0.0.1:56866/dictionary/terms?x=1 → 200`
- 통과 — 443 /api/healthz: api 프록시 200 {ok:true} `200 {"ok":true}`
- 통과 — 보안 헤더 전부(HSTS · CSP · nosniff · Referrer-Policy · X-Request-Id) — 화면 / 200
- 통과 — 보안 헤더 전부(HSTS · CSP · nosniff · Referrer-Policy · X-Request-Id) — /api/healthz 200
- 통과 — 보안 헤더 전부(HSTS · CSP · nosniff · Referrer-Policy · X-Request-Id) — api 404 404
- 통과 — api 404도 api의 JSON 오류(nginx가 가리지 않음) `404 {"message":"Cannot GET /api/v1/t19-no-such-route","error":"Not Found","statusCode":404}`
- 통과 — 요청 ID: 들어온 X-Request-Id는 버리고 nginx가 새로 만든다(32자 16진) `a803f3cc81e9c1f61b2b21f1217a72c9 · d40cd4e16d33bbc7bc62e234c76f4067`
- 통과 — 로그인 1 ~ 10번째는 api까지(401) · 11번째 429(nginx) `401,401,401,401,401,401,401,401,401,401,429`
- 통과 — 429 응답: JSON code rate_limited · Retry-After · 보안 헤더 `429 {"code":"rate_limited","message":"요청을 처리하지 않았습니다. 짧은 시간에 요청이 너무 많습니다. 잠시 뒤 다시 시도하세요"} retry-after=63 `
- 통과 — 업로드 경로 밖 3MB 본문 → 413 · JSON code payload_too_large · 보안 헤더 `413 {"code":"payload_too_large","message":"요청을 보내지 않았습니다. 본문이 허용 크기보다 큽니다. 파일 크기를 줄여 다시 시도하세요"} `
- 통과 — 업로드 경로(/api/v1/uploads/) 20MB 본문 → nginx 413 아님(api까지 감 — 경로는 아직 api에 없음) `404 {"message":"Cannot POST /api/v1/uploads/t19-probe","error":"Not Found","statusCode":404}`
- 통과 — SSE /api/v1/events: X-Accel-Buffering: no · 보안 헤더 · api가 답함 `404 {"message":"Cannot GET /api/v1/events","error":"Not Found","statusCode":404} x-accel-buffering=no`
- 통과 — WS /collab 업그레이드: collab 없음 → 503 code collab_unavailable · Retry-After 30 · 보안 헤더(502 아님) `503 {"code":"collab_unavailable","message":"공동 편집에 연결하지 않았습니다. 공동 편집 서버가 준비되지 않았습니다. 잠시 뒤 다시 시도하세요"} retry-after=30`
- 통과 — 시험 계정 비밀번호 해시(argon2id — api 이미지)
- 통과 — 로그인 시간 경계: 처음 10번 뒤 6 · 30 · 59초에 429(같은 60초 구간 — 11번째부터 거절) `6초 → 429(실제 6.0초) · 30초 → 429(실제 30.0초) · 59초 → 429(실제 59.0초)`
- 통과 — 로그인 시간 경계: 60초가 지난 뒤(마지막 통과 뒤 62.5초 이상) 다시 허용 — 시험 계정 로그인 200 `마지막 통과 뒤 63.0초 → 200`
- 통과 — nginx 경유 로그인 200 · 세션 쿠키(Secure · HttpOnly) `200 {"ok":true,"pwChangeRequired":false}`
- 통과 — 위조 XFF(203.0.113.9)가 api에 닿지 않음 — 세션 · 감사 IP = nginx가 본 연결 주소 `세션 172.30.0.1 · 감사 172.30.0.1 · nginx remote_addr 172.30.0.1`
- 통과 — 요청 ID: 응답 X-Request-Id = nginx 접근 로그의 request_id(같은 요청) `5cdc04086c710b948587fe69bdf78b17 /api/v1/auth/login 200`
- 통과 — 접근 로그: JSON 한 줄씩 · 질의 문자열 · Authorization · 쿠키 · 비밀번호 · 위조 요청 ID 없음 `줄 28 · 들어간 값 0개`
- 통과 — 오류 응답(429 · 413 · 503)의 질의 · Referer 표식이 nginx 로그에 없음 — stdout · stderr(오류 로그에 요청 줄이 남지 않음) · 상태 코드는 접근 로그에 남음 `stdout 0 · stderr 0 · 보낸 오류 429/429/429 · 413 · 503 · 접근 로그 상태 429, 413, 503`
- 통과 — 신뢰 목록 밖(net-app 탐침 → api 직접)의 위조 XFF 무시 — 세션 IP = 탐침 주소(net-app 안 · web 주소 아님) `200 세션 10.231.115.4`
- 통과 — Chromium(로그인 세션) 화면 열림 · CSP 위반 0 · 콘솔 오류 0 · 페이지 오류 0 `status 200 root 1 csp  console  errors `
- 통과 — Chromium(로그인 전) 화면 열림 · CSP 위반 0 · 페이지 오류 0 `status 200 root 1 csp  errors `

## ⑨ 정리 — docker compose -p neodb-t18check-20261204t012512-9d5e8f down -v --remove-orphans · 잔여물 0 · 개발 DB 그대로

- 통과 — down -v 종료 코드 0 ` Network neodb-t18check-20261204t012512-9d5e8f-net-app Removed  ⏎  Network neodb-t18check-20261204t012512-9d5e8f-net-edge Removed`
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
- SSE: api에 /api/v1/events 경로가 아직 없어(응답 404) 60초 이상 실제 유지는 확인하지 못했다 — nginx 쪽 버퍼링 끔 · 1시간은 설정값(nginx -T)과 응답 머리로 확인. SSE 경로가 생기는 작업에서 실제 유지 시험을 더한다
- 요청 ID: api는 아직 요청 로그를 남기지 않아(apps/api — Nest logger만, 요청 줄 없음) ‘api 로그와 같은 값’은 확인하지 못했다 — nginx가 X-Request-Id를 api로 넘기는 것은 설정(nginx -T: proxy_set_header X-Request-Id $request_id)으로, 응답 · 접근 로그가 같은 값인 것은 실제 요청으로 확인. api 요청 로그(요청 ID 포함)는 BE 후속
- 로그인 전 화면의 콘솔 오류 1건(세션 확인 401 등 — CSP와 무관): Failed to load resource: the server responded with a status of 401 ()
