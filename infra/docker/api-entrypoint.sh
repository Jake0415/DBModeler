#!/bin/sh
# neodb/api 진입 스크립트 — 비밀 파일(/run/secrets)을 읽어 DB 주소를 이 프로세스에만 넣고 exec 한다(T-P1-18, 인프라 03 §5.1 · §8 · §17.3).
#   NEODB_DB_ROLE=app   → /run/secrets/neodb-secret-db-app   → DATABASE_URL        (neodb_app  — api)
#   NEODB_DB_ROLE=owner → /run/secrets/neodb-secret-db-owner → DATABASE_OWNER_URL  (neodb_owner — db-migrate)
# 비밀번호는 compose environment · .env · 이미지 레이어 어디에도 없다. 이 스크립트는 값을 출력하지 않는다(셸 추적 xtrace 금지 · 오류 문구는 경로만).
# 비밀 파일 권한(매 기동): 소유자 = 이 컨테이너 UID · 모드 정확히 0400(TP118-05). NEODB_PERMS_CHECK=enforce(기본)면 다를 때 멈추고,
#   warn이면 경고만 한다(Docker Desktop처럼 마운트가 호스트 권한을 싣지 못하는 시험 PC용 — 운영 compose 기본은 enforce). 다른 값은 거부.
# 비밀 파일 값 규칙(TP118-08 — scripts/prod-lib.mjs secretValue · postgres 진입 스크립트와 같다):
#   끝의 LF 하나만 뗀다 · CR(CRLF 줄 끝)은 거부 · 남은 값은 보이는 ASCII(0x21 ~ 0x7E)만 · 비면 거부.
# 종료 코드 78 = 설정 오류(EX_CONFIG).
set -eu
umask 077

fail() {
	echo "neodb-entrypoint: $1" >&2
	exit 78
}

# 비밀 파일 값 → 전역 pct(바이트마다 %XX). 끝의 LF 하나만 떼고, CR · 보이는 ASCII 밖 글자 · 빈 값이면 멈춘다(값은 출력하지 않는다)
secret_pct() {
	_f=$1
	pct=
	_cr=
	_bad=
	set -f
	# shellcheck disable=SC2046
	set -- $(od -An -v -tx1 < "$_f")
	set +f
	_n=$#
	_i=0
	for _b in "$@"; do
		_i=$((_i + 1))
		if [ "$_i" -eq "$_n" ] && [ "$_b" = 0a ]; then break; fi
		case "$_b" in
			0d) _cr=1 ;;
			2[1-9a-f] | [3-6][0-9a-f] | 7[0-9a-e]) pct="$pct%$_b" ;;
			*) _bad=1 ;;
		esac
	done
	[ -z "$_cr" ] || fail "비밀 파일에 CR(CRLF 줄 끝)이 있습니다 — LF로 저장하거나 줄바꿈 없이 저장하세요: $_f"
	[ -z "$_bad" ] || fail "비밀 파일에 보이는 ASCII가 아닌 글자(공백 · 줄바꿈 · 제어 문자 · 한글 등)가 있습니다 — 끝의 줄바꿈(LF) 하나만 허용합니다: $_f"
	[ -n "$pct" ] || fail "비밀 파일이 비어 있습니다: $_f"
}

perms="${NEODB_PERMS_CHECK:-enforce}"
case "$perms" in
	enforce | warn) ;;
	*) fail "NEODB_PERMS_CHECK는 enforce 또는 warn이어야 합니다" ;;
esac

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

# 권한 — 소유 UID = 이 컨테이너 UID · 모드 정확히 400
me=$(id -u)
st=$(stat -c '%a %u' "$file") || fail "비밀 파일 상태를 읽지 못했습니다: $file"
f_mode=${st% *}
f_uid=${st#* }
if [ "$f_mode" != 400 ] || [ "$f_uid" != "$me" ]; then
	msg="비밀 파일 권한이 맞지 않습니다(지금 모드 $f_mode · 소유 UID $f_uid — 이 컨테이너 UID $me 소유 · 모드 0400이어야 합니다): $file"
	case "$perms" in
		warn) echo "neodb-entrypoint: 경고 — $msg" >&2 ;;
		*) fail "$msg" ;;
	esac
fi

# 값 — 바이트를 하나씩 보며 규칙을 적용하고, 통과한 바이트를 모두 %XX로 바꿔 주소에 넣는다(어떤 글자가 와도 주소가 깨지지 않는다)
secret_pct "$file"
enc=$pct
pct=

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
