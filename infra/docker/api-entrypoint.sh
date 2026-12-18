#!/bin/sh
# neodb/api 진입 스크립트 — 비밀 파일(/run/secrets)을 읽어 DB 주소를 이 프로세스에만 넣고 exec 한다(T-P1-18, 인프라 03 §5.1 · §8 · §17.3).
#   NEODB_DB_ROLE=app   → /run/secrets/neodb-secret-db-app   → DATABASE_URL        (neodb_app  — api)
#   NEODB_DB_ROLE=owner → /run/secrets/neodb-secret-db-owner → DATABASE_OWNER_URL  (neodb_owner — db-migrate)
#   NEODB_DB_ROLE=worker-install → 소유 계정 주소 + 앱 계정 이름만 든 DATABASE_URL(비밀번호 없음 — job-worker 큐 설치, T-P6-701)
#   (app일 때 /run/secrets/neodb-secret-db-ops-worker가 붙어 있으면 → OPS_DATABASE_URL(neodb_ops_worker — job-worker 운영 점검, F-1834))
# 같은 스크립트를 neodb/erd-collab · neodb/job-worker 이미지도 쓴다(T-P6-701). 앱 비밀 파일(렌더 서명 · 행 서명 · collab RPC)은 아래 끝 부분.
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
	worker-install) secret=neodb-secret-db-owner; db_user=neodb_owner; var=DATABASE_OWNER_URL ;;
	*) fail "NEODB_DB_ROLE은 app(api · erd-collab · job-worker) · owner(db-migrate) · worker-install(큐 설치)이어야 합니다" ;;
esac
[ "$#" -gt 0 ] || fail "실행할 명령이 없습니다"

secrets_dir="${NEODB_SECRETS_PATH:-/run/secrets}"
me=$(id -u)

# 비밀 파일 하나의 있음 · 읽기 · 권한 — 소유 UID = 이 컨테이너 UID · 모드 정확히 400
check_file() {
	_f=$1
	[ -f "$_f" ] || fail "비밀 파일이 없습니다: $_f"
	[ -r "$_f" ] || fail "비밀 파일을 읽을 수 없습니다(이 컨테이너 UID $me 소유 · 0400이어야 합니다): $_f"
	_st=$(stat -c '%a %u' "$_f") || fail "비밀 파일 상태를 읽지 못했습니다: $_f"
	_mode=${_st% *}
	_uid=${_st#* }
	if [ "$_mode" != 400 ] || [ "$_uid" != "$me" ]; then
		_msg="비밀 파일 권한이 맞지 않습니다(지금 모드 $_mode · 소유 UID $_uid — 이 컨테이너 UID $me 소유 · 모드 0400이어야 합니다): $_f"
		case "$perms" in
			warn) echo "neodb-entrypoint: 경고 — $_msg" >&2 ;;
			*) fail "$_msg" ;;
		esac
	fi
}

file="$secrets_dir/$secret"
check_file "$file"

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
# 큐 설치(worker-install)는 소유 계정으로 붙고, 권한을 줄 앱 계정 이름만 DATABASE_URL에서 읽는다 — 비밀번호 없는 주소(앱 계정 비밀은 붙이지 않는다)
if [ "$role" = worker-install ]; then
	export DATABASE_URL="postgres://neodb_app@${db_host}:${db_port}/${db_name}"
fi

# 운영 쓰기 역할(F-1834 — neodb_ops_worker: job-worker의 점검 · 알림 전이 · 보존). compose가 job-worker에만 붙인다.
#   붙어 있고 앱 계정 역할(app)이면 권한 · 값을 보고 OPS_DATABASE_URL을 이 프로세스에만 넣는다(모든 바이트 %XX).
#   environment로 들어온 운영 주소 · 역할 바꾸기(OPS_DATABASE_ROLE — 개발 · 시험 전용)는 지운다 — 운영 주소는 비밀 파일로만
unset OPS_DATABASE_URL OPS_DATABASE_ROLE
f="$secrets_dir/neodb-secret-db-ops-worker"
if [ "$role" = app ] && [ -e "$f" ]; then
	check_file "$f"
	secret_pct "$f"
	export OPS_DATABASE_URL="postgres://neodb_ops_worker:${pct}@${db_host}:${db_port}/${db_name}"
	pct=
fi

# 앱 비밀(T-P6-701 · 03 §8) — compose가 서비스마다 필요한 것만 붙인다. 붙어 있으면 권한 · 값을 보고 이 프로세스에만 넣는다
#   neodb-secret-erd-render   → ERD_RENDER_SECRET(공식 ERD 인쇄 일회 토큰 서명, 32자 이상 — api · job-worker 같은 값)
#   neodb-secret-dict-row-sig → DICT_ROW_SIG_KEY(사전 엑셀 행 서명 — api · job-worker 같은 값, F-991)
#   neodb-secret-collab-rpc   → 앱이 COLLAB_RPC_SECRET_FILE로 직접 읽는다(줄마다 값 하나 — 교체 중 두 줄). 여기서는 권한 · 빈 파일만 본다
unset ERD_RENDER_SECRET DICT_ROW_SIG_KEY
f="$secrets_dir/neodb-secret-erd-render"
if [ -e "$f" ]; then
	check_file "$f"
	secret_pct "$f"
	[ "${#pct}" -ge 96 ] || fail "공식 ERD 렌더 서명 비밀이 32자보다 짧습니다: $f"
	pct=
	v=$(cat "$f") || fail "비밀 파일을 읽지 못했습니다: $f"
	export ERD_RENDER_SECRET="$v"
	v=
fi
f="$secrets_dir/neodb-secret-dict-row-sig"
if [ -e "$f" ]; then
	check_file "$f"
	secret_pct "$f"
	pct=
	v=$(cat "$f") || fail "비밀 파일을 읽지 못했습니다: $f"
	export DICT_ROW_SIG_KEY="$v"
	v=
fi
f="$secrets_dir/neodb-secret-collab-rpc"
if [ -e "$f" ]; then
	check_file "$f"
	[ -s "$f" ] || fail "비밀 파일이 비어 있습니다: $f"
fi

exec "$@"
