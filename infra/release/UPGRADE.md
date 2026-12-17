# NeoDB 배포 절차서 (새 판 반영 · 업그레이드 — 망 분리 서버)

> 기준: 인프라 03 §11 · §14 I-05. 이 문서는 묶음에 `docs/UPGRADE.md`로 들어간다. 신규 설치는 `docs/INSTALL.md`.
> `neodb.sh upgrade` · `rollback` 명령은 아직 없다(종료 2). 명령이 생기기 전까지 이 수동 절차로 반영한다 — **순서를 바꾸지 않는다.**

## 0. 원칙 — 한꺼번에 바꾼다 (옛 · 새 서버를 섞지 않는다)
- **옛 판과 새 판의 서버를 함께 돌리지 않는다**(순차 교체 · 일부만 먼저 올리기 금지). 섞여 돌면 생기는 일:
  - 결재 최종 이름 잠금이 옛 · 새 api 사이에서 서로 보이지 않는다(F-1117).
  - 새 마이그레이션이 더한 칸(예: 코드값 계약 0033)을 옛 서버가 모르고 써서 값이 빠진다(F-1188).
  - 대기열에 줄 서 있던 산출물 작업이 옛 타입 규칙 판을 담고 있어 새 job-worker에서 실패한다(F-1181).
- 그래서 **모두 멈춘 뒤**(쓰는 서비스 = `api` · `erd-collab` · `job-worker` · 사용자 입구 `web`), 대기열을 비우고, 백업을 뜬 다음, 새 판으로 **한꺼번에** 올린다. 사용자에게는 점검 시간(보통 10 ~ 30분)을 미리 알린다.
- 새 판마다 **`worker-install`(개발 명령 `npm run worker:install`과 같은 일)을 다시 돌린다** — 새 대기열(예: `notify.purge` F-1103 · `rules.impact` F-1169)과 일정이 이 단계에서 만들어진다. 운영 compose에서는 일회성 서비스 `worker-install`이 `db-migrate` 성공 뒤 자동으로 돌고, 아래 6에서 성공 종료 0을 확인한다.

아래에서 `P` = compose 프로젝트(`NEODB_PROJECT`, 기본 `neodb`), `H` = 설치 홈(`NEODB_HOME`, 기본 `/opt/neodb`), `S` = 비밀 폴더(기본 `H/secrets`), `V1` · `TAG1` = 지금 판 · 이미지 태그, `V2` · `TAG2` = 새 판 · 이미지 태그(`release-manifest.json`의 `version` · `imageTag`), `SQL` = `docker exec -i P-postgres psql -U postgres -v ON_ERROR_STOP=1`.
- 지금 판 compose: `DC="docker compose -p P --env-file H/neodb.env -f H/releases/V1/install/compose.prod.yml"`(환경 변수 `COMPOSE_PROJECT_NAME=P NEODB_VERSION=TAG1 NEODB_SECRETS_DIR=S`와 함께 — INSTALL.md §7 ‘compose 명령’과 같다).
- 새 판 compose: `DC2="docker compose -p P --env-file H/neodb.env -f H/releases/V2/install/compose.prod.yml"`(`NEODB_VERSION=TAG2`).
- 파일 경로는 **절대 경로 셸 변수**로 정해 두고 모든 단계에서 그대로 쓴다(작업 폴더를 옮기는 `cd`는 하위 셸 `( … )` 안에서만 — 뒤 단계의 상대 경로가 바뀌지 않게): 백업 폴더 `B=/var/backups/neodb-V2` · 반입한 새 판 묶음 `BUNDLE=/root/neodb-V2.tar`(실제 반입 위치로) · 행 수 SQL `ROWSQL="$B/rowcount.sql"`(백업과 되돌리기가 같은 파일을 쓴다) · 풀어 둔 새 판 `NEW=/var/tmp/neodb-V2/neodb-V2`.

## 1. 점검표 (배포 전날까지)
- [ ] **새 판 묶음 반입 확인** — INSTALL.md §2(묶음 전체 해시 · 서명). 새 판 `docs/RELEASE.md`에서 마이그레이션의 ‘되돌릴 수 없는 변경’ 표시 · 새 대기열 · 새 비밀 파일을 읽는다.
- [ ] **시각 동기**(F-1145) — 서버 시계가 기관 시각 원천(NTP)과 맞는가: `timedatectl show -p NTPSynchronized --value` = `yes`(또는 `chronyc tracking`의 오차가 1초 미만). 컨테이너는 호스트 시계를 같이 쓰므로 erd-collab · api · job-worker · postgres가 한 서버에 있으면 시계 원천이 하나다. 서비스를 다른 서버로 나눠 두었다면 모든 서버가 **같은 NTP 원천**을 쓰는지 본다 — 어긋나면 작업 완료 표시가 DB 검사(`model_versions_work_ck` — 완료일 ≥ 시작일)에 걸린다. 확인: `docker exec P-erd-collab date -u +%s` 와 `docker exec P-api-1 date -u +%s` 차이 1초 미만.
- [ ] **업그레이드 경로 점검**(F-807) — 이미 시드된 설치본은 명명 기본 템플릿 1판(인덱스 `%(Seq)` — `ORD_IX1`)이 그대로 남는다. 새 판이 시스템 기본 템플릿 새 판을 가져오면, 사용자 정책 · 과거 스냅샷이 참조하는 옛 판을 지우지 않고 새 판을 더하는지 `RELEASE.md`에서 확인한다(첫 출시 전이라 지금은 해당 설치본 없음 — 이후 판마다 이 줄을 본다).
- [ ] **비상 로그인 허용 접속 경로**(F-1375) — 인증 정책의 허용 접속 경로가 운영 기본값(**내부망만**)인지 본다. 빈 목록 = 제한 없음이다 — 비어 있으면 INSTALL.md §6 ‘설치 직후 점검’대로(GET → `If-Match` PUT → 다시 GET) 내부망 대역을 넣는다. SSO 전용 모드로 바꾸기 전에는 이 목록이 비어 있지 않아야 한다(필수).
- [ ] 디스크 — Docker 데이터 폴더에 새 이미지(묶음 안 이미지 tar 합 이상) · 백업 덤프(DB 크기 이상) 자리.

## 2. 사용자 입구 · 쓰는 서비스 닫기 → 대기열 비우기 (F-1181)
1. 사용자 입구와 새 작업을 만드는 서비스를 먼저 멈춘다: `$DC stop web api erd-collab` — 새 산출물 · 알림 작업이 더 생기지 않는다. `job-worker`는 남겨 둔다.
2. 줄 서 있던 작업을 job-worker가 끝낼 때까지 기다린다 — 아래 수가 0이 될 때까지 1분 간격으로 본다(대기 `created` · 재시도 `retry` · 실행 중 `active`):
   `$SQL -d neodb -Atc "SELECT name || ' ' || state || ' ' || count(*) FROM pgboss.job WHERE state IN ('created', 'retry', 'active') GROUP BY name, state ORDER BY 1"` → 출력 없음.
   - 30분이 지나도 0이 안 되면 남은 작업을 둘로 나눈다 — 옛 규칙 판을 담은 작업을 새 worker로 넘기지 않는다:
     - **다시 만들 수 있는 작업 = 일정(cron)으로 다시 생기는 작업**(이름이 `pgboss.schedule`에 있다 — 새 판 `worker-install` 뒤 새 판에서 다시 돈다)만 취소한다. 실행 중(`active`)인 것은 끝날 때까지 기다리고, 대기 · 재시도만 pg-boss 취소(`cancel`)와 같은 상태 변경으로 닫는다:
       `$SQL -d neodb -c "UPDATE pgboss.job SET state = 'cancelled', completed_on = now() WHERE state IN ('created', 'retry') AND name IN (SELECT name FROM pgboss.schedule)"`.
     - 그 밖의 작업(사용자가 요청한 산출물 · 반영 · 알림 등 — 일정에 없는 이름)이 남아 있으면 **전환을 중단**한다: 취소하거나 지우지 않고 `$DC start api erd-collab web`으로 옛 판 서비스를 다시 열어 작업이 끝나게 둔 뒤, 점검 시간을 다시 잡아 §2 1단계부터 다시 한다(입구 · 쓰는 서비스를 다시 닫는 것부터).
3. `$DC stop job-worker` → 멈춘 뒤 남은 작업을 다시 센다: `$SQL -d neodb -Atc "SELECT count(*) FROM pgboss.job WHERE state IN ('created', 'retry', 'active')"` = `0`. 0이 아니면(멈추는 사이 들어왔거나 실행 중에 끊긴 작업) **전환을 중단**한다 — `$DC start job-worker api erd-collab web`으로 옛 판을 다시 열어 남은 작업이 끝나게 두고, 다음 점검 시간에 §2 1단계부터 다시 한다(입구 · 쓰는 서비스를 다시 닫는 것부터 — 열린 채로 기다리기만 하면 새 작업이 계속 들어오고 §3 점검도 통과하지 못한다. 남은 작업을 그대로 두고 새 판으로 넘어가지 않는다).

## 3. 모두 멈춤 확인 (F-1117 · F-1188)
1. `$DC ps --status running --services` 출력이 `postgres` 한 줄뿐이어야 한다 — 다른 줄이 있으면 멈추고 원인을 본다(다음으로 넘어가지 않는다).
2. 앱 계정 접속 0: `$SQL -d postgres -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = 'neodb' AND usename = 'neodb_app'"` = `0`.

## 4. 백업 (전환 전에 — 되돌리기의 유일한 근거)
백업 파일(덤프 · 행 수 · 설정 · 비밀 사본)은 DB 전체와 비밀 값을 담는다 — **root 전용 폴더 안에서, `umask 077` 하위 셸로** 만든다(설치기는 umask 022로 일하므로 그냥 리디렉션 · `tar`하면 0644로 생겨 다른 사용자가 읽는다). 아래 명령은 모두 root로 하고, 파일은 이 폴더(`$B`)에 절대 경로로 쓴다(작업 폴더를 옮기지 않는다):
0. `mkdir -m 0700 "$B"`(이미 있으면 `stat -c '%U %a' "$B"` = `root 700`인지 본다).
1. `(umask 077; docker exec P-postgres pg_dump -U postgres -d neodb -Fc > "$B/neodb-before-V2.dump")` → 종료 코드 0 · `docker exec -i P-postgres pg_restore -l < "$B/neodb-before-V2.dump" | head`로 목록이 읽히는지.
2. 행 수 기록: INSTALL.md §7 공통 준비 3의 `rowcount.sql` 내용을 `"$ROWSQL"`(= `$B/rowcount.sql`)에 저장한 뒤 `(umask 077; $SQL -d neodb -At -f - < "$ROWSQL" > "$B/rows-before-V2.txt")` — 되돌리기(§7)도 이 같은 파일로 센다.
3. 설정 · 비밀 폴더 사본: `(umask 077; cp H/neodb.env "$B/neodb.env.V1" && tar -C S -cf "$B/secrets-V1.tar" .)` → `stat -c '%a %n' "$B"/*` 가 모두 `600`(값은 열어 보지 않는다).

## 5. 새 판 파일 · 이미지 준비 (서비스는 계속 멈춘 채)
1. 묶음 검증 · 풀기: `mkdir -m 0700 /var/tmp/neodb-V2 && tar -xf "$BUNDLE" -C /var/tmp/neodb-V2` → `(cd "$NEW" && sha256sum -c SHA256SUMS)`(서명이 있으면 먼저 `(cd "$NEW" && openssl dgst -sha256 -verify <공개 키> -signature SHA256SUMS.sig SHA256SUMS)`). 하나라도 어긋나면 멈춘다.
2. 이미지 불러오기 · 대조: `"$NEW/images/DIGESTS"`의 행마다 `docker load -i "$NEW/images/<파일>.tar"` → `docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' <참조>`가 그 행의 설정 다이제스트 · `linux/amd64`와 같은지.
3. 설치 파일 놓기(이미지 tar 빼고 — install과 같은 모양): `$NEW`에서 `H/releases/V2/`에 `install` · `tools` · `db` · `docs` · `release-manifest.json` · `SHA256SUMS`(있으면 `SHA256SUMS.sig`) · `images/DIGESTS`. root 소유 · 그룹 · 기타 쓰기 없음(`umask 022`에서 복사 → `find H/releases/V2 -perm -020 -o -perm -002`가 아무것도 내지 않아야 한다).
4. 새 판 `install/.env.example`과 `H/neodb.env`를 비교해 새 설정 항목을 `neodb.env`에 더한다(있는 값은 그대로). 새 비밀 파일이 있으면 새 판 `tools/scripts/prod-secrets.mjs`를 INSTALL.md §4 6과 같은 방식(검증한 `neodb/api:TAG2` 이미지 ID · `--network none`)으로 돌려 **없는 것만** 만든다.
5. `$DC2 config --services`가 오류 없이 서비스 목록을 내는지 본다.

## 6. 한꺼번에 전환 (F-1188 · F-1103 · F-1169)
1. 옛 판 컨테이너를 모두 내린다(볼륨 · 비밀은 그대로): `$DC down`.
2. 새 판으로 한 번에 올린다: `$DC2 up -d --pull never` — 순서는 compose가 맞춘다: `postgres` healthy → `db-migrate`(새 마이그레이션) 성공 종료 → **`worker-install`을 다시 돌려 새 대기열 · 일정을 만든다** → `api` 2 · `erd-collab` · `job-worker` · `web`.
3. 일회성 성공 확인: `docker inspect -f '{{.State.ExitCode}}' P-db-migrate` = `0` · `docker inspect -f '{{.State.ExitCode}}' P-worker-install` = `0`. `docker logs P-worker-install`에 ‘worker 스키마 설치 완료’와 새 대기열 이름(예: `notify.purge` · `rules.impact`)이 보이는지. 0이 아니면 아래 7(되돌리기).
4. 준비 확인: `$DC2 ps` — 실행 6개(postgres · api 2 · erd-collab · job-worker · web) 모두 healthy, `api` 두 개 `/readyz` 200, HTTPS 입구 `/api/healthz` 200.
5. 기록: `ln -sfn releases/V2 H/current`(링크를 못 쓰는 파일 시스템이면 `H/current-version`에 `V2`) → `printf '%s upgrade %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" V2 >> H/history`.
6. 사용자 확인 — 로그인 · 모델 열기 · 공동 편집 한 번 · 산출물 내보내기 한 번. 행 수(`$SQL -d neodb -At -f - < "$ROWSQL"`)가 `"$B/rows-before-V2.txt"`보다 줄지 않았는지(마이그레이션이 지운 표는 `RELEASE.md`의 ‘되돌릴 수 없는 변경’에 적힌 것만).

## 7. 되돌리기 (전환이 실패했을 때)
- **새 판에서 쓰기 서비스를 연 적이 없을 때**(6-2 ~ 6-3 실패 — `db-migrate` · `worker-install` 실패, 사용자 접속 전): `$DC2 down`(새 판 컨테이너를 모두 내린다 — postgres 컨테이너도 내려가지만 볼륨 `P-pgdata`는 그대로) → 마이그레이션이 돌았을 수 있으므로 DB를 백업으로 되돌린다. **앱 서비스(`api` · `erd-collab` · `job-worker` · `web`)는 닫아 둔 채** 진행한다:
  1. 옛 판(V1과 호환되는) postgres만 띄운다: `$DC up -d postgres` → `docker inspect -f '{{.State.Health.Status}}' P-postgres` = `healthy`가 될 때까지 기다리고, `$DC ps --status running --services` 출력이 `postgres` 한 줄뿐인지 본다.
  2. 새 DB를 만들어 복원: INSTALL.md §7 방법 ② 1 · 2처럼 `neodb_restore`를 `OWNER neodb_owner`로 만들고 `20-database.sql`로 DB 권한을 맞춘 뒤 `docker exec -i P-postgres pg_restore -U postgres -d neodb_restore --exit-on-error --single-transaction < "$B/neodb-before-V2.dump"`. 실패하면 멈춘다(앱 서비스는 계속 닫힌 채 — 지원 요청).
  3. 확인: 행 수 `$SQL -d neodb_restore -At -f - < "$ROWSQL"` 결과가 `"$B/rows-before-V2.txt"`와 같고(백업 때와 같은 SQL 파일), INSTALL.md §7 **확인**의 소유 · DB 권한(owner = `neodb_owner` · PUBLIC 항목 없음)이 맞는지. 하나라도 다르면 멈춘다.
  4. DB 이름 전환: `$SQL -d postgres -c "ALTER DATABASE neodb RENAME TO neodb_failed_V2" -c "ALTER DATABASE neodb_restore RENAME TO neodb" -c "ALTER DATABASE neodb_failed_V2 ALLOW_CONNECTIONS false"`(실패한 DB는 지우지 않고 잠가 둔다).
  5. 그 뒤에야 옛 서비스를 연다: `$DC up -d`(옛 판 V1 그대로) → §6 4와 같은 준비 확인. `current` · `history`는 바꾸지 않는다.
- **새 판에서 쓰기 서비스를 연 뒤**(사용자 커밋이 있다): 백업으로 그냥 돌아가면 그 사이 커밋을 잃는다. 쓰기를 멈추고(위 2 · 3) 지금 DB를 덤프해 보존한 뒤, 원인을 고친 새 판(수정 판)으로 앞으로 나아가는 것을 먼저 검토한다. 옛 판으로 내려야 하면 되돌릴 수 없는 변경이 있는지 `RELEASE.md`로 확인하고, 운영 책임자 결정으로 한다(이 경우 전환 뒤 커밋을 옛 스키마로 옮기는 것은 판마다 다르다 — 지원 요청).
- 되돌린 뒤에도 실패한 DB · 덤프 · `releases/V2`는 지우지 않는다(원인 확인 뒤 정리).
