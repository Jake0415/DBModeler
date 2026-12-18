#!/bin/sh
# NeoDB 운영 스크립트(인프라 03 §11.1 · §14 I-05 · §17.3) — POSIX sh(dash · busybox ash · bash 모두).
#   neodb.sh install [--pubkey <공개 키 PEM>] [--require-signature] --tls-cert <인증서 PEM> --tls-key <개인 키 PEM> <neodb-<판>.tar>
#       오프라인 설치 묶음을 검증하고 설치 · 기동한다(T-P1-15a)
#   neodb.sh backup [--type auto|full|diff|incr]
#       DB 백업(pgBackRest — 저장소가 없으면 만들고 · WAL 보관 확인 · 백업 · 정리) + 파일 스냅샷(rsync --link-dest + manifest)(T-P1-15b · T-P6-703).
#       예약은 호스트 cron · systemd 타이머가 매일 새벽 부른다 — auto = 일요일 전체 · 다른 날 차등(docs/INSTALL.md §8)
#   neodb.sh restore (--time '<시간대가 있는 시각>' | --latest) [--force]
#       새 장비 · 같은 장비 복원(03 §7 · §17.1): 확인(저장소 · 키 · 시점) → 대상이 비었는지(비어 있지 않으면 --force 없이 거부 — 종료 1, 아무것도 바꾸지 않음) →
#       멈춤 → DB 복원(시점까지 WAL 재생 · 승격) → 파일 복원(시점 이전 마지막 스냅샷 · manifest 대조) → 모든 세션 무효화(sess_rev 일괄 +1 · 세션 행 삭제) →
#       역할 비밀번호를 이 서버 비밀 파일 값으로 다시 맞춤 → DB가 가리키는 파일 대조(없는 파일 = ‘복구 확인 필요’) → job-worker를 뺀 서비스 기동(메일 · 외부 전송 끔 — 03 §17.1) → 준비 확인
#   neodb.sh resume-jobs   복원 뒤 복구점 이후 보낸 메일 · 처리한 작업을 대조한 다음 job-worker를 다시 띄운다
#   neodb.sh sync-roles    설치된 판에 역할 맞춤(운영 쓰기 역할 neodb_ops_worker 로그인 · 비밀 파일 값 · 운영 점검의 스키마 수준 읽기)을 적용하고 띄운다(TP6G7E-01).
#       기존 설치에 반영하거나, install이 게시 뒤(DB 기동 · 역할 맞춤 · 기동 · 준비 확인)에서 멈췄을 때 원인을 고친 뒤 이어서 실행한다 — install은 이미 설치된 홈을 다시 받지 않는다.
#       설치된 판의 이미지 다이제스트 확인 → 빠진 비밀 파일만 만듦(있는 파일은 그대로) → DB만 기동 → 일회성 마이그레이션 → 역할 맞춤 → 운영 역할 확인
#       (실패하면 앱을 띄우지 않고 종료 1 · 완료를 기록하지 않음) → 전체 기동 · 준비 확인 → history에 sync-roles
#   neodb.sh upgrade | rollback | status | rotate-secrets | admin-bootstrap   아직 없음(종료 2)
#
# install 순서 — 앞 단계가 실패하면 다음으로 가지 않는다:
#   0) 경로 규칙(시작 전 — 어긋나면 종료 1, 아무것도 바꾸지 않음): 설치 홈 · 비밀 폴더 · TMPDIR · TLS 원본 · 공개 키는 절대 경로이고 . · .. · 빈 구성 요소(// · 끝의 /) · 줄바꿈이 없다.
#      비밀 폴더는 기본 위치($NEODB_HOME/secrets — 설치가 만든다)이거나, 따로 줄 때는 이미 있는 폴더(실제 경로로 비교)
#      신뢰 경계(TP115A-07 · 11 · 12 — 위협 모델: root가 아닌 사용자가 바꿀 수 있는 경로는 거부): root로만 실행 · 경로 인벤토리(INSTALL.md §3)의 설치 전에 있을 수 있는
#      경로 전부(묶음 · TMPDIR · 공개 키 · 설치 홈 · releases · neodb.env · 비밀 폴더 · TLS 원본 — 비어 있어도)를 한 함수(check_trust)로: 경로와 그 모든 조상(/까지 —
#      링크면 따라간 실제 경로와 그 조상도, 링크 대상에 줄바꿈이면 거부)이 root 소유 · 그룹 · 기타 쓰기 불가(sticky root 폴더는 그 아래 항목이 root 소유일 때만).
#      설치가 만드는 폴더(설치 홈 · 비밀 폴더)는 mkdir -p 없이 한 칸씩(umask 077) 만들며 칸마다 바로 같은 검사, 작업 폴더 · 게시 임시 폴더도 만든 직후 같은 검사
#   1) 묶음 점검: 원본을 fd 하나로 한 번만 연다(시험 열기 없이 — F-262 · 읽기 · 쓰기 — FIFO여도 막히지 않음) → 그 fd의 종류(일반 파일) · 크기 · TMPDIR 여유 공간(크기 × 2 + 64MiB) →
#      같은 fd에서 잰 크기 + 1바이트까지 작업 폴더(0700)로 복사 → 판정은 복사본으로(크기 = 잰 크기 · 여유 공간 — TP115A-09) · 이 뒤로는 그 사본만 쓴다 →
#      tar 항목 점검(일반 파일 · 폴더만 · 정규화 경로 · 허용 문자 · 같은 경로 두 번 없음 · 최상위 폴더 하나) → 풀기 →
#      풀린 결과에 파일 · 폴더 아닌 것 없음 → 서명(있을 때 · 서명 필수면 반드시) → SHA-256 목록 전체 · 목록 밖 파일 없음
#      여기서 어긋나면 임시 폴더만 지우고 종료 3 — docker · 설치 폴더를 건드리지 않는다(아무것도 바꾸지 않음)
#   2) 사전 점검: docker · compose · TLS 원본(설치 홈 · 비밀 폴더와 겹치지 않음 — 실제 경로 · 같은 파일. 설치 홈 · 비밀 폴더를 만든 뒤 실제 경로로 다시 확인) · 설치 잠금($NEODB_HOME/.install.lock) · 설치 홈이 비어 있음(기록 · current 없음) ·
#      같은 프로젝트 컨테이너 없음 — 이미 설치된 홈은 upgrade 몫(종료 1)
#   3) 이미지 대응: compose가 쓸 이미지 참조 전부 = DIGESTS 행(플랫폼 linux/amd64만) = 묶음 images/*.tar, tar마다 안의 태그(RepoTags) = 행의 참조 —
#      빠짐 · 남음 · 중복이면 불러오기 전에 종료 3
#   4) docker load 전부 → 모든 참조의 다이제스트 · 플랫폼(linux/amd64)을 다시 확인해 참조별 이미지 ID를 고정(다르면 종료 3, 기동하지 않음)
#   5) 설치 파일 · 기본 neodb.env: 실행별 임시 폴더($NEODB_HOME/.incoming.* — releases와 같은 부모)에 모두 준비한 뒤 마지막에 게시. 게시는 같은 파일 시스템 안
#      이름 바꾸기만(설치 홈 · releases · 임시 폴더의 장치(링크는 따라간 실제 폴더 — stat -L)가 다르거나, 같은 장치라도 하드 링크 시험이 실패하는 다른 마운트(bind mount)면
#      게시 전에 종료 1 — F-261). 게시 직전 게시 트리의 실제 소유 · 권한(그룹 · 기타 쓰기 없음)을 다시 본다(F-260 — install은 처음에 umask 022로 고정).
#      임시 폴더를 만든 뒤 장치:inode 기록 전 신호는 기록 뒤로 미룬다(지연 처리).
#      게시는 단계마다 ‘되돌릴 것 기록(장치:inode) → 옮김’ 순서, 게시 완료는 값 하나(PUBLISHED=1)로 판정 — 끝나기 전 실패 · 신호(INT · TERM · HUP)면
#      기록한 것 중 이 실행이 만든 것(장치:inode 같음)만 되돌린다(원래 있던 것은 그대로, 바뀌어 있으면 지우지 않고 경고). 끝난 뒤 신호면 되돌리지 않는다
#   6) 비밀 값: 묶음의 prod-secrets 도구를 검증한 neodb/api 이미지 ID(sha256:…)의 node로(망 없이 · --pull never) — 있는 파일은 덮지 않는다.
#      TLS: 운영자 원본을 이 실행의 비공개 임시 폴더(mktemp -d)를 거쳐 비밀 폴더로 복사하고 그 사본만 소유 101 · 0400(원본은 읽기만)
#   7) 기동 직전 다이제스트 다시 확인 → docker compose up --pull never → 컨테이너마다 그 서비스의 기대 이미지 ID와 1:1 대조 ·
#      서비스별 컨테이너 수 = 적용된 compose 설정의 기대 개수(서비스 목록 · deploy.replicas — 다르면 멈추고 종료 1)
#   8) 준비 대기: 서비스별 기대 개수만큼 running · healthy(일회성 db-migrate · worker-install은 성공 종료 0 — 0이 아니면 즉시 실패) · api 전부 /readyz 200 · web /healthz ·
#      HTTPS 입구(compose가 실제로 게시한 주소 · 포트 — docker compose port)
#   9) 결과 요약
#
# 환경 변수: NEODB_HOME(/opt/neodb) · NEODB_PROJECT(neodb — compose 프로젝트 · 컨테이너 이름 앞부분) ·
#   NEODB_SECRETS_DIR($NEODB_HOME/secrets — 다른 곳은 이미 있는 폴더만) · NEODB_READY_TIMEOUT(600초) ·
#   NEODB_SIGN_PUBKEY(= --pubkey) · NEODB_REQUIRE_SIGNATURE=1(= --require-signature) · NEODB_TLS_CERT · NEODB_TLS_KEY(= --tls-cert · --tls-key)
#   sudo는 기본 정책이 환경 변수를 지운다 — 관리자 권한으로 돌릴 때는 인자로 준다(docs/INSTALL.md).
# 쓰는 도구: POSIX sh 도구 + stat -c(%u %a · %d · %d:%i · -L %s — GNU · busybox) · head -c · readlink · /dev/fd(없으면 /proc/self/fd)
# 종료 코드: 0 성공 · 1 실패(신뢰 경계 · root 아님 · 복원 거부 포함) · 2 아직 없는 명령 · 3 묶음 무결성 실패(해시 · 서명 · 경로 · 항목 · 이미지 대응 · 다이제스트) · 64 사용법(복원 시점 꼴 포함)
set -u

EXIT_FAIL=1
EXIT_TODO=2
EXIT_INTEGRITY=3
EXIT_USAGE=64
NEODB_HOME="${NEODB_HOME:-/opt/neodb}"
NEODB_PROJECT="${NEODB_PROJECT:-neodb}"
NEODB_SECRETS_DIR="${NEODB_SECRETS_DIR:-$NEODB_HOME/secrets}"
NEODB_READY_TIMEOUT="${NEODB_READY_TIMEOUT:-600}"
STAGE=""
STAGE_ID=""
LOCK=""
INCOMING=""
INCOMING_ID=""
TLS_TMP=""
TLS_TMP_ID=""
# 게시(TP115A-04) — 되돌릴 것을 옮기기 ‘전에’ 한 줄씩 기록한다: <종류 tree|dir> <장치:inode> <게시 자리>(새것이 앞).
# 장치:inode는 임시 폴더 안 원본의 것 — 같은 파일 시스템 안 이름 바꾸기(mv)는 inode를 그대로 둔다. 원래 있던 것은 기록하지 않는다.
# 게시 완료는 값 하나(PUBLISHED=1 — 할당 한 번)로만 판정한다: 1이면 cleanup은 아무것도 되돌리지 않고, 0이면 기록대로 되돌린다
PUBLISHED=0
UNDO=""
# 이어 실행 안내(TP6G7E-01) — install은 게시 뒤, sync-roles는 처음부터 넣는다. 역할 맞춤 · 기동 실패 글에 붙는다
RESUME_HINT=""
# 같은 마운트 시험 링크(F-261 — mount_probe): 지금 걸려 있는 시험 링크 경로(줄마다) · 시험 파일의 장치:inode
PROBES=""
PROBE_ID=""
# 플랫폼(03 §17.3 — 리눅스 x86-64만)
PLATFORM=linux/amd64
# 묶음 안 경로 한 칸에 허용하는 문자(공백 · 제어 문자 · 줄바꿈 · 역빗금 없음)
NAME_RE='[A-Za-z0-9._@+-]+'

say() { printf '%s\n' "$*"; }
die() { _code=$1; shift; printf 'neodb.sh: %s\n' "$*" >&2; exit "$_code"; }
# 항목의 장치:inode(링크는 따라가지 않음 — GNU · busybox stat)
ident() { stat -c '%d:%i' "$1" 2>/dev/null; }
# 이 실행이 만든 항목만 지운다(TP115A-04) — 만든 직후(옮기기 전) 기록한 장치:inode와 지금 것이 같을 때만. 다르면 지우지 않고 경고 · 복구 안내.
# 신뢰 경계(TP115A-07) 덕분에 root가 아닌 사용자는 이 자리를 바꿀 수 없다 — 이 대조는 심층 방어다.
# $1 = tree(폴더째 · 파일 · 링크) | dir(빈 폴더만) · $2 = 기록한 장치:inode · $3 = 경로
rm_own() {
  [ -e "$3" ] || [ -L "$3" ] || return 0
  _now=$(ident "$3")
  if [ -z "$2" ] || [ "$_now" != "$2" ]; then
    printf 'neodb.sh: 경고 — %s는 이 실행이 만든 것이 아닙니다(장치:inode 기록 %s · 지금 %s) — 지우지 않았습니다. 누가 만들었는지 확인한 뒤 직접 정리하고 다시 install 합니다\n' "$3" "${2:-없음}" "${_now:-읽지 못함}" >&2
    return 0
  fi
  case "$1" in
    dir) rmdir "$3" 2>/dev/null || printf 'neodb.sh: 경고 — %s 안에 이 실행이 만들지 않은 항목이 있어 지우지 않았습니다 — 확인한 뒤 직접 정리합니다\n' "$3" >&2 ;;
    *) if [ -d "$3" ] && [ ! -L "$3" ]; then rm -rf "$3"; else rm -f "$3"; fi ;;
  esac
}
cleanup() {
  trap '' INT TERM HUP
  # 게시가 끝나지 않았으면(PUBLISHED ≠ 1) 기록한 것을 새것부터 되돌린다 — 이 실행이 만든 것(장치:inode 같음)만
  if [ "$PUBLISHED" != 1 ] && [ -n "$UNDO" ]; then
    printf '%s\n' "$UNDO" | while read -r _k _id _p; do [ -z "$_p" ] || rm_own "$_k" "$_id" "$_p"; done
  fi
  # 같은 마운트 시험 링크(F-261) — 시험 파일과 장치:inode가 같은 것만
  [ -z "$PROBES" ] || printf '%s' "$PROBES" | while IFS= read -r _p; do [ -z "$_p" ] || rm_own tree "$PROBE_ID" "$_p"; done
  [ -z "$INCOMING" ] || rm_own tree "$INCOMING_ID" "$INCOMING"
  [ -z "$TLS_TMP" ] || rm_own tree "$TLS_TMP_ID" "$TLS_TMP"
  [ -z "$STAGE" ] || rm_own tree "$STAGE_ID" "$STAGE"
  if [ -n "$LOCK" ]; then rmdir "$LOCK" 2>/dev/null; fi
}
trap cleanup EXIT
# 신호(TP115A-04) — 임시 폴더를 만든 뒤 장치:inode를 기록하기 전 구간(crit_begin ~ crit_end)에서는 표시만 하고, 기록이 끝난 뒤 처리한다(지연 처리).
# 그래야 cleanup이 ‘이 실행이 만든 것’을 알아보고 지운다(기록 전에 끝나면 이름 · 장치:inode가 없어 남는다)
DEFER=0
PENDING=""
on_sig() { if [ "$DEFER" = 1 ]; then PENDING=$1; else exit "$1"; fi; }
crit_begin() { DEFER=1; }
crit_end() { DEFER=0; [ -z "$PENDING" ] || exit "$PENDING"; }
trap 'on_sig 130' INT
trap 'on_sig 143' TERM
trap 'on_sig 129' HUP
# 임시 폴더 만들기 — umask 077 · 신호 지연 구간 안에서 만들고 장치:inode까지 기록한다. $1 = 부모 · $2 = 이름 앞부분 · 결과는 MT_DIR · MT_ID
make_temp() {
  crit_begin
  _um=$(umask)
  umask 077
  MT_DIR=$(mktemp -d "$1/$2.XXXXXX")
  _rc=$?
  MT_ID=''
  [ "$_rc" -ne 0 ] || MT_ID=$(ident "$MT_DIR")
  umask "$_um"
  return "$_rc"
}

usage() {
  say '사용법: neodb.sh install [--pubkey <공개 키 PEM>] [--require-signature] --tls-cert <인증서 PEM> --tls-key <개인 키 PEM> <neodb-<판>.tar>'
  say '        neodb.sh backup [--type auto|full|diff|incr]'
  say "        neodb.sh restore (--time '<시간대가 있는 시각 — 예 2026-12-17T03:15:00Z>' | --latest) [--force]"
  say '        neodb.sh resume-jobs'
  say '        neodb.sh sync-roles   (설치된 판에 역할 맞춤 적용 · 멈춘 설치 이어서)'
  say '        neodb.sh upgrade | rollback | status | rotate-secrets | admin-bootstrap   (아직 없음)'
}
usage_exit() { usage >&2; exit "$EXIT_USAGE"; }

# SHA-256 목록 확인 — sha256sum(GNU · busybox) 또는 shasum(macOS)
sums_check() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c "$1"
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 -c "$1"
  else say 'sha256sum · shasum이 없습니다'; return 1
  fi
}
# GNU tar는 C: 같은 이름을 원격 호스트로 읽는다 — 윈도우(Git Bash)에서 경로를 그대로 쓰게 한다
tar_local() { if tar --version 2>/dev/null | grep -q 'GNU tar'; then tar --force-local "$@"; else tar "$@"; fi; }
# release-manifest.json(JSON.stringify 두 칸 들여쓰기)의 최상위 문자열 값
manifest_value() { sed -n "s/^  \"$2\": \"\([^\"]*\)\",\{0,1\}\$/\1/p" "$1" | head -n 1; }

# ── 1) 묶음 점검 — 실패하면 아무것도 바꾸지 않고 종료 3 ─────────────────────────────
# tar 목록 점검 — GNU tar · busybox tar 모두의 `tar -tv` 첫 글자(종류)와 `tar -t` 경로로 본다.
check_entries() {
  _tar=$1
  _list=$(LC_ALL=C tar_local -tf "$_tar" 2>/dev/null) || die "$EXIT_INTEGRITY" "묶음을 tar로 읽지 못했습니다(깨졌거나 tar가 아님) — 설치하지 않았습니다"
  _vlist=$(LC_ALL=C tar_local -tvf "$_tar" 2>/dev/null) || die "$EXIT_INTEGRITY" "묶음을 tar로 읽지 못했습니다 — 설치하지 않았습니다"
  [ -n "$_list" ] || die "$EXIT_INTEGRITY" '빈 묶음입니다 — 설치하지 않았습니다'
  # 종류: 일반 파일(-) · 폴더(d)만. 링크(l · h · busybox의 ‘-> 대상’) · 장치(c · b) · FIFO(p) 등은 거부
  _odd=$(printf '%s\n' "$_vlist" | awk '{ t = substr($0, 1, 1) } (t != "-" && t != "d") || / -> / || / link to / { print; n++ } n >= 3 { exit }')
  [ -z "$_odd" ] || die "$EXIT_INTEGRITY" "묶음에 허용하지 않는 항목(링크 · 장치 · FIFO 등 — 일반 파일 · 폴더만 허용)이 있습니다: $_odd — 설치하지 않았습니다"
  [ "$(printf '%s\n' "$_list" | wc -l)" = "$(printf '%s\n' "$_vlist" | wc -l)" ] || die "$EXIT_INTEGRITY" '묶음 목록이 어긋납니다(이름에 줄바꿈 등) — 설치하지 않았습니다'
  TOP=$(printf '%s\n' "$_list" | head -n 1 | sed 's|/.*$||')
  case "$TOP" in neodb-[0-9]*) ;; *) die "$EXIT_INTEGRITY" "묶음 최상위 폴더가 neodb-<판>이 아닙니다($TOP) — 설치하지 않았습니다" ;; esac
  # 경로: 정규화된 상대 경로(빈 칸 · . · .. 없음) · 허용 문자만 · 모두 최상위 폴더 아래
  _bad=$(printf '%s\n' "$_list" | LC_ALL=C awk -v top="$TOP" -v re="^$NAME_RE(/$NAME_RE)*/?\$" '
    $0 !~ re || /(^|\/)\.\.?(\/|$)/ || ($0 != top && $0 != top "/" && index($0, top "/") != 1) { print; n++ } n >= 3 { exit }')
  [ -z "$_bad" ] || die "$EXIT_INTEGRITY" "묶음에 허용하지 않는 경로가 있습니다: $_bad — 설치하지 않았습니다"
  _dup=$(printf '%s\n' "$_list" | sed 's|/$||' | LC_ALL=C sort | uniq -d | head -n 3)
  [ -z "$_dup" ] || die "$EXIT_INTEGRITY" "묶음에 같은 경로가 두 번 있습니다(뒤 항목이 앞을 덮음): $_dup — 설치하지 않았습니다"
}

# 임시 공간 — 묶음 사본(크기 B)과 푼 파일(약 B)이 함께 있는 순간이 가장 크다 → 여유 ≥ B × 2 + 64MiB(로그 · 목록 · 파일 시스템 여유).
# 복사 전에는 원본 크기(ls -L — 열지 않음)로 미리 거르고(작은 TMPDIR을 채우지 않게), 판정은 복사본 크기로 다시 한다(TP115A-09). 여유는 복사 전에 잰 값.
# 모자라면 종료 1. df를 못 읽으면 경고만 하고 진행한다(복사 실패 · 복사본 크기 어긋남은 따로 잡는다)
TMP_AVAIL=""
space_ok() {
  _need=$(( $1 / 1024 * 2 + 65536 ))
  [ -n "$TMP_AVAIL" ] || return 0
  [ "$TMP_AVAIL" -ge "$_need" ] || die "$EXIT_FAIL" "임시 공간이 모자랍니다: ${TMPDIR:-/tmp} 여유 ${TMP_AVAIL}KiB · 필요 ${_need}KiB(묶음 사본 + 푼 파일 = 묶음 크기 × 2 + 64MiB) — TMPDIR을 넓은 곳으로 주고 다시 실행합니다. 아무것도 바꾸지 않았습니다"
}
check_tmp_space() {
  _size=$1
  BUNDLE_SIZE=$_size
  TMP_AVAIL=$(df -Pk "${TMPDIR:-/tmp}" 2>/dev/null | awk 'NR == 2 {print $4}')
  case "$TMP_AVAIL" in
    ''|*[!0-9]*) TMP_AVAIL=''; say "neodb.sh: 경고 — ${TMPDIR:-/tmp} 여유 공간을 읽지 못했습니다(df). 묶음 크기 × 2 + 64MiB($(( _size / 1024 * 2 + 65536 ))KiB)가 필요합니다" >&2 ;;
  esac
  space_ok "$_size"
}

verify_bundle() {
  _bundle=$1
  # 원본은 여기서 한 번만 연다(fd 3 — TP115A-09). 읽기 · 쓰기로 열면 FIFO여도 막히지 않는다. 읽기 전용 매체(쓰기로 못 엶)는 아무도 바꿀 수 없으니 읽기로 연다.
  # 종류 · 크기 · 복사 모두 이 fd로 한다 — 경로를 다시 열지 않으므로 연 뒤 경로가 바뀌어도 처음 연 파일만 읽는다(경로는 신뢰 경계를 이미 통과)
  # 시험 열기 없이 바로 fd 3으로 연다(F-262 — 연 fd를 검사 · 복사까지 그대로 쓴다). `command exec`는 열기 실패에도 셸을 끝내지 않는다(POSIX — 특수 내장 명령의 종료 성질을 없앰),
  # 오류 문구만 { } 2>/dev/null로 버린다(묶음 밖 리디렉션은 이 묶음 동안만)
  if { command exec 3<>"$_bundle"; } 2>/dev/null; then :
  elif [ -f "$_bundle" ] && { command exec 3<"$_bundle"; } 2>/dev/null; then :
  else die "$EXIT_FAIL" "묶음을 열지 못했습니다: $_bundle — 아무것도 바꾸지 않았습니다"
  fi
  _fd=/dev/fd/3
  [ -e "$_fd" ] || _fd=/proc/self/fd/3
  [ -f "$_fd" ] || die "$EXIT_FAIL" "묶음이 일반 파일이 아닙니다(연 fd 기준 — 폴더 · 장치 · FIFO 등): $_bundle — 아무것도 바꾸지 않았습니다"
  _osize=$(stat -L -c %s "$_fd" 2>/dev/null)
  case "$_osize" in ''|*[!0-9]*) die "$EXIT_FAIL" "묶음 크기를 읽지 못했습니다: $_bundle — 아무것도 바꾸지 않았습니다" ;; esac
  check_tmp_space "$_osize"
  make_temp "$TMP_ROOT" neodb-install || { crit_end; die "$EXIT_FAIL" '임시 폴더를 만들지 못했습니다'; }
  STAGE=$MT_DIR
  STAGE_ID=$MT_ID
  crit_end
  check_trust '작업 폴더(STAGE)' "$STAGE" dirx '작업 폴더를 만든 뒤 — 설치하지 않았습니다'
  # 읽는 양은 잰 크기 + 1바이트까지(더 길면 아래 크기 대조에서 걸린다). 이 뒤로는 검사 · 풀기 모두 이 사본만 쓴다
  head -c "$((BUNDLE_SIZE + 1))" <&3 > "$STAGE/bundle.tar" || die "$EXIT_FAIL" "묶음을 임시 폴더로 복사하지 못했습니다(${TMPDIR:-/tmp} 공간 확인) — 설치하지 않았습니다"
  exec 3<&-
  # 판정은 복사본으로(TP115A-09) — 종류(일반 파일) · 크기 = 잰 크기(다르면 그 사이 바뀐 것) · 여유 공간(복사본 크기 × 2 + 64MiB ≤ 복사 전 여유)
  [ -f "$STAGE/bundle.tar" ] && [ ! -L "$STAGE/bundle.tar" ] || die "$EXIT_FAIL" "묶음 복사본이 일반 파일이 아닙니다 — 설치하지 않았습니다"
  _csize=$(ls -ln "$STAGE/bundle.tar" | awk '{print $5}')
  [ "$_csize" = "$BUNDLE_SIZE" ] || die "$EXIT_FAIL" "묶음이 점검하는 동안 바뀌었습니다(복사본 크기 ${_csize:-?} · 잰 크기 $BUNDLE_SIZE): $_bundle — 설치하지 않았습니다"
  space_ok "$_csize"
  check_entries "$STAGE/bundle.tar"
  mkdir "$STAGE/x" || die "$EXIT_FAIL" '임시 폴더를 만들지 못했습니다'
  tar_local -xf "$STAGE/bundle.tar" -C "$STAGE/x" || die "$EXIT_INTEGRITY" '묶음을 풀지 못했습니다 — 설치하지 않았습니다'
  rm -f "$STAGE/bundle.tar"
  # 풀린 결과 다시 확인 — 파일 · 폴더가 아닌 항목(링크 · 장치 · FIFO · 소켓)이나 허용 문자 밖 이름이 하나라도 있으면 거부
  _odd=$(find "$STAGE/x" ! -type f ! -type d | head -n 3)
  [ -z "$_odd" ] || die "$EXIT_INTEGRITY" "풀린 묶음에 파일 · 폴더가 아닌 항목이 있습니다 — 설치하지 않았습니다"
  _odd=$(cd "$STAGE/x" && LC_ALL=C find . -name '*[!A-Za-z0-9._@+-]*' | head -n 3)
  [ -z "$_odd" ] || die "$EXIT_INTEGRITY" "풀린 묶음에 허용하지 않는 이름이 있습니다 — 설치하지 않았습니다"
  [ "$(ls -A "$STAGE/x")" = "$TOP" ] || die "$EXIT_INTEGRITY" '풀린 묶음의 최상위가 폴더 하나가 아닙니다 — 설치하지 않았습니다'
  REL_SRC="$STAGE/x/$TOP"
  [ -f "$REL_SRC/SHA256SUMS" ] || die "$EXIT_INTEGRITY" 'SHA256SUMS(해시 목록)가 없습니다 — 설치하지 않았습니다'
  # 해시 목록 꼴: "<64 hex>  <경로>", 경로는 정규화된 상대 경로 · 같은 경로 두 번 없음 · 빈 목록 아님
  if grep -v -E "^[0-9a-f]{64}  $NAME_RE(/$NAME_RE)*\$" "$REL_SRC/SHA256SUMS" | grep -q .; then die "$EXIT_INTEGRITY" 'SHA256SUMS 꼴이 이상합니다 — 설치하지 않았습니다'; fi
  if grep -E '^[0-9a-f]{64}  (.*/)?\.\.?(/|$)' "$REL_SRC/SHA256SUMS" | grep -q .; then die "$EXIT_INTEGRITY" 'SHA256SUMS에 허용하지 않는 경로가 있습니다 — 설치하지 않았습니다'; fi
  [ -z "$(sed 's/^[0-9a-f]\{64\}  //' "$REL_SRC/SHA256SUMS" | LC_ALL=C sort | uniq -d)" ] || die "$EXIT_INTEGRITY" 'SHA256SUMS에 같은 경로가 두 번 있습니다 — 설치하지 않았습니다'
  grep -q . "$REL_SRC/SHA256SUMS" || die "$EXIT_INTEGRITY" 'SHA256SUMS가 비어 있습니다 — 설치하지 않았습니다'
  # 서명 확인 → 전체 해시 확인(03 §17.3 순서). 공개 키를 주면 서명 필수
  if [ -f "$REL_SRC/SHA256SUMS.sig" ]; then
    [ -n "$PUBKEY" ] || die "$EXIT_INTEGRITY" '서명 파일이 있는데 공개 키(--pubkey 또는 NEODB_SIGN_PUBKEY)를 주지 않았습니다 — 설치하지 않았습니다'
    [ -f "$PUBKEY" ] || die "$EXIT_INTEGRITY" "공개 키 파일이 없습니다: $PUBKEY — 설치하지 않았습니다"
    openssl dgst -sha256 -verify "$PUBKEY" -signature "$REL_SRC/SHA256SUMS.sig" "$REL_SRC/SHA256SUMS" >/dev/null 2>&1 \
      || die "$EXIT_INTEGRITY" '서명이 맞지 않습니다 — 설치하지 않았습니다'
    SIGNATURE='확인함(SHA256SUMS.sig)'
  elif [ -n "$PUBKEY" ] || [ "$REQUIRE_SIG" = 1 ]; then
    die "$EXIT_INTEGRITY" '서명 없는 묶음입니다(서명 필수로 설정됨) — 설치하지 않았습니다'
  else
    SIGNATURE='없음 — 서명 방식은 D-8 결정 전, 해시 목록만 확인'
  fi
  _log="$STAGE/sums.log"
  if ! (cd "$REL_SRC" && sums_check SHA256SUMS) >"$_log" 2>&1; then
    grep -v ': OK$' "$_log" | head -n 5 >&2
    die "$EXIT_INTEGRITY" 'SHA-256 해시가 맞지 않습니다 — 묶음이 바뀌었거나 깨졌습니다. 설치하지 않았습니다'
  fi
  # 목록 밖 파일이 없어야 한다(SHA256SUMS · 서명 파일만 예외) — 하위 폴더까지
  _files=$(cd "$REL_SRC" && find . -type f | sed 's|^\./||' | grep -v -x -e SHA256SUMS -e SHA256SUMS.sig | LC_ALL=C sort)
  _listed=$(sed 's/^[0-9a-f]\{64\}  //' "$REL_SRC/SHA256SUMS" | LC_ALL=C sort)
  [ "$_files" = "$_listed" ] || die "$EXIT_INTEGRITY" '해시 목록에 없는 파일이 묶음에 있습니다 — 설치하지 않았습니다'
  HASH_COUNT=$(grep -c . "$REL_SRC/SHA256SUMS")
  VERSION=$(manifest_value "$REL_SRC/release-manifest.json" version)
  TAG=$(manifest_value "$REL_SRC/release-manifest.json" imageTag)
  [ -n "$VERSION" ] && [ -n "$TAG" ] || die "$EXIT_INTEGRITY" 'release-manifest.json에서 판 · 이미지 태그를 읽지 못했습니다 — 설치하지 않았습니다'
  [ "neodb-$VERSION" = "$TOP" ] || die "$EXIT_INTEGRITY" "명세의 판($VERSION)이 묶음 폴더($TOP)와 다릅니다 — 설치하지 않았습니다"
  say "묶음 검증 통과: $TOP · 해시 $HASH_COUNT개 · 서명 $SIGNATURE"
}

# compose — 게시 전에는 묶음의 compose 파일, 게시 뒤에는 설치 폴더의 것. 설정은 neodb.env(없으면 묶음의 .env.example)
COMPOSE_FILE_PATH=""
ENV_FILE_PATH=""
compose() {
  COMPOSE_PROJECT_NAME="$NEODB_PROJECT" NEODB_VERSION="$TAG" NEODB_SECRETS_DIR="$NEODB_SECRETS_DIR" \
    docker compose -p "$NEODB_PROJECT" --env-file "$ENV_FILE_PATH" -f "$COMPOSE_FILE_PATH" "$@"
}
# 이 프로젝트의 컨테이너 상태 한 줄씩: <서비스> <이름> <상태> <건강>
states() { compose ps -a --format '{{.Service}} {{.Name}} {{.State}} {{.Health}}' 2>/dev/null; }

# ── 0) 경로 규칙 — 허용하는 꼴을 좁힌다(경우마다 막지 않는다). 어긋나면 시작 전 종료 1 ───────────────
# 절대 경로 · . · .. · 빈 구성 요소(// · 끝의 /) · 줄바꿈(CR · LF) 없음. 이 꼴이면 아직 없는 꼬리를 그대로 붙여도 mkdir -p가 만드는 곳과 같다
NL='
'
CR=$(printf '\r')
path_ok() {
  case "$1" in /*) ;; *) return 1 ;; esac
  case "$1" in *"$NL"*|*"$CR"*) return 1 ;; esac
  case "$1/" in *//*|*/./*|*/../*) return 1 ;; esac
  return 0
}
check_paths() {
  for _pair in "NEODB_HOME=$NEODB_HOME" "NEODB_SECRETS_DIR=$NEODB_SECRETS_DIR" "TMPDIR=$TMP_ROOT" "--tls-cert=$TLS_CERT" "--tls-key=$TLS_KEY" "--pubkey=$PUBKEY"; do
    _n=${_pair%%=*}
    _v=${_pair#*=}
    case "$_n" in --*) [ -n "$_v" ] || continue ;; esac
    path_ok "$_v" || die "$EXIT_FAIL" "경로 규칙에 맞지 않습니다 — $_n($_v): 절대 경로이고 . · .. · 빈 구성 요소(// · 끝의 /) · 줄바꿈이 없어야 합니다. 아무것도 바꾸지 않았습니다"
  done
  # 묶음 — 상대 경로면 지금 폴더의 실제 경로를 붙였다. 줄바꿈이 든 경로는 받지 않는다(검사 경로와 실제 경로가 달라지지 않게)
  case "$BUNDLE" in *"$NL"*|*"$CR"*) die "$EXIT_FAIL" '경로 규칙에 맞지 않습니다 — 묶음 경로에 줄바꿈이 있습니다. 아무것도 바꾸지 않았습니다' ;; esac
  # 비밀 폴더 — 기본 위치는 설치가 만든다. 다른 곳은 이미 있는 폴더만(없는 경로를 설치가 만들지 않는다 — 실제 경로는 사전 점검에서 비교)
  if [ "$NEODB_SECRETS_DIR" != "$NEODB_HOME/secrets" ] && [ ! -d "$NEODB_SECRETS_DIR" ]; then
    die "$EXIT_FAIL" "비밀 폴더($NEODB_SECRETS_DIR)를 따로 줄 때는 이미 있는 폴더여야 합니다(기본은 \$NEODB_HOME/secrets — 설치가 만든다). 아무것도 바꾸지 않았습니다"
  fi
  trust_inventory '아무것도 바꾸지 않았습니다'
}

# ── 0-1) 신뢰 경계(TP115A-07 · 11 · 12) — 위협 모델: install은 root가 돌린다. 경로를 바꿀 수 있는 주체가 root뿐이면 검사 뒤 경로가 바뀌는 경합은
# 위협 모델 밖이다(root는 원래 무엇이든 할 수 있다). root가 아닌 사용자가 바꿀 수 있는 경로는 설치를 거부한다(sshd StrictModes와 같은 생각).
# 경로 인벤토리(INSTALL.md §3 표) — 설치가 읽거나 쓰는 경로 중 설치 전에 있을 수 있는 것 전부를 이 한 함수(check_trust)로 본다(비어 있어도).
# 설치가 새로 만드는 것(작업 폴더 · 설치 홈 · 비밀 폴더 · 게시 임시 폴더 · TLS 임시 폴더)은 만든 직후 같은 함수로 다시 본다. $1 = 언제 · 무엇을 바꿨는지
trust_inventory() {
  check_trust TMPDIR "$TMP_ROOT" parent "$1"
  check_trust 묶음 "$BUNDLE" file "$1"
  [ -z "$PUBKEY" ] || check_trust --pubkey "$PUBKEY" file "$1"
  check_trust NEODB_HOME "$NEODB_HOME" dir "$1"
  check_trust releases "$NEODB_HOME/releases" dir "$1"
  check_trust neodb.env "$NEODB_HOME/neodb.env" optfile "$1"
  check_trust NEODB_SECRETS_DIR "$NEODB_SECRETS_DIR" dir "$1"
  [ -z "$TLS_CERT" ] || check_trust --tls-cert "$TLS_CERT" file "$1"
  [ -z "$TLS_KEY" ] || check_trust --tls-key "$TLS_KEY" file "$1"
}
# 규칙 — 경로와 그 모든 조상(/까지)의 칸마다:
#   · root 소유(UID 0) · 그룹 · 기타 쓰기 불가
#   · 그룹 · 기타가 쓸 수 있는 폴더는 sticky 비트가 있는 root 소유 폴더(/tmp 꼴)이고 그 아래로 더 갈 칸이 있을 때만 지나간다(다음 칸이 root 소유인지 이어서 본다 — 대상 자신이면 거부)
#   · 링크 칸은 링크 자체가 root 소유여야 하고, 따라간 경로(남은 칸을 붙여)를 처음부터 같은 규칙으로 다시 본다(40번까지).
#     링크 대상은 표지 글자를 붙였다 떼어 끝의 줄바꿈까지 그대로 읽고, 비었거나 줄바꿈이 들어 있으면 거부한다(검사 경로 = 실제 경로)
#   · 없는 칸: make면 검증한 부모 아래에서 한 칸씩 mkdir(부르는 쪽이 umask 077) → 바로 그 칸을 같은 규칙으로 → 다음 칸(mkdir -p 쓰지 않음)
# 어긋나면 종료 1. $1 = 이름(설명용) · $2 = 경로 · $4 = 언제 · 무엇을 바꿨는지 ·
# $3 = file(있어야 하고 일반 파일) | optfile(없어도 되고, 있으면 일반 파일) | dir(없어도 되고, 있으면 폴더) | dirx(있어야 하고 폴더) | make(없는 칸을 만들고 폴더) |
#      parent(있어야 하는 폴더 — 그 아래에 root 소유 작업 폴더를 만들어 쓴다: TMPDIR. 그래서 마지막 칸이 sticky root 폴더(/tmp)여도 지나간다 — 만든 작업 폴더는 만든 직후 따로 본다)
trust_fail() { die "$EXIT_FAIL" "신뢰 경계에 맞지 않습니다 — $1($2): $3. root가 아닌 사용자가 바꿀 수 있는 경로는 받지 않습니다(위협 모델 — docs/INSTALL.md §3 ‘신뢰 경계’). $_tw"; }
# 통과한 칸 캐시(F-337) — 이 실행 안에서 ‘root 소유 · 그룹 · 기타 쓰기 불가’로 통과한 칸(링크 아님)은 다시 stat하지 않는다.
# TOCTOU 검토: 통과한 칸은 root만 바꿀 수 있고(그 조상도 모두 같은 검사를 먼저 통과 — 위쪽부터 본다), root의 변경은 위협 모델 밖이다(§0-1).
# 그래서 캐시가 판정을 바꾸지 않는다. 캐시하지 않는 것: 거부 · sticky 폴더 통과(아래 칸에 따라 달라짐) · 링크 칸(매번 따라감) · 없는 칸(만든 뒤 처음 보는 칸은 캐시에 없음)
# 항목 구분은 줄바꿈 — 경로에 들어올 수 있는 글자(| 등)로 나누면 ‘/a|/b’가 캐시의 /a · /b 두 항목으로 읽힌다(TP6702-01).
# 줄바꿈이 든 칸은 캐시에 넣지도 찾지도 않는다(늘 stat) — 그래서 한 항목 = 한 줄 = 정확히 같은 경로만 맞는다.
TRUST_OK=$NL
# 한 칸(링크 아님) — $1 = 이름 · $2 = 칸 경로 · $3 = 그 아래 남은 칸
trust_item() {
  _tcache=1
  case "$2" in *"$NL"*) _tcache=0 ;; esac
  if [ "$_tcache" = 1 ]; then case "$TRUST_OK" in *"$NL$2$NL"*) return 0 ;; esac; fi
  _to=$(stat -c '%u %a' "$2" 2>/dev/null) || trust_fail "$1" "$2" '소유 · 권한을 읽지 못했습니다'
  _tu=${_to%% *}
  _tm=${_to#* }
  case "$_tu" in ''|*[!0-9]*) trust_fail "$1" "$2" "소유를 읽지 못했습니다($_to)" ;; esac
  case "$_tm" in ''|*[!0-7]*) trust_fail "$1" "$2" "권한을 읽지 못했습니다($_to)" ;; esac
  [ "$_tu" = 0 ] || trust_fail "$1" "$2" "root 소유가 아닙니다(UID $_tu) — 운영자가 chown root:root '$2' 로 고치거나 root 소유 폴더를 줍니다"
  _tv=$((0$_tm))
  if [ $((_tv & 18)) -eq 0 ]; then [ "$_tcache" = 0 ] || TRUST_OK="$TRUST_OK$2$NL"; return 0; fi
  if [ -d "$2" ] && [ $((_tv & 512)) -ne 0 ]; then
    case "$3" in *[!/]*) return 0 ;; esac
    trust_fail "$1" "$2" "sticky 폴더(권한 $_tm) 자신은 다른 사용자도 쓸 수 있습니다 — 그 아래 root 소유 폴더를 줍니다"
  fi
  trust_fail "$1" "$2" "그룹 · 기타가 쓸 수 있습니다(권한 $_tm) — 운영자가 chmod go-w '$2' 로 고칩니다"
}
check_trust() {
  _tn=$1; _tq=$2; _tk=$3; _tw=$4; _th=0
  _tchild=''
  [ "$_tk" != parent ] || _tchild=/c
  while :; do
    _trest=${_tq#/}
    _tpre=''
    _tnext=''
    trust_item "$_tn" / "$_trest"
    while [ -n "$_trest" ]; do
      case "$_trest" in */*) _tc=${_trest%%/*}; _trest=${_trest#*/} ;; *) _tc=$_trest; _trest='' ;; esac
      [ -n "$_tc" ] || continue
      _tpre="$_tpre/$_tc"
      if [ ! -e "$_tpre" ] && [ ! -L "$_tpre" ]; then
        case "$_tk" in
          make) mkdir "$_tpre" 2>/dev/null || [ -e "$_tpre" ] || [ -L "$_tpre" ] || trust_fail "$_tn" "$_tpre" '만들지 못했습니다(권한 · 공간 확인)' ;;
          dir|optfile) return 0 ;;
          *) trust_fail "$_tn" "$_tpre" '없습니다' ;;
        esac
      fi
      if [ -L "$_tpre" ]; then
        _to=$(stat -c '%u %a' "$_tpre" 2>/dev/null)
        [ "${_to%% *}" = 0 ] || trust_fail "$_tn" "$_tpre" "링크가 root 소유가 아닙니다(UID ${_to%% *}) — root 소유 링크나 실제 경로를 줍니다"
        _th=$((_th + 1))
        [ "$_th" -le 40 ] || trust_fail "$_tn" "$_tpre" '링크를 40번 넘게 따라갔습니다(순환)'
        _tl=$(readlink -- "$_tpre" && printf x) || trust_fail "$_tn" "$_tpre" '링크 대상을 읽지 못했습니다'
        _tl=${_tl%x}
        _tl=${_tl%?}
        case "$_tl" in ''|*"$NL"*|*"$CR"*) trust_fail "$_tn" "$_tpre" '링크 대상이 비었거나 줄바꿈이 들어 있습니다(검사 경로와 실제 경로가 달라질 수 있음)' ;; esac
        case "$_tl" in /*) _tnext=$_tl ;; *) _tnext="${_tpre%/*}/$_tl" ;; esac
        [ -z "$_trest" ] || _tnext="$_tnext/$_trest"
        break
      fi
      trust_item "$_tn" "$_tpre" "$_trest$_tchild"
    done
    if [ -n "$_tnext" ]; then _tq=$_tnext; continue; fi
    [ -n "$_tpre" ] || _tpre=/
    case "$_tk" in
      file|optfile) [ -f "$_tpre" ] || trust_fail "$_tn" "$_tpre" '일반 파일이 아닙니다(root 소유 일반 파일만)' ;;
      *) [ -d "$_tpre" ] || trust_fail "$_tn" "$_tpre" '폴더가 아닙니다' ;;
    esac
    return 0
  done
}
# 설치가 만드는 폴더(설치 홈 · 비밀 폴더) — 검증한 부모 아래에서 한 칸씩 root가 umask 077로 만들고(새 칸 0700) 칸마다 바로 신뢰 경계를 본다
trust_make() { _um=$(umask); umask 077; check_trust "$1" "$2" make "$3"; umask "$_um"; }

# ── 2) 사전 점검 — 잠금 말고는 아무것도 바꾸지 않는다 ────────────────────────────────
# 경로의 실제 위치 — 심볼릭 링크를 따라가고(40번까지), 아직 없는 꼬리는 있는 조상의 실제 경로 뒤에 그대로 붙인다(POSIX: readlink · cd -P).
# 꼬리에는 . · ..가 없다(경로 규칙) — 그래도 설치가 만든 뒤에는 꼬리 없이(전부 있는 경로로) 다시 확인한다. 조상으로 못 들어가면 실패
real_path() {
  _p=$1
  _i=0
  while [ -L "$_p" ] && [ "$_i" -lt 40 ]; do
    _l=$(readlink -- "$_p" && printf x) || break
    _l=${_l%x}
    _l=${_l%?}
    case "$_l" in /*) _p=$_l ;; *) _p="$(dirname "$_p")/$_l" ;; esac
    _i=$((_i + 1))
  done
  _tail=''
  while [ ! -d "$_p" ]; do
    _tail="/$(basename "$_p")$_tail"
    _n=$(dirname "$_p")
    [ "$_n" != "$_p" ] || break
    _p=$_n
  done
  _d=$(cd -P "$_p" 2>/dev/null && pwd -P && printf x) || return 1
  _d=${_d%x}
  _d=${_d%?}
  [ "$_d" != / ] || _d=''
  printf '%s%s\n' "$_d" "$_tail"
}
# $1이 $2 자신이거나 그 아래인가
is_under() { case "$1/" in "${2%/}"/*) return 0 ;; esac; return 1; }
# TLS 원본은 설치가 쓰는 곳(설치 홈 · 비밀 폴더)과 겹치면 안 된다 — 실제 경로(링크를 따라간 뒤)로 보고, 같은 파일(-ef · 하드 링크)도 본다.
# 겹치면 쓰기 전에 거부(설치가 원본을 지우거나 덮거나 소유 · 권한을 바꾸지 않게). $1 = 언제(사전 점검 · 설치 홈을 만든 뒤 · 비밀 폴더를 만든 뒤)
check_tls_apart() {
  _rh=$(real_path "$NEODB_HOME") || die "$EXIT_FAIL" "설치 홈의 실제 경로를 확인하지 못했습니다($1): $NEODB_HOME"
  _rs=$(real_path "$NEODB_SECRETS_DIR") || die "$EXIT_FAIL" "비밀 폴더의 실제 경로를 확인하지 못했습니다($1): $NEODB_SECRETS_DIR"
  for _f in "$TLS_CERT" "$TLS_KEY"; do
    [ -f "$_f" ] && [ -r "$_f" ] || die "$EXIT_FAIL" "TLS 파일을 읽을 수 없습니다: $_f"
    _rf=$(real_path "$_f") || die "$EXIT_FAIL" "TLS 원본의 실제 경로를 확인하지 못했습니다: $_f"
    if is_under "$_rf" "$_rh" || is_under "$_rf" "$_rs"; then
      die "$EXIT_FAIL" "TLS 원본($_f)이 설치가 쓰는 폴더($NEODB_HOME · $NEODB_SECRETS_DIR — 실제 경로 $_rh · $_rs) 안에 있습니다($1) — 원본은 설치 홈 · 비밀 폴더 밖에 둡니다(기관 보관 위치 그대로). 원본은 바꾸지 않았습니다"
    fi
    _same=$(find "$_rh/" "$_rs/" -type f 2>/dev/null | while IFS= read -r _x; do [ ! "$_f" -ef "$_x" ] || { printf '%s\n' "$_x"; break; }; done)
    [ -z "$_same" ] || die "$EXIT_FAIL" "TLS 원본($_f)이 설치 홈 · 비밀 폴더 안 파일($_same)과 같은 파일(하드 링크)입니다($1) — 원본은 설치 홈 · 비밀 폴더 밖에 둡니다"
  done
  # 사본 자리는 일반 파일이거나 없어야 한다(폴더 · 링크면 그 안 · 그 대상으로 옮겨지게 된다)
  for _t in "$NEODB_SECRETS_DIR/neodb-tls-cert" "$NEODB_SECRETS_DIR/neodb-tls-key"; do
    if [ -L "$_t" ] || { [ -e "$_t" ] && [ ! -f "$_t" ]; }; then
      die "$EXIT_FAIL" "TLS 사본 자리($_t)가 일반 파일이 아닙니다(폴더 · 링크) — 확인해 치우고 다시 실행합니다"
    fi
  done
}
# 게시는 같은 파일 시스템 안 이름 바꾸기(mv)만(TP115A-04) — 설치 홈 · releases(있으면) · 게시 임시 폴더(있으면)의 장치가 같아야 한다.
# 다르면 mv가 복사 + 지우기가 되어 원자적이지 않다 → 종료 1. $1 = 언제 · 무엇을 바꿨는지
# 장치는 링크를 따라간 실제 폴더의 것(stat -L — F-261: 허용된 root 소유 링크인 설치 홈이 링크 자체 장치로 잘못 거부되지 않게).
# 장치 번호만으로는 같은 파일 시스템의 다른 bind mount를 가려내지 못한다(F-261) — 게시 직전(게시 임시 폴더가 있을 때)에는 mount_probe로 다시 본다
same_fs() {
  _hd=$(stat -L -c %d "$NEODB_HOME" 2>/dev/null)
  for _x in "$NEODB_HOME/releases" ${INCOMING:+"$INCOMING"}; do
    [ -e "$_x" ] || continue
    _xd=$(stat -L -c %d "$_x" 2>/dev/null)
    [ -n "$_hd" ] && [ "$_xd" = "$_hd" ] || die "$EXIT_FAIL" "$_x가 설치 홈과 다른 파일 시스템입니다(장치 ${_xd:-?} · 설치 홈 ${_hd:-?}) — 게시는 같은 파일 시스템 안 이름 바꾸기만 합니다(원자적 게시). releases를 설치 홈과 같은 파일 시스템에 둡니다. $1"
  done
  [ -z "$INCOMING" ] || mount_probe "$1"
}
# 같은 마운트 확인(F-261) — 게시 임시 폴더 안 시험 파일을 게시 자리의 부모(설치 홈 · 있으면 releases)에 하드 링크로 걸어 본다.
# 하드 링크는 마운트 경계(같은 장치 번호의 bind mount 포함)를 넘지 못한다(EXDEV) — 걸리면 그 사이 이름 바꾸기도 복사로 바뀌지 않는다.
# 시험 링크는 만든 시험 파일과 장치:inode가 같으므로 cleanup의 rm_own이 ‘이 실행이 만든 것’으로 알아보고 지운다(신호로 끊겨도 남지 않음)
mount_probe() {
  _pf="$INCOMING/.mount-probe"
  [ -f "$_pf" ] || : > "$_pf" || die "$EXIT_FAIL" "같은 마운트 확인용 시험 파일을 만들지 못했습니다 — $1"
  PROBE_ID=$(ident "$_pf")
  for _pd in "$NEODB_HOME" "$NEODB_HOME/releases"; do
    [ -d "$_pd" ] || continue
    _pl="$_pd/${INCOMING##*/}.probe"
    PROBES="$PROBES$_pl$NL"
    ln "$_pf" "$_pl" 2>/dev/null || die "$EXIT_FAIL" "$_pd가 게시 임시 폴더($INCOMING)와 다른 마운트입니다(하드 링크 시험 실패 — 장치 번호가 같은 bind mount 경계 포함) — 게시는 같은 마운트 안 이름 바꾸기만 합니다(원자적 게시). releases를 설치 홈과 같은 마운트에 둡니다. $1"
    rm -f "$_pl"
  done
  rm -f "$_pf"
  PROBES=""
}
preflight() {
  docker version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker를 쓸 수 없습니다(엔진 · 권한 확인)'
  docker compose version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker compose(v2)를 쓸 수 없습니다'
  [ -n "$TLS_CERT" ] && [ -n "$TLS_KEY" ] || die "$EXIT_FAIL" 'TLS 원본을 --tls-cert <인증서 PEM> --tls-key <개인 키 PEM>로 줍니다(기관 인증서 · 내부 CA 체인 포함) — docs/INSTALL.md'
  check_tls_apart '사전 점검'
  # 설치 잠금 — 같은 설치 홈에 동시에 install이 돌지 않게(mkdir은 원자적). 설치 홈을 만든 뒤 잠금 전에 실제 경로로 다시 확인
  trust_make NEODB_HOME "$NEODB_HOME" '설치 홈을 만든 뒤(한 칸씩) — 잠금 · 불러오기 전에 멈췄습니다'
  check_tls_apart '설치 홈을 만든 뒤'
  same_fs '잠금 · 불러오기 전에 멈췄습니다(아무것도 게시하지 않음)'
  mkdir "$NEODB_HOME/.install.lock" 2>/dev/null \
    || die "$EXIT_FAIL" "다른 설치가 진행 중입니다(잠금 $NEODB_HOME/.install.lock) — 진행 중인 설치가 없으면 그 폴더를 지우고 다시 실행합니다"
  LOCK="$NEODB_HOME/.install.lock"
  # 설치 홈이 이미 쓰이는가 — 프로젝트 이름과 상관없이 기록 · current · 릴리스가 있으면 install하지 않는다
  if [ -e "$NEODB_HOME/current" ] || [ -L "$NEODB_HOME/current" ] || [ -e "$NEODB_HOME/current-version" ] || [ -e "$NEODB_HOME/history" ] \
    || [ -n "$(ls -A "$NEODB_HOME/releases" 2>/dev/null)" ]; then
    die "$EXIT_FAIL" "이미 설치된 설치 홈입니다($NEODB_HOME — history · current · releases 있음). 새 판 반영은 upgrade(아직 없음) 몫 — 다른 프로젝트 이름으로도 같은 홈에 install하지 않습니다. 설치된 판에 역할 맞춤을 적용하거나 멈춘 설치를 이어서 끝내려면 sh neodb.sh sync-roles"
  fi
  if [ -n "$(docker ps -a -q --filter "label=com.docker.compose.project=$NEODB_PROJECT")" ]; then
    die "$EXIT_FAIL" "프로젝트 $NEODB_PROJECT가 이미 설치돼 있습니다 — 새 판 반영은 upgrade(아직 없음) 몫. 설치된 판에 역할 맞춤을 적용하거나 멈춘 설치를 이어서 끝내려면 sh neodb.sh sync-roles"
  fi
}

# ── 3) 이미지 대응 — compose 이미지 ↔ DIGESTS ↔ 묶음 tar(불러오기 전) ───────────────────
check_images() {
  _dg="$REL_SRC/images/DIGESTS"
  [ -f "$_dg" ] || die "$EXIT_INTEGRITY" 'images/DIGESTS가 없습니다 — 설치하지 않았습니다'
  ROWS="$STAGE/digests"
  grep -v -e '^#' -e '^$' "$_dg" > "$ROWS"
  [ -s "$ROWS" ] || die "$EXIT_INTEGRITY" '묶음에 이미지가 없습니다(DIGESTS 빔)'
  # 행 꼴: <참조> sha256:<설정> sha256:<매니페스트>|- images/<파일>.tar <os>/<arch>
  if grep -v -E "^[a-z0-9][a-z0-9./_-]*:[A-Za-z0-9._-]+ sha256:[0-9a-f]{64} (sha256:[0-9a-f]{64}|-) images/$NAME_RE\\.tar [a-z0-9]+/[a-z0-9]+\$" "$ROWS" | grep -q .; then
    die "$EXIT_INTEGRITY" 'DIGESTS 꼴이 이상합니다 — 설치하지 않았습니다'
  fi
  _d=$(awk -v p="$PLATFORM" '$5 != p {print $1 " " $5}' "$ROWS" | head -n 3)
  [ -z "$_d" ] || die "$EXIT_INTEGRITY" "DIGESTS의 플랫폼이 $PLATFORM이 아닙니다(03 §17.3): $_d — 설치하지 않았습니다"
  _d=$(awk '{print $1}' "$ROWS" | LC_ALL=C sort | uniq -d | head -n 3)
  [ -z "$_d" ] || die "$EXIT_INTEGRITY" "DIGESTS에 같은 이미지 참조가 두 번 있습니다: $_d — 설치하지 않았습니다"
  _d=$(awk '{print $4}' "$ROWS" | LC_ALL=C sort | uniq -d | head -n 3)
  [ -z "$_d" ] || die "$EXIT_INTEGRITY" "DIGESTS에 같은 tar가 두 번 있습니다: $_d — 설치하지 않았습니다"
  # compose가 실제로 쓸 이미지 참조(설정 · 환경 변수를 모두 적용한 결과)
  _want="$STAGE/want"
  compose config --images > "$STAGE/want.raw" 2>"$STAGE/want.err" || { cat "$STAGE/want.err" >&2; die "$EXIT_FAIL" 'compose 설정을 읽지 못했습니다(neodb.env 확인)'; }
  LC_ALL=C sort -u "$STAGE/want.raw" | grep . > "$_want" || die "$EXIT_FAIL" 'compose 설정에 이미지가 없습니다'
  awk '{print $1}' "$ROWS" | LC_ALL=C sort > "$STAGE/have"
  _miss=$(awk 'NR == FNR { a[$0]; next } !($0 in a)' "$STAGE/have" "$_want" | head -n 3)
  [ -z "$_miss" ] || die "$EXIT_INTEGRITY" "compose가 쓰는 이미지가 DIGESTS에 없습니다(묶음에 없는 이미지를 로컬 캐시에서 쓰게 됨): $_miss — 설치하지 않았습니다"
  _extra=$(awk 'NR == FNR { a[$0]; next } !($0 in a)' "$_want" "$STAGE/have" | head -n 3)
  [ -z "$_extra" ] || die "$EXIT_INTEGRITY" "DIGESTS에 compose가 쓰지 않는 이미지가 있습니다: $_extra — 설치하지 않았습니다"
  # 묶음의 이미지 tar = DIGESTS의 파일
  _tars=$(cd "$REL_SRC" && find images -type f -name '*.tar' | LC_ALL=C sort)
  [ "$_tars" = "$(awk '{print $4}' "$ROWS" | LC_ALL=C sort)" ] || die "$EXIT_INTEGRITY" 'DIGESTS에 없는 이미지 tar가 묶음에 있거나 DIGESTS의 tar가 없습니다 — 설치하지 않았습니다'
  # tar마다 안의 태그(manifest.json RepoTags)가 그 행의 참조 하나뿐 — 불러오면서 다른 태그를 덮지 않게
  while read -r _ref _cfg _man _file _plat; do
    _m=$(tar_local -xOf "$REL_SRC/$_file" manifest.json 2>/dev/null) || die "$EXIT_INTEGRITY" "$_file: manifest.json을 읽지 못했습니다 — 설치하지 않았습니다"
    _n=$(printf '%s\n' "$_m" | grep -o '"RepoTags"' | wc -l | tr -d ' ')
    _tags=$(printf '%s\n' "$_m" | sed -n 's/.*"RepoTags":\[\([^]]*\)\].*/\1/p')
    if [ "$_n" != 1 ] || { [ "$_tags" != "\"$_ref\"" ] && [ "$_tags" != "\"docker.io/$_ref\"" ]; }; then
      die "$EXIT_INTEGRITY" "$_file: tar 안 태그가 행의 참조와 다릅니다(행 $_ref · tar $_tags) — 설치하지 않았습니다"
    fi
  done < "$ROWS"
}

# ── 4) docker load 전부 → 다이제스트 · 플랫폼 다시 확인 ──────────────────────────────
load_images() {
  LOADED=0
  while read -r _ref _cfg _man _file _plat; do
    say "이미지 불러오기: $_ref ($_file)"
    docker load -i "$REL_SRC/$_file" </dev/null >/dev/null || die "$EXIT_FAIL" "docker load 실패: $_file"
    LOADED=$((LOADED + 1))
  done < "$ROWS"
}
# 실행할 참조 전부의 지금 다이제스트 · 플랫폼 = 명세(모든 불러오기가 끝난 뒤 · 기동 직전에 부른다). $1=show면 줄을 남긴다.
# 검증한 이미지 ID를 참조별로 $STAGE/ids(<참조> <ID>)에 고정한다 — 보조 컨테이너 실행 · 기동 뒤 서비스별 대조가 이것만 쓴다
verify_images() {
  : > "$STAGE/ids.new"
  while read -r _ref _cfg _man _file _plat; do
    _got=$(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$_ref" </dev/null 2>/dev/null) \
      || die "$EXIT_INTEGRITY" "이미지를 찾지 못했습니다: $_ref — 기동하지 않았습니다"
    _id=${_got%% *}
    _p=${_got#* }
    if [ "$_id" != "$_cfg" ] && [ "$_id" != "$_man" ]; then
      die "$EXIT_INTEGRITY" "다이제스트가 명세와 다릅니다: $_ref ($_id) — 기동하지 않았습니다"
    fi
    if [ "$_p" != "$_plat" ] || [ "$_p" != "$PLATFORM" ]; then
      die "$EXIT_INTEGRITY" "플랫폼이 명세와 다릅니다: $_ref ($_p · 명세 $_plat · 필요 $PLATFORM) — 기동하지 않았습니다"
    fi
    printf '%s %s\n' "$_ref" "$_id" >> "$STAGE/ids.new"
    [ "${1:-}" != show ] || say "  다이제스트 일치: $_ref $_id ($_p)"
  done < "$ROWS"
  mv -f "$STAGE/ids.new" "$STAGE/ids"
  API_ID=$(image_id "neodb/api:$TAG")
  [ -n "$API_ID" ] || die "$EXIT_INTEGRITY" "neodb/api:$TAG가 검증한 이미지에 없습니다 — 기동하지 않았습니다"
}
# 검증한 참조의 이미지 ID(없으면 빈 값)
image_id() { awk -v r="$1" '$1 == r {print $2}' "$STAGE/ids"; }
# 적용된 compose 설정(docker compose config)에서 서비스마다 <서비스> <이미지 참조> <기대 개수> — 기대 개수는 deploy.replicas(또는 scale), 없으면 1
expected_services() {
  compose config 2>/dev/null | awk '
    /^[ ]*#/ { next }
    /^[^ ]/ { s = $0; next }
    s != "services:" { next }
    /^  [^ ]/ { v = $1; sub(/:$/, "", v); if (!(v in cnt)) order[++k] = v; cnt[v] = 1; d = 0; next }
    /^    [^ ]/ { d = ($1 == "deploy:") }
    /^    image: / { img[v] = $2 }
    /^    scale: / { r = $2; gsub(/"/, "", r); cnt[v] = r }
    d && /^      replicas: / { r = $2; gsub(/"/, "", r); cnt[v] = r }
    END { for (i = 1; i <= k; i++) print order[i], (img[order[i]] == "" ? "-" : img[order[i]]), cnt[order[i]] }'
}
# 만든 컨테이너마다 그 서비스의 기대 이미지 ID와 1:1 대조 — 서비스 → 참조는 검증한 compose 설정, 참조 → ID는 검증 결과.
# 다른 서비스의 이미지(검증 집합 안이라도)로 떠 있거나 태그가 기동 사이에 바뀌었으면 멈추고 종료 3.
# 서비스별 컨테이너 수 = 기대 개수(compose ps에 나온 것만 세지 않는다 — 복제본 · 서비스가 빠지면 멈추고 종료 1)
verify_running() {
  expected_services > "$STAGE/svc"
  [ -s "$STAGE/svc" ] || { compose stop >/dev/null 2>&1; die "$EXIT_FAIL" 'compose 설정에서 서비스별 이미지 · 기대 개수를 읽지 못했습니다 — 멈췄습니다'; }
  if grep -v -E '^[A-Za-z0-9._-]+ [^ ]+ [0-9]+$' "$STAGE/svc" | grep -q .; then
    compose stop >/dev/null 2>&1; die "$EXIT_FAIL" "compose 설정의 서비스별 기대 개수를 읽지 못했습니다: $(grep -v -E '^[A-Za-z0-9._-]+ [^ ]+ [0-9]+$' "$STAGE/svc" | head -n 3 | tr '\n' ' ')— 멈췄습니다"
  fi
  EXPECT_SUMMARY=$(awk '{ printf "%s%s %s", (NR > 1 ? " · " : ""), $1, $3 }' "$STAGE/svc")
  _n=0
  states > "$STAGE/states"
  [ -s "$STAGE/states" ] || { compose stop >/dev/null 2>&1; die "$EXIT_FAIL" "compose up 뒤 컨테이너가 없습니다(기대 $EXPECT_SUMMARY) — 멈췄습니다"; }
  while read -r _svc _c _rest; do
    _ref=$(awk -v s="$_svc" '$1 == s {print $2}' "$STAGE/svc")
    _want=''
    [ -z "$_ref" ] || _want=$(image_id "$_ref")
    _img=$(docker inspect -f '{{.Image}}' "$_c" </dev/null 2>/dev/null)
    if [ -z "$_want" ] || [ "$_img" != "$_want" ]; then
      compose stop </dev/null >/dev/null 2>&1
      die "$EXIT_INTEGRITY" "컨테이너 $_c($_img)가 서비스 $_svc의 기대 이미지가 아닙니다(${_ref:-참조 없음} ${_want:-검증 안 됨}) — 멈췄습니다"
    fi
    _n=$((_n + 1))
  done < "$STAGE/states"
  # 서비스별 실제 컨테이너 수(compose ps -a — 멈춘 것 포함) = 기대 개수. 모자라거나 남으면 멈추고 종료 1(실행 · 준비 판정은 wait_ready가 기대 개수로)
  _diff=$(awk 'NR == FNR { c[$1]++; next } (c[$1] + 0) != $3 { printf "%s%s %d/%s", (n++ ? " · " : ""), $1, c[$1] + 0, $3 }' "$STAGE/states" "$STAGE/svc")
  if [ -n "$_diff" ]; then
    compose stop </dev/null >/dev/null 2>&1
    die "$EXIT_FAIL" "서비스별 컨테이너 수가 compose 설정(서비스 목록 · deploy.replicas)과 다릅니다(실제/기대): $_diff — 멈췄습니다"
  fi
  RUNNING_CHECKED=$_n
}

# ── 5) 설치 파일 · 설정 — 설정 파일까지 모두 임시 폴더에 준비한 뒤 마지막에 게시. 게시 중 실패하면 이 실행이 만든 것만 되돌린다 ──
place_fail() {
  die "$EXIT_FAIL" "설치 파일을 복사하지 못했습니다($1) — 릴리스를 게시하지 않았습니다(current · releases/$VERSION · 새 neodb.env 없음 — 이 실행이 만든 것만 되돌리고 원래 있던 폴더는 그대로, 임시 폴더는 지움). 이미지는 불러온 상태입니다. 디스크 공간 · 권한을 확인하고 다시 install 합니다"
}
# 게시 한 단계 — 되돌릴 것을 기록한 뒤 옮긴다. $1 = tree | dir(빈 폴더) · $2 = 임시 폴더 안 원본 · $3 = 게시 자리(사전 점검 · 게시 직전 확인에서 없음을 본 곳)
# 기록하는 장치:inode는 원본의 것 — 같은 파일 시스템 안 이름 바꾸기는 inode를 그대로 두므로, 옮긴 뒤 그 자리의 것이 이 실행이 만든 것인지 cleanup이 대조할 수 있다
publish() {
  _pid=$(ident "$2")
  [ -n "$_pid" ] || place_fail "$3 — 장치:inode를 읽지 못함"
  UNDO="$1 $_pid $3$NL$UNDO"
  mv "$2" "$3" || place_fail "$3 게시"
}
place_release() {
  REL_DIR="$NEODB_HOME/releases/$VERSION"
  # 게시 임시 폴더는 releases와 같은 부모(설치 홈) 아래 — 게시가 같은 파일 시스템 안 이름 바꾸기가 되게(아래 same_fs로 다시 확인)
  make_temp "$NEODB_HOME" .incoming || { crit_end; place_fail '임시 폴더'; }
  INCOMING=$MT_DIR
  INCOMING_ID=$MT_ID
  crit_end
  check_trust '게시 임시 폴더' "$INCOMING" dirx '게시 임시 폴더를 만든 뒤 — 아무것도 게시하지 않았습니다'
  # 임시 폴더 안에 게시할 모양 그대로 준비한다: releases/<판>(설치 파일) · neodb.env.new · current.new(→ releases/<판>) · releases.new(releases가 없을 때 — 빈 폴더)
  _new="$INCOMING/releases/$VERSION"
  mkdir -p "$_new/images" || place_fail '임시 폴더'
  # 이미지 tar는 불러왔으므로 복사하지 않는다(DIGESTS만 남긴다)
  for _x in install tools db docs release-manifest.json SHA256SUMS SHA256SUMS.sig; do
    if [ -e "$REL_SRC/$_x" ]; then cp -R "$REL_SRC/$_x" "$_new/" || place_fail "$_x"
    elif [ "$_x" != SHA256SUMS.sig ]; then place_fail "$_x 없음"
    fi
  done
  cp "$REL_SRC/images/DIGESTS" "$_new/images/" || place_fail images/DIGESTS
  # 기본 설정(neodb.env가 없을 때만) — 임시 폴더 안에 먼저 만들어 둔다
  if [ -f "$NEODB_HOME/neodb.env" ]; then ENV_ACTION='있음 — 그대로'
  else
    [ ! -e "$NEODB_HOME/neodb.env" ] && [ ! -L "$NEODB_HOME/neodb.env" ] || place_fail 'neodb.env 자리가 일반 파일이 아님'
    cp "$_new/install/.env.example" "$INCOMING/neodb.env.new" || place_fail 'neodb.env — install/.env.example 복사'
    ENV_ACTION='새로 만듦(.env.example)'
  fi
  # current — 상대 링크(releases/<판>)는 임시 폴더 안에서도 게시 자리에서도 같은 곳을 가리킨다. 링크를 못 만드는 파일 시스템이면 current-version 파일
  if ln -s "releases/$VERSION" "$INCOMING/current.new" 2>/dev/null; then _cur=current
  else printf '%s\n' "$VERSION" > "$INCOMING/current-version.new" || place_fail current; _cur=current-version
  fi
  # 게시 직전 확인(잠금을 쥔 동안) — 게시 자리는 모두 없어야 한다. releases는 링크가 아닌 폴더이거나 없어야 한다(원래 있던 폴더는 기록하지 않는다)
  [ ! -e "$REL_DIR" ] && [ ! -L "$REL_DIR" ] || place_fail "releases/$VERSION가 이미 있음"
  [ ! -L "$NEODB_HOME/releases" ] || place_fail 'releases가 링크임'
  # 게시 직전 — 인벤토리의 게시 자리(releases · neodb.env)를 같은 함수로 다시 보고, 장치가 같은지 본다
  check_trust releases "$NEODB_HOME/releases" dir '게시 직전 — 아무것도 게시하지 않았습니다'
  check_trust neodb.env "$NEODB_HOME/neodb.env" optfile '게시 직전 — 아무것도 게시하지 않았습니다'
  same_fs '게시 직전 — 아무것도 게시하지 않았습니다'
  # 게시 직전 — 게시할 트리의 실제 소유 · 권한(F-260): 모두 게시 임시 폴더와 같은 소유(신뢰 경계로 root 확인)이고 그룹 · 기타 쓰기 불가(링크는 권한 비트가 없어 소유만).
  # umask 022 고정(cmd_install)과 함께 — 묶음 안 권한 · 호출 환경과 상관없이 비root가 바꿀 수 있는 파일을 게시하지 않는다
  _own=$(stat -c %u "$INCOMING" 2>/dev/null)
  case "$_own" in ''|*[!0-9]*) place_fail '게시 임시 폴더 소유를 읽지 못함' ;; esac
  _loose=$(find "$INCOMING" \( ! -user "$_own" -o \( ! -type l \( -perm -020 -o -perm -002 \) \) \) -print 2>&1 | head -n 3)
  [ -z "$_loose" ] || place_fail "게시할 파일의 소유 · 권한이 어긋남(그룹 · 기타 쓰기 또는 다른 소유): $(printf '%s' "$_loose" | tr '\n' ' ')"
  for _c in current current-version; do [ ! -e "$NEODB_HOME/$_c" ] && [ ! -L "$NEODB_HOME/$_c" ] || place_fail "$_c가 이미 있음"; done
  if [ ! -d "$NEODB_HOME/releases" ]; then
    [ ! -e "$NEODB_HOME/releases" ] || place_fail 'releases 자리가 폴더가 아님'
    mkdir "$INCOMING/releases.new" || place_fail releases
  fi
  # 게시(같은 파일 시스템 안 이름 바꾸기) — 단계마다 ‘기록 → 옮김’. 끝나기 전에 실패 · 신호면 cleanup이 기록한 것 중 이 실행이 만든 것만 되돌린다
  [ ! -d "$INCOMING/releases.new" ] || publish dir "$INCOMING/releases.new" "$NEODB_HOME/releases"
  [ ! -f "$INCOMING/neodb.env.new" ] || publish tree "$INCOMING/neodb.env.new" "$NEODB_HOME/neodb.env"
  publish tree "$_new" "$REL_DIR"
  publish tree "$INCOMING/$_cur.new" "$NEODB_HOME/$_cur"
  # 게시 끝 — 값 하나로 표시한다(할당 한 번). 이제부터는 되돌리지 않는다(기동 실패 원인은 설치된 그대로 본다)
  PUBLISHED=1
  rm_own tree "$INCOMING_ID" "$INCOMING"
  INCOMING=''
  COMPOSE_FILE_PATH="$REL_DIR/install/compose.prod.yml"
  ENV_FILE_PATH="$NEODB_HOME/neodb.env"
}

# ── 6) 비밀 값 — prod-secrets 방식(있는 파일은 그대로) · TLS는 사본만 ──────────────────
# 보조 컨테이너는 검증한 이미지 ID($API_ID — sha256:…)로만 실행한다(태그는 검증 뒤에 바뀔 수 있다)
# 비밀 파일 — 설치된 판의 prod-secrets 도구($REL_DIR/tools)로 빠진 것만 만든다(있는 파일은 덮지 않는다 — install · sync-roles 같은 길).
# 운영 서버에 Node가 없어도 되게 neodb/api 이미지의 node로 돌린다 — 망 없이 · 받지 않음 · 읽기 전용 루트 · 소유 바꾸기에 필요한 권한만
ensure_secret_files() {
  SECRETS_OUT=$(docker run --rm --pull never --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --security-opt no-new-privileges:true --entrypoint node \
    -v "$NEODB_SECRETS_DIR:/secrets" -v "$REL_DIR/tools:/tools:ro" "$API_ID" /tools/scripts/prod-secrets.mjs --dir /secrets --chown 2>&1 </dev/null) \
    || { printf '%s\n' "$SECRETS_OUT" >&2; die "$EXIT_FAIL" "비밀 파일을 준비하지 못했습니다${RESUME_HINT:+ — $RESUME_HINT}"; }
}
prepare_secrets() {
  # 한 칸씩 만들며 칸마다 신뢰 경계(소유 · 권한 — 조상까지), 이어서 실제 경로로 겹침 확인 — 쓰기(권한 · 비밀 · TLS 사본) 전에 멈춘다
  trust_make NEODB_SECRETS_DIR "$NEODB_SECRETS_DIR" '비밀 폴더를 만든 뒤(한 칸씩) — 비밀 파일 · TLS 사본을 쓰기 전에 멈췄습니다'
  check_tls_apart '비밀 폴더를 만든 뒤'
  chmod 0700 "$NEODB_SECRETS_DIR" 2>/dev/null || die "$EXIT_FAIL" "비밀 폴더를 준비하지 못했습니다(0700): $NEODB_SECRETS_DIR"
  ensure_secret_files
  # TLS: 운영자 원본을 이 실행만의 비공개 임시 폴더(mktemp -d · 0700, 비밀 폴더 안 — 같은 파일 시스템이라 옮기기가 원자적)로 복사한 뒤
  # 사본 자리로 옮긴다. 원본은 읽기만 한다(사전 점검에서 원본이 설치 홈 · 비밀 폴더와 겹치지 않음을 확인했다). 정리는 이 임시 폴더만
  make_temp "$NEODB_SECRETS_DIR" .tls-install || { crit_end; die "$EXIT_FAIL" 'TLS 사본용 임시 폴더를 만들지 못했습니다'; }
  TLS_TMP=$MT_DIR
  TLS_TMP_ID=$MT_ID
  crit_end
  for _pair in "$TLS_CERT neodb-tls-cert" "$TLS_KEY neodb-tls-key"; do
    _src=${_pair% *}
    _name=${_pair##* }
    (umask 077 && cp "$_src" "$TLS_TMP/$_name") && mv -f "$TLS_TMP/$_name" "$NEODB_SECRETS_DIR/$_name" \
      || die "$EXIT_FAIL" "TLS 사본을 만들지 못했습니다: $NEODB_SECRETS_DIR/$_name"
  done
  rmdir "$TLS_TMP" && TLS_TMP=''
  # 사본만 nginx(UID 101)가 읽게 — 소유 101 · 0400(03 §17.3). 컨테이너에는 비밀 폴더만 마운트한다
  docker run --rm --pull never --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add FOWNER --security-opt no-new-privileges:true \
    --entrypoint sh -v "$NEODB_SECRETS_DIR:/secrets" "$API_ID" -c 'chown 101:101 /secrets/neodb-tls-cert /secrets/neodb-tls-key && chmod 0400 /secrets/neodb-tls-cert /secrets/neodb-tls-key' \
    || die "$EXIT_FAIL" 'TLS 사본의 소유 · 권한을 맞추지 못했습니다'
  SECRETS_SUMMARY=$(printf '%s\n' "$SECRETS_OUT" | grep -c '새로 만듦')/$(printf '%s\n' "$SECRETS_OUT" | grep -c '^  neodb-secret-')
}

# ── 8) 준비 대기 ────────────────────────────────────────────────────────────────
READYZ_JS="fetch('http://127.0.0.1:'+(process.env.API_PORT||4310)+'/readyz',{signal:AbortSignal.timeout(3000)}).then(r=>{console.log(r.status);process.exit(r.ok?0:1)},()=>{console.log('연결 실패');process.exit(1)})"
# >>> ready_verdict — 준비 판정(docker는 exit_code로만 부른다 — scripts/test/neodb-ready.test.ts가 이 구간만 떼어 시험한다)
# 일회성 서비스(배포 때 한 번 돌고 끝나는 것): 성공 종료(exited · 코드 0)가 기대 개수만큼이어야 준비. 0이 아닌 종료 · dead는 즉시 실패
ONESHOT_SVCS='db-migrate worker-install backup'
exit_code() { docker inspect -f '{{.State.ExitCode}}' "$1" 2>/dev/null; }
# 입력: 표준 입력 = states 줄(서비스 이름 상태 health) · $1 = 서비스 파일(서비스 이미지 기대개수)
# 결과: 준비 완료 → 출력 없음 · 반환 0 / 아직 → '서비스 준비/기대 …' · 반환 1 / 일회성 실패 → 'FAIL <서비스> <종료 코드>' · 반환 2
ready_verdict() {
  _rv_s=$(cat)
  _rv_wait=''
  for _rv_o in $ONESHOT_SVCS; do
    _rv_want=$(awk -v s="$_rv_o" '$1 == s { print $3 }' "$1")
    [ -n "$_rv_want" ] || continue # compose 설정에 없는 일회성 서비스(이전 판 묶음)는 보지 않는다
    _rv_done=0
    for _rv_c in $(printf '%s\n' "$_rv_s" | awk -v s="$_rv_o" '$1 == s && ($3 == "exited" || $3 == "dead") { print $2 }'); do
      _rv_code=$(exit_code "$_rv_c")
      if [ "$_rv_code" = 0 ] && printf '%s\n' "$_rv_s" | awk -v c="$_rv_c" '$2 == c && $3 == "exited" { f = 1 } END { exit !f }'; then
        _rv_done=$((_rv_done + 1))
      else
        echo "FAIL $_rv_o ${_rv_code:-?}"
        return 2
      fi
    done
    [ "$_rv_done" = "$_rv_want" ] || _rv_wait="$_rv_wait$_rv_o $_rv_done/$_rv_want "
  done
  # 나머지 서비스: running · healthy 수 = compose 설정의 기대 개수 — 하나라도 모자라면 아직
  _rv_wait="$_rv_wait$(printf '%s\n' "$_rv_s" | awk -v one=" $ONESHOT_SVCS " 'NR == FNR { want[$1] = $3; next } $3 == "running" && $4 == "healthy" { ok[$1]++ }
    END { for (v in want) if (index(one, " " v " ") == 0 && (ok[v] + 0) != want[v]) printf "%s %d/%s ", v, ok[v] + 0, want[v] }' "$1" -)"
  [ -z "$_rv_wait" ] && return 0
  printf '%s\n' "$_rv_wait"
  return 1
}
# <<< ready_verdict
wait_ready() {
  _start=$(date +%s)
  while :; do
    _s=$(states)
    if _pending=$(printf '%s\n' "$_s" | ready_verdict "$STAGE/svc"); then break; else _rc=$?; fi
    if [ "$_rc" = 2 ]; then
      _bad=$(printf '%s\n' "$_pending" | awk '{ print $2 }')
      compose logs --no-color --tail 30 "$_bad" >&2
      die "$EXIT_FAIL" "$_bad가 실패했습니다(종료 $(printf '%s\n' "$_pending" | awk '{ print $3 }')) — 일회성 서비스는 성공 종료(0)여야 합니다(멈춘 그대로 둡니다)"
    fi
    if [ $(( $(date +%s) - _start )) -ge "$NEODB_READY_TIMEOUT" ]; then
      printf '%s\n' "$_s" >&2
      die "$EXIT_FAIL" "${NEODB_READY_TIMEOUT}초 안에 준비되지 않았습니다(준비/기대 — 일회성은 성공 종료, 나머지는 running · healthy: ${_pending}) — compose logs로 원인을 봅니다(멈춘 그대로 둡니다)"
    fi
    sleep 3
  done
  READY_LINES=''
  for _c in $(printf '%s\n' "$_s" | awk '$1=="api" {print $2}'); do
    _r=$(docker exec "$_c" node -e "$READYZ_JS" 2>/dev/null) || die "$EXIT_FAIL" "$_c /readyz 실패($_r)"
    READY_LINES="$READY_LINES
  $_c /readyz $_r"
  done
  _web=$(printf '%s\n' "$_s" | awk '$1=="web" {print $2}')
  docker exec "$_web" wget -q -O /dev/null -T 5 http://127.0.0.1:8081/healthz || die "$EXIT_FAIL" "$_web /healthz 실패"
  READY_LINES="$READY_LINES
  $_web /healthz(→ api) 200"
  # 사용자 입구(HTTPS) — compose가 실제로 게시한 주소 · 포트(neodb.env · 환경 변수 어느 쪽이든 적용 결과). 모든 주소면 루프백으로
  _pub=$(compose port web 8443 2>/dev/null | head -n 1)
  [ -n "$_pub" ] || die "$EXIT_FAIL" 'web의 HTTPS 게시 주소를 알 수 없습니다(docker compose port web 8443)'
  _host=${_pub%:*}
  _port=${_pub##*:}
  case "$_host" in ''|0.0.0.0) _host=127.0.0.1 ;; '[::]'|'::') _host='[::1]' ;; esac
  _url="https://$_host:$_port/api/healthz"
  if command -v curl >/dev/null 2>&1; then
    _h=$(curl -sk -o /dev/null -w '%{http_code}' "$_url") || _h=실패
  elif command -v wget >/dev/null 2>&1; then
    if wget -q --no-check-certificate -O /dev/null "$_url" 2>/dev/null; then _h=200; else _h=실패; fi
  else _h='확인 안 함(curl · wget 없음)'
  fi
  case "$_h" in 200|확인*) ;; *) die "$EXIT_FAIL" "HTTPS 입구 $_url 실패($_h)" ;; esac
  READY_LINES="$READY_LINES
  HTTPS 입구 $_url $_h"
}

cmd_install() {
  # 만드는 파일 · 폴더 권한은 호출자 umask를 따르지 않는다(F-260 — root가 umask 000으로 돌려도 게시 폴더가 0777이 되지 않게). 새 폴더 0755 · 파일 0644,
  # 비밀 · 임시 폴더는 그 자리에서 umask 077로 따로 만든다. 게시 직전에 게시 트리의 실제 소유 · 권한을 다시 본다(place_release)
  umask 022
  PUBKEY="${NEODB_SIGN_PUBKEY:-}"
  REQUIRE_SIG="${NEODB_REQUIRE_SIGNATURE:-0}"
  TLS_CERT="${NEODB_TLS_CERT:-}"
  TLS_KEY="${NEODB_TLS_KEY:-}"
  while [ $# -gt 0 ]; do
    case "$1" in
      --pubkey) [ $# -ge 2 ] || usage_exit; PUBKEY=$2; shift 2 ;;
      --require-signature) REQUIRE_SIG=1; shift ;;
      --tls-cert) [ $# -ge 2 ] || usage_exit; TLS_CERT=$2; shift 2 ;;
      --tls-key) [ $# -ge 2 ] || usage_exit; TLS_KEY=$2; shift 2 ;;
      --) shift; break ;;
      -*) usage_exit ;;
      *) break ;;
    esac
  done
  [ $# -eq 1 ] || usage_exit
  # root만(TP115A-07 위협 모델) — 비root 실행은 시작 전에 거부
  _uid=$(id -u 2>/dev/null)
  [ "$_uid" = 0 ] || die "$EXIT_FAIL" "install은 root로 실행합니다(지금 UID ${_uid:-?}) — sudo sh neodb.sh install …(경로는 인자로 — docs/INSTALL.md). 아무것도 바꾸지 않았습니다"
  # 묶음 — 상대 경로면 지금 폴더의 실제 경로(끝 줄바꿈까지 그대로 — 표지 글자)를 붙인다. 없으면 사용법 오류
  case "$1" in
    /*) BUNDLE=$1 ;;
    *) _cwd=$(pwd -P && printf x) || die "$EXIT_FAIL" '지금 폴더를 읽지 못했습니다'; _cwd=${_cwd%x}; _cwd=${_cwd%?}; BUNDLE="${_cwd%/}/$1" ;;
  esac
  [ -e "$BUNDLE" ] || [ -L "$BUNDLE" ] || die "$EXIT_USAGE" "묶음 파일이 없습니다: $1"
  TMP_ROOT=${TMPDIR:-/tmp}
  check_paths
  verify_bundle "$BUNDLE"
  preflight
  COMPOSE_FILE_PATH="$REL_SRC/install/compose.prod.yml"
  if [ -f "$NEODB_HOME/neodb.env" ]; then ENV_FILE_PATH="$NEODB_HOME/neodb.env"; else ENV_FILE_PATH="$REL_SRC/install/.env.example"; fi
  check_images
  load_images
  verify_images show
  place_release
  # 여기부터는 게시가 끝났다 — 이 뒤에서 멈추면 같은 묶음으로 install을 다시 받지 않으므로(이미 설치된 홈) sync-roles로 이어서 끝낸다(TP6G7E-01)
  RESUME_HINT='설치 파일은 게시됐습니다 — 원인을 고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다(install을 다시 돌리지 않음).'
  prepare_secrets
  verify_images
  # F-1834 · TP6G7E-01 · RR1-01 · RR1-03 — DB 먼저 → 일회성 마이그레이션 → 역할 맞춤 → 운영 역할 확인(실패하면 앱 기동 없이 멈춤 · 완료 기록 없음) →
  #   전체 기동 → 이미지 · 개수 · 준비 확인(sync-roles와 같은 길)
  roles_then_start
  printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" install "$VERSION" >> "$NEODB_HOME/history"
  say ''
  say "설치 완료 — NeoDB $VERSION (이미지 $TAG · 프로젝트 $NEODB_PROJECT)"
  say "  묶음: 해시 $HASH_COUNT개 확인 · 서명 $SIGNATURE · 이미지 $LOADED개 불러옴(다이제스트 · 플랫폼 일치) · 컨테이너 $RUNNING_CHECKED개 이미지 확인"
  say "  서비스별 컨테이너 수 = compose 설정: $EXPECT_SUMMARY(모두 실행 중 · healthy, 일회성 db-migrate · worker-install 성공 종료 0)"
  say "  설치 폴더: $REL_DIR · 설정 $NEODB_HOME/neodb.env($ENV_ACTION)"
  say "  비밀 파일: $NEODB_SECRETS_DIR — 새로 만듦/전체 $SECRETS_SUMMARY(값은 표시하지 않음) · TLS는 원본을 복사한 사본"
  say "  준비 확인:$READY_LINES"
  states | sed 's/^/  상태: /'
  say '  다음: 첫 백업 sh neodb.sh backup --type full(저장소를 만든다 — 그 전까지 WAL이 pg_wal에 쌓인다) · 예약 등록 · 저장소 키(neodb-secret-backup-cipher) 사본 기관 보관(docs/INSTALL.md §8) · 첫 관리자 발급(neodb.sh admin-bootstrap — 아직 없음)'
  # 새 설치는 인증 정책 행이 없어 비상 로그인 허용 접속 경로가 늘 빈 목록이다(제품 기본값 — D-184). 값을 바꾸지 않고 알리기만 한다(TP6702-05)
  say "  경고: 비상 로그인 허용 접속 경로(breakGlassNets)가 빈 목록입니다 = 어느 주소에서든 비상 로그인을 받습니다. 첫 관리자 로그인 직후 기관 내부망 대역을 넣고, SSO 전용으로 바꾸기 전에 반드시 확인합니다(docs/INSTALL.md §6 ‘설치 직후 점검’)"
}

# ── 운영 명령(backup · restore · resume-jobs — T-P1-15b · T-P6-703) ──────────────────────────────────
# 설치된 판을 읽는다 — root만 · 경로 규칙 · 신뢰 경계(설치 홈 · neodb.env · 비밀 폴더 · 설치된 판) · 운영 잠금($NEODB_HOME/.ops.lock — install 중이면 거부) ·
# 작업 폴더(TMPDIR 아래 0700). $1 = 명령 이름
load_installed() {
  _uid=$(id -u 2>/dev/null)
  [ "$_uid" = 0 ] || die "$EXIT_FAIL" "$1은 root로 실행합니다(지금 UID ${_uid:-?}) — sudo sh neodb.sh $1 …(경로는 인자 · 환경 변수 — docs/INSTALL.md). 아무것도 바꾸지 않았습니다"
  TMP_ROOT=${TMPDIR:-/tmp}
  for _pair in "NEODB_HOME=$NEODB_HOME" "NEODB_SECRETS_DIR=$NEODB_SECRETS_DIR" "TMPDIR=$TMP_ROOT"; do
    path_ok "${_pair#*=}" || die "$EXIT_FAIL" "경로 규칙에 맞지 않습니다 — ${_pair%%=*}(${_pair#*=}): 절대 경로이고 . · .. · 빈 구성 요소 · 줄바꿈이 없어야 합니다. 아무것도 바꾸지 않았습니다"
  done
  _w='아무것도 바꾸지 않았습니다'
  check_trust TMPDIR "$TMP_ROOT" parent "$_w"
  check_trust NEODB_HOME "$NEODB_HOME" dirx "$_w"
  check_trust neodb.env "$NEODB_HOME/neodb.env" file "$_w"
  check_trust NEODB_SECRETS_DIR "$NEODB_SECRETS_DIR" dirx "$_w"
  if [ -L "$NEODB_HOME/current" ]; then
    REL_DIR=$(cd -P "$NEODB_HOME/current" 2>/dev/null && pwd -P) || die "$EXIT_FAIL" "설치된 판(current)을 읽지 못했습니다 — $_w"
  elif [ -f "$NEODB_HOME/current-version" ]; then
    REL_DIR="$NEODB_HOME/releases/$(head -n 1 "$NEODB_HOME/current-version")"
  else
    die "$EXIT_FAIL" "설치된 판이 없습니다($NEODB_HOME/current) — 먼저 neodb.sh install. $_w"
  fi
  check_trust '설치된 판' "$REL_DIR" dirx "$_w"
  VERSION=$(manifest_value "$REL_DIR/release-manifest.json" version)
  TAG=$(manifest_value "$REL_DIR/release-manifest.json" imageTag)
  [ -n "$VERSION" ] && [ -n "$TAG" ] || die "$EXIT_FAIL" "설치된 판의 release-manifest.json에서 판 · 이미지 태그를 읽지 못했습니다 — $_w"
  COMPOSE_FILE_PATH="$REL_DIR/install/compose.prod.yml"
  ENV_FILE_PATH="$NEODB_HOME/neodb.env"
  [ -f "$COMPOSE_FILE_PATH" ] || die "$EXIT_FAIL" "설치된 판에 compose 파일이 없습니다: $COMPOSE_FILE_PATH — $_w"
  docker compose version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker compose(v2)를 쓸 수 없습니다'
  [ ! -d "$NEODB_HOME/.install.lock" ] || die "$EXIT_FAIL" "설치가 진행 중입니다(잠금 $NEODB_HOME/.install.lock) — $_w"
  mkdir "$NEODB_HOME/.ops.lock" 2>/dev/null \
    || die "$EXIT_FAIL" "다른 운영 명령(backup · restore)이 진행 중입니다(잠금 $NEODB_HOME/.ops.lock) — 진행 중인 것이 없으면 그 폴더를 지우고 다시 실행합니다. $_w"
  LOCK="$NEODB_HOME/.ops.lock"
  make_temp "$TMP_ROOT" neodb-ops || { crit_end; die "$EXIT_FAIL" "작업 폴더를 만들지 못했습니다(TMPDIR=$TMP_ROOT)"; }
  STAGE=$MT_DIR
  STAGE_ID=$MT_ID
  crit_end
  PERMS=$(sed -n 's/^NEODB_PERMS_CHECK=//p' "$ENV_FILE_PATH" | tail -n 1)
  case "${PERMS:-enforce}" in enforce|warn) ;; *) die "$EXIT_FAIL" "neodb.env의 NEODB_PERMS_CHECK는 enforce · warn만 — $_w" ;; esac
}
# 설치된 판의 neodb/backup 이미지 — 지금 ID가 DIGESTS 행(설정 · 매니페스트 다이제스트)과 같고 linux/amd64일 때만 쓴다(검증한 ID로 실행)
backup_image() {
  _ref="neodb/backup:$TAG"
  _row=$(awk -v r="$_ref" '$1 == r' "$REL_DIR/images/DIGESTS" 2>/dev/null)
  [ -n "$_row" ] || die "$EXIT_INTEGRITY" "설치된 판의 DIGESTS에 $_ref가 없습니다 — 백업 이미지가 없는 묶음입니다"
  _got=$(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$_ref" </dev/null 2>/dev/null) || die "$EXIT_INTEGRITY" "이미지를 찾지 못했습니다: $_ref"
  _id=${_got%% *}
  # shellcheck disable=SC2086
  set -- $_row
  if [ "$_id" != "$2" ] && [ "$_id" != "$3" ]; then die "$EXIT_INTEGRITY" "다이제스트가 명세와 다릅니다: $_ref ($_id) — 실행하지 않았습니다"; fi
  [ "${_got#* }" = "$PLATFORM" ] || die "$EXIT_INTEGRITY" "플랫폼이 $PLATFORM이 아닙니다: $_ref (${_got#* })"
  BACKUP_ID=$_id
}
# 보조 실행(복원 · 대상 확인) — 검증한 백업 이미지 ID · 망 없음 · 읽기 전용 루트 · 권한 없음. $1 = UID:GID, 나머지 = docker run 인자(볼륨 · 명령)
bk_run() {
  _u=$1
  shift
  docker run --rm --pull never --network none --read-only --tmpfs /tmp:size=64m,mode=1777,noexec,nosuid,nodev \
    --user "$_u" --cap-drop ALL --security-opt no-new-privileges:true -e NEODB_PERMS_CHECK="${PERMS:-enforce}" "$@"
}
# >>> restore_probe
# 볼륨에 내용이 있는가(empty | data | unknown) — 일반 파일이 하나라도 있으면 data(파일 볼륨의 받는 중 임시 tmp/는 보지 않는다). 읽기 전용 · 읽기 권한만.
# 조회 성공과 빈 결과를 가른다(TP6703-01): 파일을 찾으면 data, find가 끝까지 성공(종료 0)하고 찾은 것이 없을 때만 empty,
# 탐색 오류(권한 · 입출력 — find 종료 ≠ 0) · 조회 컨테이너 실패 · 꼴이 아닌 출력은 unknown(판정 불가 — restore_guard가 거부). 파이프로 종료 코드를 가리지 않는다(-quit)
vol_state() {
  _o=$(docker run --rm --pull never --network none --read-only --user 0:0 --cap-drop ALL --cap-add DAC_READ_SEARCH --security-opt no-new-privileges:true \
    -v "$1:/v:ro" --entrypoint sh "$BACKUP_ID" -c 'o=$(find /v -path /v/tmp -prune -o -type f -print -quit 2>/dev/null); r=$?; if [ -n "$o" ]; then echo data; elif [ "$r" = 0 ]; then echo empty; else echo unknown; fi' </dev/null 2>/dev/null) \
    || { echo unknown; return 0; }
  case "$_o" in data|empty) echo "$_o" ;; *) echo unknown ;; esac
}
# 이 프로젝트의 실행 중 컨테이너 수 — docker ps가 실패하면 unknown(0으로 보지 않는다)
running_count() {
  _o=$(docker ps -q --filter "label=com.docker.compose.project=$NEODB_PROJECT" </dev/null 2>/dev/null) || { echo unknown; return 0; }
  printf '%s' "$_o" | grep -c . || true
}
# 복원 대상 확인 — $1 = --force(1) 여부. 대상을 읽기만 하고(쓰기 없음) restore_guard로 판정 — 판정할 수 없으면 반환 1(쓰기 전에 멈춤)
restore_target_ok() {
  _rt_pg=$(vol_state "$NEODB_PROJECT-pgdata")
  _rt_fs=$(vol_state "$NEODB_PROJECT-files")
  _rt_run=$(running_count)
  restore_guard "$1" "$_rt_pg" "$_rt_fs" "$_rt_run"
}
# <<< restore_probe
# >>> restore_verdict
# 파일 단계 판정 — $1 = files(스냅샷 복원 restore-files) | dbref(DB 참조 대조 check-files) · $2 = 보조 컨테이너 종료 코드 · $3 = 그 출력 파일.
# neodb-backup.sh 종료 코드: 0 모두 맞음 · 3 확인된 불일치(MISSING · CHANGED · BAD) · 2 시점 이전 스냅샷 없음(files만) · 그 밖(1 복사 · 대조 실행 실패, 64 · 78, docker 125 ~ 127) = 실패.
# 0 · 3은 대조 요약(SUMMARY)이 있어야 대조가 실제로 돈 것이다. 결과를 ok | need | nosnap으로 출력(반환 0), 실패면 이유를 표준 오류로 · 반환 1(기동 전에 멈춘다 — TP6703-02)
files_verdict() {
  _fv_sum=$(grep -c '^SUMMARY ok=[0-9]* missing=[0-9]* changed=[0-9]* bad=[0-9]*$' "$3" 2>/dev/null) || _fv_sum=0
  case "$1:$2" in
    files:0|dbref:0) [ "$_fv_sum" -ge 1 ] && { echo ok; return 0; } ;;
    files:3|dbref:3) [ "$_fv_sum" -ge 1 ] && { echo need; return 0; } ;;
    files:2) echo nosnap; return 0 ;;
  esac
  if [ "$1" = files ]; then
    echo "neodb.sh: 파일 복원이 실패했습니다(종료 $2 — 복사 또는 manifest 대조가 끝나지 않음, 위 출력) — 서비스는 멈춘 그대로입니다" >&2
  else
    echo "neodb.sh: DB가 가리키는 파일 대조를 실행하지 못했습니다(종료 $2 — 대조 요약 없음, 위 출력) — 파일 복원은 끝났고 앱은 띄우지 않았습니다(멈춘 그대로)" >&2
  fi
  return 1
}
# <<< restore_verdict
# >>> restore_guard
# 복원 대상 확인 — $1 = --force(1) 여부 · $2 = DB 볼륨(empty | data) · $3 = 파일 볼륨(empty | data) · $4 = 이 프로젝트의 실행 중 컨테이너 수.
# 모두 비었으면 진행(반환 0). 비어 있지 않은데 --force가 없으면 거부(반환 1 — 아무것도 바꾸지 않음), --force면 덮는다고 알리고 진행. 판정할 수 없는 값이면 거부
restore_guard() {
  case "$2:$3" in empty:empty|empty:data|data:empty|data:data) ;; *) echo "neodb.sh: 복원 대상 상태를 판정하지 못했습니다(DB $2 · 파일 $3) — 아무것도 바꾸지 않았습니다" >&2; return 1 ;; esac
  case "$4" in ''|*[!0-9]*) echo "neodb.sh: 실행 중 컨테이너 수를 읽지 못했습니다($4) — 아무것도 바꾸지 않았습니다" >&2; return 1 ;; esac
  if [ "$2" = empty ] && [ "$3" = empty ] && [ "$4" = 0 ]; then return 0; fi
  _rg_s="DB 데이터 $2 · 파일 $3 · 실행 중 컨테이너 $4개"
  if [ "$1" != 1 ]; then
    echo "neodb.sh: 복원 대상이 비어 있지 않습니다($_rg_s) — 지금 데이터를 덮게 되므로 --force 없이는 복원하지 않습니다. 아무것도 바꾸지 않았습니다" >&2
    return 1
  fi
  echo "neodb.sh: 경고 — --force: 비어 있지 않은 대상을 덮습니다($_rg_s). 컨테이너를 멈추고 DB · 파일을 백업 시점으로 되돌립니다" >&2
  return 0
}
# <<< restore_guard
# postgres 컨테이너 안 psql(소켓 · peer — OS 사용자 postgres). 표준 입력 = SQL
# >>> roles_start — 역할 맞춤 · 기동(install · sync-roles 같은 길 — scripts/test/neodb-sync-roles.test.ts가 이 구간만 떼어 시험한다)
# F-1834 역할 맞춤 — 이미지의 초기화 스크립트(00 → 10-roles.sql)를 다시 돈다. 비밀번호가 이미 있는 역할은 그대로(다시 맞춤 없이),
#   비밀번호가 없는 운영 쓰기 역할(neodb_ops_worker — 예전 설치는 NOLOGIN)에만 LOGIN · 비밀 파일의 검증값을 붙인다. 마이그레이션 기록이 있으면
#   그 역할에 적용 수준(id 열) 읽기도 준다(TP6G7E-02 — 운영 점검의 DB 스키마 수준). 값 · 문장은 출력하지 않는다(10-roles.sql이 로그를 끈다).
#   $1 = 실패 때 알릴 글(무엇이 멈췄는지) — 이어 실행 안내(RESUME_HINT)를 붙인다
sync_roles() {
  compose exec -T postgres sh -c '. /docker-entrypoint-initdb.d/00-neodb-role-secrets.sh && exec psql -X -q -v ON_ERROR_STOP=1 -U postgres -d neodb -f /docker-entrypoint-initdb.d/10-roles.sql' </dev/null >/dev/null 2>&1 \
    || die "$EXIT_FAIL" "$1${RESUME_HINT:+ $RESUME_HINT}"
}
# TP6G7E-RR1-01 — 운영 역할(neodb_ops_worker)이 실제로 쓸 수 있는지 확인한다(완료 기록 · 앱 기동 전에). postgres 컨테이너 안에서만, 값은 출력하지 않는다:
#   ① 이 설치 판이 비밀 검증값(neodb-secret-db-ops-worker-scram → NEODB_OPS_WORKER_PASSWORD)을 넘기는지 — 없으면 NOCONF(G7E 이전 판 산출물)
#   ② 그 역할이 LOGIN이고 저장된 검증값이 비밀 파일 값과 같은지 · DB 접속 권한 — 아니면 NOLOGIN
#   ③ 마이그레이션 기록(drizzle.__drizzle_migrations)의 id 열 읽기 권한 — 아니면 NOREAD, 있으면 그 역할로 실제로 읽어 본다(READ_OK)
#   검증값은 psql 변수(\getenv)로만 다루고 SQL 안에서 대조한다 — 명령 줄 · 표준 출력에 나오지 않는다. 실패면 이유와 함께 종료 1(앱은 띄우지 않음)
check_ops_role() {
  _co_sql="\set pw ''
\getenv pw NEODB_OPS_WORKER_PASSWORD
SELECT v, v = 'OK' AS ok FROM (SELECT CASE
  WHEN :'pw' = '' THEN 'NOCONF'
  WHEN NOT EXISTS (SELECT 1 FROM pg_authid WHERE rolname = 'neodb_ops_worker' AND rolcanlogin AND rolpassword = :'pw') THEN 'NOLOGIN'
  WHEN NOT has_database_privilege('neodb_ops_worker', current_database(), 'CONNECT') THEN 'NOLOGIN'
  WHEN to_regclass('drizzle.__drizzle_migrations') IS NULL OR NOT has_column_privilege('neodb_ops_worker', 'drizzle.__drizzle_migrations', 'id', 'SELECT') THEN 'NOREAD'
  ELSE 'OK' END AS v) s \gset
\unset pw
\echo :v
\if :ok
SET ROLE neodb_ops_worker;
SELECT count(id) FROM drizzle.__drizzle_migrations \gset ops_
RESET ROLE;
\echo READ_OK
\endif"
  _co_out=$(printf '%s\n' "$_co_sql" | compose exec -T postgres sh -c '. /docker-entrypoint-initdb.d/00-neodb-role-secrets.sh >/dev/null 2>&1; exec psql -X -q -t -A -v ON_ERROR_STOP=1 -U postgres -d neodb' 2>/dev/null)
  _co_rc=$?
  if [ "$_co_rc" = 0 ] && printf '%s\n' "$_co_out" | grep -qx 'READ_OK'; then
    return 0
  fi
  _co_stop='앱은 띄우지 않았습니다(DB만 떠 있음) — 완료로 기록하지 않았습니다.'
  case "$(printf '%s\n' "$_co_out" | head -n 1)" in
    NOCONF) die "$EXIT_FAIL" "운영 역할 확인: 이 설치 판에는 운영 역할 설정이 없습니다(postgres가 neodb_ops_worker의 비밀 검증값 neodb-secret-db-ops-worker-scram을 받지 않음) — neodb_ops_worker를 로그인시킬 수 없습니다. $_co_stop 운영 역할을 넣은 새 판 묶음으로 설치합니다(설치된 판 올리기는 판 올리기 기능이 생긴 뒤 그것으로)." ;;
    NOLOGIN) die "$EXIT_FAIL" "운영 역할 확인: neodb_ops_worker가 로그인할 수 없습니다(LOGIN 아님 · 저장된 비밀번호가 비밀 파일 neodb-secret-db-ops-worker-scram 값과 다름 · DB 접속 권한 없음 중 하나 — 값은 표시하지 않음). $_co_stop${RESUME_HINT:+ $RESUME_HINT}" ;;
    NOREAD | OK) die "$EXIT_FAIL" "운영 역할 확인: neodb_ops_worker가 마이그레이션 기록(drizzle.__drizzle_migrations)의 id 열을 읽지 못합니다(운영 점검의 DB 스키마 수준). $_co_stop${RESUME_HINT:+ $RESUME_HINT}" ;;
    *) die "$EXIT_FAIL" "운영 역할 확인: neodb_ops_worker를 확인하지 못했습니다(DB 접속 · psql 실행 실패 — 종료 $_co_rc). $_co_stop${RESUME_HINT:+ $RESUME_HINT}" ;;
  esac
}
# TP6G7E-RR1-03 — DB만 먼저 띄우고, 일회성 마이그레이션(db-migrate)을 끝낸 뒤 역할 맞춤(로그인 · 비밀 · 스키마 수준 읽기 — 마이그레이션 기록이 이제 있으므로 한 번에) ·
#   운영 역할 확인까지 마친 다음에야 앱(api · web · job-worker · erd-collab …)을 띄운다. 어느 단계든 실패하면 앱은 띄우지 않고 종료 1(DB만 떠 있음 —
#   앱 · job-worker가 맞지 않은 역할로 붙지 않게, 서비스가 요청을 받는 채로 실패가 되지 않게). 앱 기동 뒤에는 역할을 다시 맞추지 않는다.
# 앞에서 검증한 이미지 ID($STAGE/ids — verify_images)가 있어야 한다. 실패마다 이어 실행 안내(RESUME_HINT)를 붙인다
roles_then_start() {
  say "기동(DB 먼저): docker compose -p $NEODB_PROJECT up -d --pull never --wait postgres"
  compose up -d --pull never --wait postgres </dev/null || die "$EXIT_FAIL" "DB(postgres)를 띄우지 못했습니다 — 앱은 띄우지 않았습니다.${RESUME_HINT:+ $RESUME_HINT}"
  say "DB 구조 올리기(일회성 db-migrate — 앱보다 먼저): docker compose -p $NEODB_PROJECT up --pull never --no-deps --exit-code-from db-migrate db-migrate"
  compose up --pull never --no-deps --exit-code-from db-migrate db-migrate </dev/null \
    || die "$EXIT_FAIL" "DB 구조 올리기(db-migrate)가 실패했습니다 — 앱은 띄우지 않았습니다(DB만 떠 있음). 위 로그로 원인을 봅니다.${RESUME_HINT:+ $RESUME_HINT}"
  sync_roles '역할(운영 쓰기 역할 로그인 · 운영 점검의 DB 스키마 수준 읽기)을 맞추지 못했습니다 — 앱은 띄우지 않았습니다(DB만 떠 있음).'
  check_ops_role
  say '역할 맞춤 · 확인: neodb_ops_worker 로그인(비밀 파일 neodb-secret-db-ops-worker-scram — 값은 표시하지 않음) · 마이그레이션 기록의 적용 수준(id 열) 읽기'
  say "기동: docker compose -p $NEODB_PROJECT up -d --pull never (이미지 $TAG)"
  compose up -d --pull never </dev/null || die "$EXIT_FAIL" "docker compose up 실패 — 레지스트리에서 받으려 했다면 묶음에 없는 이미지가 있는 것.${RESUME_HINT:+ $RESUME_HINT}"
  verify_running
  wait_ready
}
# TP6G7E-01 — 설치된 판에 역할 맞춤을 적용하고 띄운다: 기존 설치에 반영하거나, install이 게시 뒤에 멈췄을 때 이어서 끝낸다.
#   설치된 판 읽기(root · 경로 규칙 · 신뢰 경계 · 운영 잠금 — load_installed) → 설치된 판의 DIGESTS로 이미지 다이제스트 · 플랫폼 확인(install 기동 직전과 같은 검사) →
#   빠진 비밀 파일만 만듦(있는 파일 · 비밀번호는 그대로) → roles_then_start → history에 sync-roles. 다시 실행해도 같다(역할 맞춤 · compose up 모두 같은 결과)
cmd_sync_roles() {
  [ $# -eq 0 ] || usage_exit
  load_installed sync-roles
  RESUME_HINT='원인을 고친 뒤 sh neodb.sh sync-roles로 이어서 실행합니다(있는 비밀번호 · 데이터는 그대로).'
  ROWS="$STAGE/digests"
  grep -v -e '^#' -e '^$' "$REL_DIR/images/DIGESTS" > "$ROWS" 2>/dev/null
  [ -s "$ROWS" ] || die "$EXIT_INTEGRITY" "설치된 판의 images/DIGESTS가 없거나 비었습니다 — 기동하지 않았습니다"
  verify_images
  ensure_secret_files
  roles_then_start
  printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" sync-roles "$VERSION" >> "$NEODB_HOME/history"
  say ''
  say "역할 맞춤 · 기동 완료 — NeoDB $VERSION (이미지 $TAG · 프로젝트 $NEODB_PROJECT)"
  say "  서비스별 컨테이너 수 = compose 설정: ${EXPECT_SUMMARY:-}"
  say "  준비 확인:${READY_LINES:-}"
}
# <<< roles_start
pg_sql() { compose exec -T postgres psql -X -q -A -t -v ON_ERROR_STOP=1 -U postgres -d neodb "$@"; }
step_mark() { _now=$(date +%s); say "@@ step $1 $((_now - STEP_T))"; STEP_T=$_now; }

cmd_backup() {
  _type=auto
  while [ $# -gt 0 ]; do
    case "$1" in
      --type) [ $# -ge 2 ] || usage_exit; _type=$2; shift 2 ;;
      *) usage_exit ;;
    esac
  done
  case "$_type" in auto|full|diff|incr) ;; *) usage_exit ;; esac
  load_installed backup
  _pgs=$(states | awk '$1 == "postgres" { print $3 "/" $4 }')
  [ "$_pgs" = running/healthy ] || die "$EXIT_FAIL" "postgres가 실행 중 · healthy가 아닙니다(${_pgs:-없음}) — 백업하지 않았습니다"
  STEP_T=$(date +%s)
  _t0=$STEP_T
  say "DB 백업: docker compose -p $NEODB_PROJECT run --rm backup backup-db $_type"
  compose run --rm --no-deps backup backup-db "$_type" </dev/null || die "$EXIT_FAIL" 'DB 백업이 실패했습니다(위 출력) — 파일 스냅샷은 하지 않았습니다'
  step_mark backup-db
  say '파일 스냅샷: 앱 파일 소유 UID(1000)로'
  compose run --rm --no-deps -u 1000:1000 backup files-snapshot </dev/null || die "$EXIT_FAIL" '파일 스냅샷이 실패했습니다(위 출력) — DB 백업은 끝났습니다'
  step_mark files-snapshot
  printf '%s %s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" backup "$VERSION" "$_type" >> "$NEODB_HOME/history"
  say "백업 완료 — $(( $(date +%s) - _t0 ))초(DB $_type + 파일 스냅샷). 저장소: 볼륨 $NEODB_PROJECT-backup-repo — 기관 백업 저장소 · 삭제 제한 사본 · 키 보관은 docs/INSTALL.md §8"
}

cmd_restore() {
  _target=''
  _force=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --time) [ $# -ge 2 ] && [ -z "$_target" ] || usage_exit; _target=$2; [ "$_target" != latest ] || usage_exit; shift 2 ;;
      --latest) [ -z "$_target" ] || usage_exit; _target=latest; shift ;;
      --force) _force=1; shift ;;
      *) usage_exit ;;
    esac
  done
  [ -n "$_target" ] || usage_exit
  load_installed restore
  backup_image
  STEP_T=$(date +%s)
  _t0=$STEP_T
  _repo="$NEODB_PROJECT-backup-repo"
  _key="$NEODB_SECRETS_DIR/neodb-secret-backup-cipher"
  # 키 파일은 postgres · backup(UID 999) 소유 0400이 정상(prod-secrets --chown) — 폴더(조상까지)는 root 소유(load_installed가 본다), 파일은 링크 아님 · 999 · 400만 받는다
  if [ -L "$_key" ] || [ ! -f "$_key" ]; then
    die "$EXIT_FAIL" "저장소 복호화 키가 없거나 일반 파일이 아닙니다($_key) — 기관이 보관한 키를 이 이름으로 넣습니다(chown 999:999 · chmod 0400). 아무것도 바꾸지 않았습니다"
  fi
  case "$(stat -c '%u %a' "$_key" 2>/dev/null)" in
    '999 400') ;;
    *) die "$EXIT_FAIL" "저장소 복호화 키의 소유 · 권한이 999 · 0400이 아닙니다($_key) — chown 999:999 · chmod 0400으로 고칩니다. 아무것도 바꾸지 않았습니다" ;;
  esac
  # ① 확인 — 시점 꼴 · 저장소 · 키로 열림 · 시점 이전 백업(아무것도 바꾸지 않음. 저장소 읽기 전용)
  say "① 확인: 시점 $_target · 저장소 $_repo"
  _pre=$(bk_run 999:999 -v "$_repo:/var/lib/pgbackrest:ro" -v "$_key:/run/secrets/neodb-secret-backup-cipher:ro" "$BACKUP_ID" precheck "$_target" </dev/null 2>&1)
  _rc=$?
  printf '%s\n' "$_pre" | sed 's/^/  /'
  [ "$_rc" != "$EXIT_USAGE" ] || exit "$EXIT_USAGE"
  [ "$_rc" = 0 ] || die "$EXIT_FAIL" '복원 전 확인이 실패했습니다(위 출력) — 아무것도 바꾸지 않았습니다'
  step_mark precheck
  # ② 대상이 비었는가 — 비어 있지 않으면 --force 없이 거부(아무것도 바꾸지 않음)
  #     조회(docker ps · 볼륨 탐색)가 실패하면 빈 대상으로 보지 않고 거부한다(--force여도 — TP6703-01)
  restore_target_ok "$_force" || exit "$EXIT_FAIL"
  # ③ 멈춤(볼륨은 그대로)
  say '③ 서비스 멈춤'
  compose stop </dev/null >/dev/null 2>&1 || die "$EXIT_FAIL" '서비스를 멈추지 못했습니다'
  step_mark stop
  # ④ DB 복원(UID 999) — pgBackRest restore --delta. 저장소는 읽기 전용
  say "④ DB 복원(pgBackRest restore — 시점 $_target)"
  bk_run 999:999 -v "$NEODB_PROJECT-pgdata:/var/lib/postgresql" -v "$_repo:/var/lib/pgbackrest:ro" -v "$_key:/run/secrets/neodb-secret-backup-cipher:ro" \
    "$BACKUP_ID" restore-db "$_target" </dev/null || die "$EXIT_FAIL" 'DB 복원이 실패했습니다(위 출력) — 서비스는 멈춘 그대로입니다. 원인을 고친 뒤 --force로 다시 복원합니다'
  step_mark restore-db
  # ⑤ 파일 복원(앱 UID 1000) — 시점 이전 마지막 스냅샷 + manifest 대조. 스냅샷이 없거나(2) 대조로 확인된 불일치(3)는 멈추지 않고 ‘복구 확인 필요’로 남긴다.
  #    복사(rsync) 실패 · 대조를 실행하지 못함 · 보조 컨테이너 실패는 기동 전에 멈춘다(files_verdict — TP6703-02)
  say '⑤ 파일 복원(시점 이전 마지막 파일 스냅샷)'
  bk_run 1000:1000 -v "$NEODB_PROJECT-files:/data/files" -v "$_repo:/var/lib/pgbackrest:ro" "$BACKUP_ID" restore-files "$_target" </dev/null > "$STAGE/files.out" 2>&1
  FILES_RC=$?
  grep -v -e '^MISSING ' -e '^CHANGED ' -e '^BAD ' "$STAGE/files.out" | sed 's/^/  /'
  FILES_V=$(files_verdict files "$FILES_RC" "$STAGE/files.out") || exit "$EXIT_FAIL"
  _fneed=$(grep -c -e '^MISSING ' -e '^CHANGED ' -e '^BAD ' "$STAGE/files.out")
  [ "$_fneed" = 0 ] || { say "  복구 확인 필요(스냅샷 manifest 대조) $_fneed개:"; grep -e '^MISSING ' -e '^CHANGED ' -e '^BAD ' "$STAGE/files.out" | head -n 50 | sed 's/^/    /'; }
  step_mark restore-files
  # ⑥ postgres만 기동 → 시점까지 재생 · 승격 기다림
  say '⑥ postgres 기동 · WAL 재생(승격까지)'
  compose up -d --no-deps postgres </dev/null || die "$EXIT_FAIL" 'postgres를 띄우지 못했습니다'
  _ws=$(date +%s)
  while :; do
    _rec=$(printf '%s\n' 'SELECT pg_is_in_recovery();' | pg_sql 2>/dev/null)
    [ "$_rec" != f ] || break
    if [ $(( $(date +%s) - _ws )) -ge "$NEODB_READY_TIMEOUT" ]; then
      compose logs --no-color --tail 40 postgres >&2
      die "$EXIT_FAIL" "${NEODB_READY_TIMEOUT}초 안에 복구(WAL 재생 · 승격)가 끝나지 않았습니다(지금 ${_rec:-연결 안 됨}) — postgres 로그를 봅니다(멈춘 그대로)"
    fi
    sleep 2
  done
  _tl=$(printf '%s\n' "SELECT timeline_id || ' ' || redo_lsn FROM pg_control_checkpoint();" | pg_sql 2>/dev/null)
  say "  복구 끝(승격) — 타임라인 · 체크포인트 $_tl"
  step_mark recovery
  # ⑦ 모든 세션 무효화(03 §7 4단계) — 앱이 쓰는 회수 방식과 같다(사용자마다 sess_rev +1 → 그 rev로 만든 세션은 모두 끝 · 세션 행 삭제). 앱이 뜨기 전이라 알림(pg_notify)은 필요 없다
  _sess=$(printf '%s\n' 'BEGIN;' 'WITH u AS (UPDATE iam.users SET sess_rev = sess_rev + 1 RETURNING 1) SELECT count(*) FROM u;' \
    'WITH s AS (DELETE FROM iam.sessions RETURNING 1) SELECT count(*) FROM s;' 'COMMIT;' | pg_sql) || die "$EXIT_FAIL" '세션 무효화가 실패했습니다 — 앱을 띄우지 않았습니다(멈춘 그대로)'
  SESS_USERS=$(printf '%s\n' "$_sess" | sed -n 1p)
  SESS_ROWS=$(printf '%s\n' "$_sess" | sed -n 2p)
  say "⑦ 세션 무효화: 사용자 ${SESS_USERS}명 sess_rev +1 · 세션 행 ${SESS_ROWS}개 삭제(복원 전 로그인은 모두 다시 로그인)"
  step_mark sessions
  # ⑦-2 역할 비밀번호를 이 서버의 비밀 파일(SCRAM 검증값)로 다시 맞춤 — 복원한 DB에는 백업을 뜬 서버의 검증값이 들어 있어 새 서버의 앱 · 마이그레이션이 접속하지 못한다.
  #     이미지의 초기화 스크립트(00 → 10-roles.sql, NEODB_RESET_ROLE_PASSWORDS=1 — db:roles --reset-passwords와 같은 길)를 쓴다. 값 · 문장은 출력하지 않는다(10-roles.sql이 로그를 끈다).
  #     슈퍼유저(postgres)는 소켓 peer로만 쓰므로 원래 서버 비밀번호 그대로 둔다.
  compose exec -T postgres sh -c '. /docker-entrypoint-initdb.d/00-neodb-role-secrets.sh && NEODB_RESET_ROLE_PASSWORDS=1 exec psql -X -q -v ON_ERROR_STOP=1 -U postgres -d neodb -f /docker-entrypoint-initdb.d/10-roles.sql' </dev/null >/dev/null 2>&1 \
    || die "$EXIT_FAIL" '역할 비밀번호를 이 서버의 비밀 파일 값으로 맞추지 못했습니다 — 앱을 띄우지 않았습니다(멈춘 그대로)'
  say '⑦-2 역할 비밀번호(neodb_owner · app · ro · backup · ops_worker)를 이 서버의 비밀 파일 값으로 다시 맞춤'
  step_mark roles
  # ⑧ DB가 가리키는 파일 대조 — file_key · file_sha256 열이 있는 모든 표(분할 자식 표 제외)
  printf '%s\n' "SELECT format('SELECT ''{\"key\":\"'' || file_key || ''\",\"bytes\":null,\"sha256\":\"'' || file_sha256 || ''\"}'' FROM %I.%I WHERE file_key IS NOT NULL', c.table_schema, c.table_name)" \
    'FROM information_schema.columns c JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = '"'BASE TABLE'" \
    "WHERE c.column_name = 'file_key' AND c.table_schema NOT IN ('pg_catalog', 'information_schema')" \
    "AND EXISTS (SELECT 1 FROM information_schema.columns d WHERE d.table_schema = c.table_schema AND d.table_name = c.table_name AND d.column_name = 'file_sha256')" \
    "AND NOT EXISTS (SELECT 1 FROM pg_inherits i WHERE i.inhrelid = format('%I.%I', c.table_schema, c.table_name)::regclass)" '\gexec' | pg_sql > "$STAGE/dbfiles.jsonl" \
    || die "$EXIT_FAIL" 'DB가 가리키는 파일 목록을 읽지 못했습니다 — 앱을 띄우지 않았습니다'
  bk_run 1000:1000 -i -v "$NEODB_PROJECT-files:/data/files:ro" "$BACKUP_ID" check-files < "$STAGE/dbfiles.jsonl" > "$STAGE/dbcheck.out" 2>&1
  _drc=$?
  # 대조 컨테이너의 종료 코드를 본다 — 0(맞음) · 3(확인된 불일치)만 진행, 실행 실패면 앱을 띄우지 않는다(TP6703-02)
  files_verdict dbref "$_drc" "$STAGE/dbcheck.out" >/dev/null || { sed 's/^/  /' "$STAGE/dbcheck.out" | head -n 20; exit "$EXIT_FAIL"; }
  # 키별 결과 전체(OK · MISSING · CHANGED — 키와 해시 비교 결과만, 비밀 없음)를 남긴다 — 운영자 확인 · 복구 리허설 키별 판정(TP6703-RR1-04)
  cp "$STAGE/dbcheck.out" "$NEODB_HOME/restore-dbref.out" && say "  키별 대조 결과 전체: $NEODB_HOME/restore-dbref.out" || say "  경고 — 키별 대조 결과를 $NEODB_HOME/restore-dbref.out에 남기지 못했습니다(복원은 계속)"
  DBF_SUMMARY=$(grep '^SUMMARY ' "$STAGE/dbcheck.out" | tail -n 1)
  _dneed=$(grep -c -e '^MISSING ' -e '^CHANGED ' -e '^BAD ' "$STAGE/dbcheck.out")
  say "⑧ DB가 가리키는 파일 $(grep -c . "$STAGE/dbfiles.jsonl")개 대조: ${DBF_SUMMARY:-결과 없음}"
  [ "$_dneed" = 0 ] || { say "  복구 확인 필요(DB 참조) $_dneed개 — 공식 산출물은 확정 스냅샷에서 다시 만들 수 있다(03 §7):"; grep -e '^MISSING ' -e '^CHANGED ' -e '^BAD ' "$STAGE/dbcheck.out" | head -n 50 | sed 's/^/    /'; }
  step_mark files-check
  # ⑨ job-worker를 뺀 서비스 기동(메일 · 외부 전송 끔 — 03 §17.1) → 준비 확인(install과 같은 판정, job-worker 기대 0)
  say '⑨ 서비스 기동(job-worker 제외 — 복구점 이후 보낸 메일 · 처리한 작업을 대조한 뒤 neodb.sh resume-jobs)'
  compose up -d --pull never --scale job-worker=0 </dev/null || die "$EXIT_FAIL" 'docker compose up 실패'
  expected_services | awk '$1 == "job-worker" { $3 = 0 } { print }' > "$STAGE/svc"
  wait_ready
  step_mark start
  printf '%s %s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" restore "$VERSION" "$_target" >> "$NEODB_HOME/history"
  say ''
  say "복원 완료 — 시점 $_target · $(( $(date +%s) - _t0 ))초(확인부터 준비까지)"
  say "  세션: 사용자 ${SESS_USERS}명 무효화 · 세션 행 ${SESS_ROWS}개 삭제"
  say "  파일: 스냅샷 대조 $(grep '^SUMMARY ' "$STAGE/files.out" | tail -n 1 || true)$( [ "$FILES_V" != nosnap ] || printf ' — 시점 이전 스냅샷 없음') · DB 참조 대조 ${DBF_SUMMARY:-없음}"
  say "  준비 확인:$READY_LINES"
  say '  다음: ① 복구 확인 필요 목록 처리 ② 복구점 이후 보낸 메일 · 처리한 작업 대조 → sh neodb.sh resume-jobs ③ 새 타임라인 기준 첫 백업 sh neodb.sh backup --type full'
  say '        ④ 역할별 점검(로그인 · 첫 화면)'
  say "@@ restore-total $(( $(date +%s) - _t0 ))"
}

cmd_resume_jobs() {
  [ $# -eq 0 ] || usage_exit
  load_installed resume-jobs
  compose up -d --no-deps --pull never job-worker </dev/null || die "$EXIT_FAIL" 'job-worker를 띄우지 못했습니다'
  _ws=$(date +%s)
  while :; do
    _h=$(states | awk '$1 == "job-worker" { print $3 "/" $4 }' | head -n 1)
    [ "$_h" != running/healthy ] || break
    [ $(( $(date +%s) - _ws )) -lt "$NEODB_READY_TIMEOUT" ] || die "$EXIT_FAIL" "job-worker가 ${NEODB_READY_TIMEOUT}초 안에 준비되지 않았습니다(${_h:-없음})"
    sleep 3
  done
  printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" resume-jobs "$VERSION" >> "$NEODB_HOME/history"
  say 'job-worker 다시 띄움 — 큐에 남은 작업을 이어서 처리합니다(같은 작업은 큐의 중복 억제 규칙대로)'
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  install) cmd_install "$@" ;;
  backup) cmd_backup "$@" ;;
  restore) cmd_restore "$@" ;;
  resume-jobs) cmd_resume_jobs "$@" ;;
  sync-roles) cmd_sync_roles "$@" ;;
  upgrade|rollback|status|rotate-secrets|admin-bootstrap)
    say "neodb.sh $cmd: 아직 없음 — 이후 작업(I-05 나머지)에서 만든다" >&2; exit "$EXIT_TODO" ;;
  ''|-h|--help|help) usage; [ -n "$cmd" ] || exit "$EXIT_USAGE" ;;
  *) usage >&2; exit "$EXIT_USAGE" ;;
esac
