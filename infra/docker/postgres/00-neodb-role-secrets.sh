#!/bin/sh
# 운영 전용 초기화 보조 — 역할 비밀번호를 SCRAM-SHA-256 검증값으로 10-roles.sql에 넘긴다(T-P1-18 · followups F-147).
# 공식 진입점이 /docker-entrypoint-initdb.d를 이름순으로 돌린다: 00(이 파일) → 10-roles.sql → 15(지우기) → 20-database.sql.
# 실행 권한이 없는 .sh는 진입점이 소싱(. 파일)하므로 여기서 export한 값이 바로 다음 psql(10-roles.sql의 \getenv)에만 보인다.
# 10-roles.sql은 받은 값을 `ALTER ROLE … PASSWORD '<값>'`으로 넣는다 — 검증값 꼴이면 PostgreSQL이 그대로 저장하므로
# 평문이 SQL 문장 · pg_stat_activity · 서버 로그에 나오지 않는다. 값은 출력하지 않는다.
# 개발 compose는 이 파일을 쓰지 않는다(infra/postgres/initdb만 마운트 — 평문 환경 변수 그대로).
_neodb_dir="${NEODB_SECRETS_PATH:-/run/secrets}"
NEODB_OWNER_PASSWORD=$(cat "$_neodb_dir/neodb-secret-db-owner-scram")
NEODB_APP_PASSWORD=$(cat "$_neodb_dir/neodb-secret-db-app-scram")
NEODB_RO_PASSWORD=$(cat "$_neodb_dir/neodb-secret-db-ro-scram")
NEODB_BACKUP_PASSWORD=$(cat "$_neodb_dir/neodb-secret-db-backup-scram")
# 운영 쓰기 역할(F-1834) — 10-roles.sql이 neodb_ops_worker에 LOGIN · 이 검증값을 붙인다(job-worker가 OPS_DATABASE_URL로 붙는다)
NEODB_OPS_WORKER_PASSWORD=$(cat "$_neodb_dir/neodb-secret-db-ops-worker-scram")
export NEODB_OWNER_PASSWORD NEODB_APP_PASSWORD NEODB_RO_PASSWORD NEODB_BACKUP_PASSWORD NEODB_OPS_WORKER_PASSWORD
unset _neodb_dir
echo "neodb: 역할 비밀번호 검증값(SCRAM-SHA-256) 5개를 초기화에 넘깁니다(값은 표시하지 않습니다)"
