#!/bin/sh
# NeoDB 운영 스크립트(인프라 03 §11.1 · §14 I-05 · §17.3) — POSIX sh(dash · busybox ash · bash 모두).
#   neodb.sh install [--pubkey <공개 키 PEM>] [--require-signature] --tls-cert <인증서 PEM> --tls-key <개인 키 PEM> <neodb-<판>.tar>
#       오프라인 설치 묶음을 검증하고 설치 · 기동한다(T-P1-15a)
#   neodb.sh upgrade | rollback | backup | restore | status | rotate-secrets | admin-bootstrap   아직 없음(종료 2)
#
# install 순서 — 앞 단계가 실패하면 다음으로 가지 않는다:
#   1) 묶음 점검: 묶음을 임시 폴더(0700)로 복사해 그 사본만 쓴다(검사 → 풀기 사이에 바뀌지 않게) →
#      tar 항목 점검(일반 파일 · 폴더만 · 정규화 경로 · 허용 문자 · 같은 경로 두 번 없음 · 최상위 폴더 하나) → 풀기 →
#      풀린 결과에 파일 · 폴더 아닌 것 없음 → 서명(있을 때 · 서명 필수면 반드시) → SHA-256 목록 전체 · 목록 밖 파일 없음
#      여기서 어긋나면 임시 폴더만 지우고 종료 3 — docker · 설치 폴더를 건드리지 않는다(아무것도 바꾸지 않음)
#   2) 사전 점검: docker · compose · TLS 원본 · 설치 잠금($NEODB_HOME/.install.lock) · 설치 홈이 비어 있음(기록 · current 없음) ·
#      같은 프로젝트 컨테이너 없음 — 이미 설치된 홈은 upgrade 몫(종료 1)
#   3) 이미지 대응: compose가 쓸 이미지 참조 전부 = DIGESTS 행 = 묶음 images/*.tar, tar마다 안의 태그(RepoTags) = 행의 참조 —
#      빠짐 · 남음 · 중복이면 불러오기 전에 종료 3
#   4) docker load 전부 → 모든 참조의 다이제스트 · 플랫폼을 다시 확인(다르면 종료 3, 기동하지 않음)
#   5) 설치 파일: 실행별 임시 폴더($NEODB_HOME/.incoming.*)에 모두 복사가 성공한 뒤에만 releases/<판> · current로 게시
#   6) 비밀 값: 묶음의 prod-secrets 도구를 neodb/api 이미지의 node로(망 없이 · --pull never) — 있는 파일은 덮지 않는다.
#      TLS: 운영자 원본을 비밀 폴더로 복사하고 그 사본만 소유 101 · 0400(원본은 건드리지 않음)
#   7) 기동 직전 다이제스트 다시 확인 → docker compose up --pull never → 만든 컨테이너의 이미지 = 검증한 다이제스트
#   8) 준비 대기: postgres healthy · db-migrate 종료 0 · api 전부 healthy + /readyz 200 · web healthy(/healthz) ·
#      HTTPS 입구(compose가 실제로 게시한 주소 · 포트 — docker compose port)
#   9) 결과 요약
#
# 환경 변수: NEODB_HOME(/opt/neodb) · NEODB_PROJECT(neodb — compose 프로젝트 · 컨테이너 이름 앞부분) ·
#   NEODB_SECRETS_DIR($NEODB_HOME/secrets) · NEODB_READY_TIMEOUT(600초) ·
#   NEODB_SIGN_PUBKEY(= --pubkey) · NEODB_REQUIRE_SIGNATURE=1(= --require-signature) · NEODB_TLS_CERT · NEODB_TLS_KEY(= --tls-cert · --tls-key)
#   sudo는 기본 정책이 환경 변수를 지운다 — 관리자 권한으로 돌릴 때는 인자로 준다(docs/INSTALL.md).
# 종료 코드: 0 성공 · 1 설치 실패 · 2 아직 없는 명령 · 3 묶음 무결성 실패(해시 · 서명 · 경로 · 항목 · 이미지 대응 · 다이제스트) · 64 사용법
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
LOCK=""
INCOMING=""
# 묶음 안 경로 한 칸에 허용하는 문자(공백 · 제어 문자 · 줄바꿈 · 역빗금 없음)
NAME_RE='[A-Za-z0-9._@+-]+'

say() { printf '%s\n' "$*"; }
die() { _code=$1; shift; printf 'neodb.sh: %s\n' "$*" >&2; exit "$_code"; }
cleanup() {
  if [ -n "$INCOMING" ] && [ -d "$INCOMING" ]; then rm -rf "$INCOMING"; fi
  if [ -n "$STAGE" ] && [ -d "$STAGE" ]; then rm -rf "$STAGE"; fi
  if [ -n "$LOCK" ]; then rmdir "$LOCK" 2>/dev/null; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

usage() {
  say '사용법: neodb.sh install [--pubkey <공개 키 PEM>] [--require-signature] --tls-cert <인증서 PEM> --tls-key <개인 키 PEM> <neodb-<판>.tar>'
  say '        neodb.sh upgrade | rollback | backup | restore | status | rotate-secrets | admin-bootstrap   (아직 없음)'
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

verify_bundle() {
  _bundle=$1
  [ -f "$_bundle" ] || die "$EXIT_USAGE" "묶음 파일이 없습니다: $_bundle"
  STAGE=$(umask 077 && mktemp -d "${TMPDIR:-/tmp}/neodb-install.XXXXXX") || die "$EXIT_FAIL" '임시 폴더를 만들지 못했습니다'
  # 검사한 바로 그 바이트를 풀도록 사본으로 고정한다(원본 경로는 다른 사람이 바꿀 수 있다)
  cp "$_bundle" "$STAGE/bundle.tar" || die "$EXIT_FAIL" "묶음을 임시 폴더로 복사하지 못했습니다(${TMPDIR:-/tmp} 공간 확인) — 설치하지 않았습니다"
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

# ── 2) 사전 점검 — 잠금 말고는 아무것도 바꾸지 않는다 ────────────────────────────────
preflight() {
  docker version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker를 쓸 수 없습니다(엔진 · 권한 확인)'
  docker compose version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker compose(v2)를 쓸 수 없습니다'
  [ -n "$TLS_CERT" ] && [ -n "$TLS_KEY" ] || die "$EXIT_FAIL" 'TLS 원본을 --tls-cert <인증서 PEM> --tls-key <개인 키 PEM>로 줍니다(기관 인증서 · 내부 CA 체인 포함) — docs/INSTALL.md'
  for _f in "$TLS_CERT" "$TLS_KEY"; do
    [ -f "$_f" ] && [ -r "$_f" ] || die "$EXIT_FAIL" "TLS 파일을 읽을 수 없습니다: $_f"
    for _t in "$NEODB_SECRETS_DIR/neodb-tls-cert" "$NEODB_SECRETS_DIR/neodb-tls-key"; do
      if [ -e "$_t" ] && [ "$_f" -ef "$_t" ]; then
        die "$EXIT_FAIL" "TLS 원본($_f)이 설치가 소유 · 권한을 바꿀 사본 자리($_t)입니다 — 원본은 비밀 폴더 밖에 둡니다"
      fi
    done
  done
  # 설치 잠금 — 같은 설치 홈에 동시에 install이 돌지 않게(mkdir은 원자적)
  mkdir -p "$NEODB_HOME" || die "$EXIT_FAIL" "설치 홈을 만들지 못했습니다: $NEODB_HOME"
  mkdir "$NEODB_HOME/.install.lock" 2>/dev/null \
    || die "$EXIT_FAIL" "다른 설치가 진행 중입니다(잠금 $NEODB_HOME/.install.lock) — 진행 중인 설치가 없으면 그 폴더를 지우고 다시 실행합니다"
  LOCK="$NEODB_HOME/.install.lock"
  # 설치 홈이 이미 쓰이는가 — 프로젝트 이름과 상관없이 기록 · current · 릴리스가 있으면 install하지 않는다
  if [ -e "$NEODB_HOME/current" ] || [ -L "$NEODB_HOME/current" ] || [ -e "$NEODB_HOME/current-version" ] || [ -e "$NEODB_HOME/history" ] \
    || [ -n "$(ls -A "$NEODB_HOME/releases" 2>/dev/null)" ]; then
    die "$EXIT_FAIL" "이미 설치된 설치 홈입니다($NEODB_HOME — history · current · releases 있음). 새 판 반영은 upgrade(아직 없음) 몫 — 다른 프로젝트 이름으로도 같은 홈에 install하지 않습니다"
  fi
  if [ -n "$(docker ps -a -q --filter "label=com.docker.compose.project=$NEODB_PROJECT")" ]; then
    die "$EXIT_FAIL" "프로젝트 $NEODB_PROJECT가 이미 설치돼 있습니다 — 새 판 반영은 upgrade(아직 없음) 몫"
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
# 실행할 참조 전부의 지금 다이제스트 = 명세(모든 불러오기가 끝난 뒤 · 기동 직전에 부른다). $1=show면 줄을 남긴다
verify_images() {
  VERIFIED_IDS=''
  while read -r _ref _cfg _man _file _plat; do
    _got=$(docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}}' "$_ref" </dev/null 2>/dev/null) \
      || die "$EXIT_INTEGRITY" "이미지를 찾지 못했습니다: $_ref — 기동하지 않았습니다"
    _id=${_got%% *}
    _p=${_got#* }
    if [ "$_id" != "$_cfg" ] && [ "$_id" != "$_man" ]; then
      die "$EXIT_INTEGRITY" "다이제스트가 명세와 다릅니다: $_ref ($_id) — 기동하지 않았습니다"
    fi
    [ "$_p" = "$_plat" ] || die "$EXIT_INTEGRITY" "플랫폼이 명세와 다릅니다: $_ref ($_p · 명세 $_plat) — 기동하지 않았습니다"
    VERIFIED_IDS="$VERIFIED_IDS $_id "
    [ "${1:-}" != show ] || say "  다이제스트 일치: $_ref $_id ($_p)"
  done < "$ROWS"
}
# 만든 컨테이너가 쓰는 이미지 = 검증한 다이제스트(태그가 기동 사이에 바뀌었으면 멈추고 종료 3)
verify_running() {
  _n=0
  for _c in $(states | awk '{print $2}'); do
    _img=$(docker inspect -f '{{.Image}}' "$_c" 2>/dev/null)
    case "$VERIFIED_IDS" in
      *" $_img "*) _n=$((_n + 1)) ;;
      *) compose stop >/dev/null 2>&1; die "$EXIT_INTEGRITY" "컨테이너 $_c의 이미지($_img)가 검증한 다이제스트가 아닙니다 — 멈췄습니다" ;;
    esac
  done
  [ "$_n" -gt 0 ] || die "$EXIT_FAIL" 'compose up 뒤 컨테이너가 없습니다'
  RUNNING_CHECKED=$_n
}

# ── 5) 설치 파일 · 설정 — 모두 복사된 뒤에만 게시 ─────────────────────────────────────
place_fail() {
  die "$EXIT_FAIL" "설치 파일을 복사하지 못했습니다($1) — 릴리스를 게시하지 않았습니다(current · releases/$VERSION 없음, 임시 폴더는 지움). 이미지는 불러온 상태입니다. 디스크 공간 · 권한을 확인하고 다시 install 합니다"
}
place_release() {
  REL_DIR="$NEODB_HOME/releases/$VERSION"
  INCOMING=$(mktemp -d "$NEODB_HOME/.incoming.XXXXXX") || place_fail '임시 폴더'
  # 이미지 tar는 불러왔으므로 복사하지 않는다(DIGESTS만 남긴다)
  for _x in install tools db docs release-manifest.json SHA256SUMS SHA256SUMS.sig; do
    if [ -e "$REL_SRC/$_x" ]; then cp -R "$REL_SRC/$_x" "$INCOMING/" || place_fail "$_x"
    elif [ "$_x" != SHA256SUMS.sig ]; then place_fail "$_x 없음"
    fi
  done
  mkdir "$INCOMING/images" && cp "$REL_SRC/images/DIGESTS" "$INCOMING/images/" || place_fail images/DIGESTS
  mkdir -p "$NEODB_HOME/releases" || place_fail releases
  [ ! -e "$REL_DIR" ] || place_fail "releases/$VERSION가 이미 있음"
  mv "$INCOMING" "$REL_DIR" || place_fail "releases/$VERSION로 옮기기"
  INCOMING=''
  ln -sfn "releases/$VERSION" "$NEODB_HOME/current" 2>/dev/null || printf '%s\n' "$VERSION" > "$NEODB_HOME/current-version" \
    || die "$EXIT_FAIL" "current를 만들지 못했습니다 — releases/$VERSION는 있습니다. 권한을 확인하고 $NEODB_HOME/current 링크를 직접 만듭니다"
  if [ -f "$NEODB_HOME/neodb.env" ]; then ENV_ACTION='있음 — 그대로'
  else cp "$REL_DIR/install/.env.example" "$NEODB_HOME/neodb.env" || die "$EXIT_FAIL" "neodb.env를 만들지 못했습니다 — $REL_DIR/install/.env.example을 복사해 두고 다시 확인합니다"
    ENV_ACTION='새로 만듦(.env.example)'
  fi
  COMPOSE_FILE_PATH="$REL_DIR/install/compose.prod.yml"
  ENV_FILE_PATH="$NEODB_HOME/neodb.env"
}

# ── 6) 비밀 값 — prod-secrets 방식(있는 파일은 그대로) · TLS는 사본만 ──────────────────
prepare_secrets() {
  { mkdir -p "$NEODB_SECRETS_DIR" && chmod 0700 "$NEODB_SECRETS_DIR"; } 2>/dev/null \
    || die "$EXIT_FAIL" "비밀 폴더를 준비하지 못했습니다(만들기 · 0700): $NEODB_SECRETS_DIR"
  # 운영 서버에 Node가 없어도 되게 neodb/api 이미지의 node로 돌린다 — 망 없이 · 받지 않음 · 읽기 전용 루트 · 소유 바꾸기에 필요한 권한만
  SECRETS_OUT=$(docker run --rm --pull never --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --security-opt no-new-privileges:true --entrypoint node \
    -v "$NEODB_SECRETS_DIR:/secrets" -v "$REL_DIR/tools:/tools:ro" "neodb/api:$TAG" /tools/scripts/prod-secrets.mjs --dir /secrets --chown 2>&1) \
    || { printf '%s\n' "$SECRETS_OUT" >&2; die "$EXIT_FAIL" '비밀 파일을 준비하지 못했습니다'; }
  # TLS: 운영자 원본을 비밀 폴더로 복사(0600 → 아래에서 0400) — 원본의 소유 · 권한은 그대로 둔다
  for _pair in "$TLS_CERT neodb-tls-cert" "$TLS_KEY neodb-tls-key"; do
    _src=${_pair% *}
    _dst="$NEODB_SECRETS_DIR/${_pair##* }"
    rm -f "$_dst.new"
    (umask 077 && cp "$_src" "$_dst.new") && mv -f "$_dst.new" "$_dst" || { rm -f "$_dst.new"; die "$EXIT_FAIL" "TLS 사본을 만들지 못했습니다: $_dst"; }
  done
  # 사본만 nginx(UID 101)가 읽게 — 소유 101 · 0400(03 §17.3). 컨테이너에는 비밀 폴더만 마운트한다
  docker run --rm --pull never --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add FOWNER --security-opt no-new-privileges:true \
    --entrypoint sh -v "$NEODB_SECRETS_DIR:/secrets" "neodb/api:$TAG" -c 'chown 101:101 /secrets/neodb-tls-cert /secrets/neodb-tls-key && chmod 0400 /secrets/neodb-tls-cert /secrets/neodb-tls-key' \
    || die "$EXIT_FAIL" 'TLS 사본의 소유 · 권한을 맞추지 못했습니다'
  SECRETS_SUMMARY=$(printf '%s\n' "$SECRETS_OUT" | grep -c '새로 만듦')/$(printf '%s\n' "$SECRETS_OUT" | grep -c '^  neodb-secret-')
}

# ── 8) 준비 대기 ────────────────────────────────────────────────────────────────
READYZ_JS="fetch('http://127.0.0.1:'+(process.env.API_PORT||4310)+'/readyz',{signal:AbortSignal.timeout(3000)}).then(r=>{console.log(r.status);process.exit(r.ok?0:1)},()=>{console.log('연결 실패');process.exit(1)})"
wait_ready() {
  _start=$(date +%s)
  while :; do
    _s=$(states)
    _mig=$(printf '%s\n' "$_s" | awk '$1=="db-migrate" {print $3}')
    if [ "$_mig" = exited ]; then
      _code=$(docker inspect -f '{{.State.ExitCode}}' "$NEODB_PROJECT-db-migrate" 2>/dev/null)
      [ "$_code" = 0 ] || { compose logs --no-color --tail 30 db-migrate >&2; die "$EXIT_FAIL" "db-migrate가 실패했습니다(종료 $_code)"; }
    fi
    _want=$(printf '%s\n' "$_s" | awk '$1!="db-migrate"' | grep -c .)
    _ok=$(printf '%s\n' "$_s" | awk '$1!="db-migrate" && $3=="running" && $4=="healthy"' | grep -c .)
    if [ "$_mig" = exited ] && [ "$_want" -gt 0 ] && [ "$_ok" = "$_want" ]; then break; fi
    if [ $(( $(date +%s) - _start )) -ge "$NEODB_READY_TIMEOUT" ]; then
      printf '%s\n' "$_s" >&2
      die "$EXIT_FAIL" "${NEODB_READY_TIMEOUT}초 안에 준비되지 않았습니다 — compose logs로 원인을 봅니다(멈춘 그대로 둡니다)"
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
  verify_bundle "$1"
  preflight
  COMPOSE_FILE_PATH="$REL_SRC/install/compose.prod.yml"
  if [ -f "$NEODB_HOME/neodb.env" ]; then ENV_FILE_PATH="$NEODB_HOME/neodb.env"; else ENV_FILE_PATH="$REL_SRC/install/.env.example"; fi
  check_images
  load_images
  verify_images show
  place_release
  prepare_secrets
  verify_images
  say "기동: docker compose -p $NEODB_PROJECT up -d --pull never (이미지 $TAG)"
  compose up -d --pull never || die "$EXIT_FAIL" 'docker compose up 실패 — 레지스트리에서 받으려 했다면 묶음에 없는 이미지가 있는 것'
  verify_running
  wait_ready
  printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" install "$VERSION" >> "$NEODB_HOME/history"
  say ''
  say "설치 완료 — NeoDB $VERSION (이미지 $TAG · 프로젝트 $NEODB_PROJECT)"
  say "  묶음: 해시 $HASH_COUNT개 확인 · 서명 $SIGNATURE · 이미지 $LOADED개 불러옴(다이제스트 · 플랫폼 일치) · 컨테이너 $RUNNING_CHECKED개 이미지 확인"
  say "  설치 폴더: $REL_DIR · 설정 $NEODB_HOME/neodb.env($ENV_ACTION)"
  say "  비밀 파일: $NEODB_SECRETS_DIR — 새로 만듦/전체 $SECRETS_SUMMARY(값은 표시하지 않음) · TLS는 원본을 복사한 사본"
  say "  준비 확인:$READY_LINES"
  states | sed 's/^/  상태: /'
  say '  다음: 첫 관리자 발급(neodb.sh admin-bootstrap — 아직 없음) · 백업 설정(T-P1-15b)'
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  install) cmd_install "$@" ;;
  upgrade|rollback|backup|restore|status|rotate-secrets|admin-bootstrap)
    say "neodb.sh $cmd: 아직 없음 — 이후 작업(I-05 나머지 · T-P1-15b)에서 만든다" >&2; exit "$EXIT_TODO" ;;
  ''|-h|--help|help) usage; [ -n "$cmd" ] || exit "$EXIT_USAGE" ;;
  *) usage >&2; exit "$EXIT_USAGE" ;;
esac
