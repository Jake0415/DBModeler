#!/bin/sh
# neodb/postgres 진입 스크립트 — 공식 이미지 진입점 앞에서 비밀 파일을 확인한다(T-P1-18, 인프라 03 §8 · followups F-147).
# 서버를 띄우는 명령(postgres … · -로 시작하는 인자)이면 매 기동마다 비밀 파일 5개의 권한을 본다(TP118-05):
#   소유자 = 이 컨테이너 UID · 모드 정확히 0400. NEODB_PERMS_CHECK=enforce(기본)면 다를 때 멈추고 warn이면 경고만 한다. 다른 값은 거부.
# 데이터 폴더가 비어 있을 때(첫 기동)는 내용도 본다: 초기화가 중간에 실패하면 데이터 폴더가 반쯤 만들어져 다음 기동이 초기화를 건너뛰므로,
# initdb가 손대기 전에 슈퍼유저 비밀번호 · 역할 4개의 SCRAM-SHA-256 검증값이 모두 맞는지 먼저 확인한다.
# 값 규칙(TP118-08 — scripts/prod-lib.mjs secretValue · api 진입 스크립트와 같다): 끝의 LF 하나만 뗀다 · CR 거부 · 보이는 ASCII만 · 비면 거부.
#   공식 진입점은 슈퍼유저 비밀번호 파일을 $(< 파일)로 읽어 끝의 줄바꿈을 모두 떼고 CR은 남긴다 — 규칙 밖의 파일은 여기서 멈춰 값이 갈리지 않게 한다.
# 값은 출력하지 않는다(오류 문구는 경로만). 종료 코드 78 = 설정 오류.
set -eu

fail() {
	echo "neodb-postgres-entrypoint: $1" >&2
	exit 78
}

secrets_dir="${NEODB_SECRETS_PATH:-/run/secrets}"
perms="${NEODB_PERMS_CHECK:-enforce}"
case "$perms" in
	enforce | warn) ;;
	*) fail "NEODB_PERMS_CHECK는 enforce 또는 warn이어야 합니다" ;;
esac

# 공식 진입점과 같이 -로 시작하면 postgres 서버 인자로 본다
case "${1:-}" in
	-*) set -- postgres "$@" ;;
esac

# 권한 — 있음 · 읽힘 · 소유 UID = 이 컨테이너 UID · 모드 정확히 400
check_perms() {
	[ -f "$1" ] || fail "비밀 파일이 없습니다: $1"
	[ -r "$1" ] || fail "비밀 파일을 읽을 수 없습니다(이 컨테이너 UID $(id -u) 소유 · 0400이어야 합니다): $1"
	_me=$(id -u)
	_st=$(stat -c '%a %u' "$1") || fail "비밀 파일 상태를 읽지 못했습니다: $1"
	_mode=${_st% *}
	_uid=${_st#* }
	if [ "$_mode" != 400 ] || [ "$_uid" != "$_me" ]; then
		_msg="비밀 파일 권한이 맞지 않습니다(지금 모드 $_mode · 소유 UID $_uid — 이 컨테이너 UID $_me 소유 · 모드 0400이어야 합니다): $1"
		case "$perms" in
			warn) echo "neodb-postgres-entrypoint: 경고 — $_msg" >&2 ;;
			*) fail "$_msg" ;;
		esac
	fi
}

# 값 규칙 — 끝의 LF 하나만 허용 · CR · 보이는 ASCII 밖 글자 · 빈 값이면 멈춘다
check_value() {
	_f=$1
	_cr=
	_bad=
	_len=0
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
			2[1-9a-f] | [3-6][0-9a-f] | 7[0-9a-e]) _len=$((_len + 1)) ;;
			*) _bad=1 ;;
		esac
	done
	[ -z "$_cr" ] || fail "비밀 파일에 CR(CRLF 줄 끝)이 있습니다 — LF로 저장하거나 줄바꿈 없이 저장하세요: $_f"
	[ -z "$_bad" ] || fail "비밀 파일에 보이는 ASCII가 아닌 글자(공백 · 줄바꿈 · 제어 문자 · 한글 등)가 있습니다 — 끝의 줄바꿈(LF) 하나만 허용합니다: $_f"
	[ "$_len" -gt 0 ] || fail "비밀 파일이 비어 있습니다: $_f"
}

if [ "${1:-}" = postgres ]; then
	super="${POSTGRES_PASSWORD_FILE:-$secrets_dir/neodb-secret-db-super}"
	for f in "$super" "$secrets_dir/neodb-secret-db-owner-scram" "$secrets_dir/neodb-secret-db-app-scram" "$secrets_dir/neodb-secret-db-ro-scram" "$secrets_dir/neodb-secret-db-backup-scram" "$secrets_dir/neodb-secret-db-ops-worker-scram"; do
		check_perms "$f"
	done
	if [ ! -s "${PGDATA:?}/PG_VERSION" ]; then
		check_value "$super"
		# ops-worker = 운영 쓰기 역할 neodb_ops_worker(F-1834)
		for role in owner app ro backup ops-worker; do
			f="$secrets_dir/neodb-secret-db-$role-scram"
			check_value "$f"
			# 평문이 잘못 들어오면 서버가 평문으로 받아 다시 해시한다 — 검증값 꼴이 아니면 여기서 멈춘다(F-147). 값 규칙을 통과했으므로 한 줄이다
			grep -Eq '^SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$' "$f" \
				|| fail "SCRAM-SHA-256 검증값 꼴이 아닙니다(scripts/prod-secrets.mjs로 만든 파일이어야 합니다): $f"
		done
	fi
fi

exec docker-entrypoint.sh "$@"
