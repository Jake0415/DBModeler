#!/bin/sh
# neodb/postgres 진입 스크립트 — 공식 이미지 진입점 앞에서 비밀 파일만 확인한다(T-P1-18, 인프라 03 §8 · followups F-147).
# 데이터 폴더가 비어 있을 때(첫 기동)만 본다: 초기화가 중간에 실패하면 데이터 폴더가 반쯤 만들어져 다음 기동이 초기화를 건너뛰므로,
# initdb가 손대기 전에 비밀 파일(슈퍼유저 비밀번호 · 역할 4개의 SCRAM-SHA-256 검증값)이 모두 맞는지 먼저 확인한다.
# 값은 출력하지 않는다(오류 문구는 경로만). 종료 코드 78 = 설정 오류.
set -eu

fail() {
	echo "neodb-postgres-entrypoint: $1" >&2
	exit 78
}

secrets_dir="${NEODB_SECRETS_PATH:-/run/secrets}"
perms="${NEODB_PERMS_CHECK:-enforce}"

check_file() {
	[ -f "$1" ] || fail "비밀 파일이 없습니다: $1"
	[ -r "$1" ] || fail "비밀 파일을 읽을 수 없습니다(이 컨테이너 UID $(id -u) 소유 · 0400이어야 합니다): $1"
	[ -s "$1" ] || fail "비밀 파일이 비어 있습니다: $1"
	mode=$(stat -c '%a' "$1")
	case "$mode" in
		*00) ;;
		*)
			case "$perms" in
				warn) echo "neodb-postgres-entrypoint: 경고 — 비밀 파일 권한이 느슨합니다(지금 $mode, 0400이어야 합니다): $1" >&2 ;;
				enforce) fail "비밀 파일 권한이 느슨합니다(지금 $mode, 소유자만 읽기 0400이어야 합니다): $1" ;;
				*) fail "NEODB_PERMS_CHECK는 enforce 또는 warn이어야 합니다" ;;
			esac
			;;
	esac
}

if [ "${1:-}" = postgres ] && [ ! -s "${PGDATA:?}/PG_VERSION" ]; then
	check_file "${POSTGRES_PASSWORD_FILE:-$secrets_dir/neodb-secret-db-super}"
	for role in owner app ro backup; do
		f="$secrets_dir/neodb-secret-db-$role-scram"
		check_file "$f"
		# 평문이 잘못 들어오면 서버가 평문으로 받아 다시 해시한다 — 검증값 꼴이 아니면 여기서 멈춘다(F-147)
		grep -Eq '^SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*:[A-Za-z0-9+/]+=*$' "$f" \
			|| fail "SCRAM-SHA-256 검증값 꼴이 아닙니다(scripts/prod-secrets.mjs로 만든 파일이어야 합니다): $f"
		[ "$(wc -l < "$f")" -le 1 ] || fail "검증값 파일은 한 줄이어야 합니다: $f"
	done
fi

exec docker-entrypoint.sh "$@"
