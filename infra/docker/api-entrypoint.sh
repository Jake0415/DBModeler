#!/bin/sh
# neodb/api 진입 스크립트 — 비밀 파일(/run/secrets)을 읽어 DB 주소를 이 프로세스에만 넣고 exec 한다(T-P1-18, 인프라 03 §5.1 · §8 · §17.3).
#   NEODB_DB_ROLE=app   → /run/secrets/neodb-secret-db-app   → DATABASE_URL        (neodb_app  — api)
#   NEODB_DB_ROLE=owner → /run/secrets/neodb-secret-db-owner → DATABASE_OWNER_URL  (neodb_owner — db-migrate)
# 비밀번호는 compose environment · .env · 이미지 레이어 어디에도 없다. 이 스크립트는 값을 출력하지 않는다(셸 추적 xtrace 금지 · 오류 문구는 경로만).
# 비밀 파일 권한: 소유자만 읽기(0400 — 그룹 · 다른 사용자 비트 없음). NEODB_PERMS_CHECK=enforce(기본)면 느슨할 때 멈추고,
#   warn이면 경고만 한다(Docker Desktop처럼 마운트가 호스트 권한을 싣지 못하는 시험 PC용 — 운영 compose 기본은 enforce).
# 종료 코드 78 = 설정 오류(EX_CONFIG).
set -eu
umask 077

fail() {
	echo "neodb-entrypoint: $1" >&2
	exit 78
}

role="${NEODB_DB_ROLE:-}"
case "$role" in
	app) secret=neodb-secret-db-app; db_user=neodb_app; var=DATABASE_URL ;;
	owner) secret=neodb-secret-db-owner; db_user=neodb_owner; var=DATABASE_OWNER_URL ;;
	*) fail "NEODB_DB_ROLE은 app(api) 또는 owner(db-migrate)여야 합니다" ;;
esac
[ "$#" -gt 0 ] || fail "실행할 명령이 없습니다"

file="${NEODB_SECRETS_PATH:-/run/secrets}/$secret"
[ -f "$file" ] || fail "비밀 파일이 없습니다: $file"
[ -r "$file" ] || fail "비밀 파일을 읽을 수 없습니다(이 컨테이너 UID $(id -u) 소유 · 0400이어야 합니다): $file"

perms="${NEODB_PERMS_CHECK:-enforce}"
mode=$(stat -c '%a' "$file")
case "$mode" in
	*00) ;;
	*)
		case "$perms" in
			warn) echo "neodb-entrypoint: 경고 — 비밀 파일 권한이 느슨합니다(지금 $mode, 0400이어야 합니다): $file" >&2 ;;
			enforce) fail "비밀 파일 권한이 느슨합니다(지금 $mode, 소유자만 읽기 0400이어야 합니다): $file" ;;
			*) fail "NEODB_PERMS_CHECK는 enforce 또는 warn이어야 합니다" ;;
		esac
		;;
esac

pw=$(cat "$file")
[ -n "$pw" ] || fail "비밀 파일이 비어 있습니다: $file"
# 비밀번호의 모든 바이트를 %XX로 바꿔 주소에 넣는다 — 어떤 글자(@ : / ? # % 등)가 와도 주소가 깨지지 않는다
enc=$(printf '%s' "$pw" | od -An -v -tx1 | tr -d ' \n' | sed 's/\(..\)/%\1/g')
pw=
[ -n "$enc" ] || fail "비밀 파일을 주소로 바꾸지 못했습니다: $file"

db_host="${NEODB_DB_HOST:-neodb-postgres}"
db_port="${NEODB_DB_PORT:-5432}"
db_name="${NEODB_DB_NAME:-neodb}"
case "$db_host$db_port$db_name" in
	*[!A-Za-z0-9._-]*) fail "NEODB_DB_HOST · NEODB_DB_PORT · NEODB_DB_NAME에는 영문 · 숫자 · . _ - 만 씁니다" ;;
esac

url="postgres://${db_user}:${enc}@${db_host}:${db_port}/${db_name}"
enc=
# 역할마다 주소 하나만 — 앱 프로세스에 소유 계정 주소가, 마이그레이션에 앱 주소가 섞이지 않는다
unset DATABASE_URL DATABASE_OWNER_URL
case "$var" in
	DATABASE_URL) export DATABASE_URL="$url" ;;
	DATABASE_OWNER_URL) export DATABASE_OWNER_URL="$url" ;;
esac
url=

exec "$@"
