#!/bin/sh
# NeoDB 운영 스크립트(인프라 03 §11.1 · §14 I-05 · §17.3) — POSIX sh(dash · busybox ash · bash 모두).
#   neodb.sh install <neodb-<판>.tar>   오프라인 설치 묶음을 검증하고 설치 · 기동한다(T-P1-15a)
#   neodb.sh upgrade | rollback | backup | restore | status | rotate-secrets | admin-bootstrap   아직 없음(종료 2)
#
# install 순서 — 앞 단계가 실패하면 다음으로 가지 않는다:
#   1) 묶음 점검: tar 경로(절대 경로 · .. 금지 · 최상위 폴더 하나) → 임시 폴더에 풀기 → 서명(있을 때) → SHA-256 목록 전체 · 목록 밖 파일 없음
#      여기서 어긋나면 임시 폴더만 지우고 종료 3 — docker · 설치 폴더를 건드리지 않는다(아무것도 바꾸지 않음)
#   2) 사전 점검: docker · compose · TLS 인증서 · 키 파일 · 같은 프로젝트가 이미 없음(있으면 upgrade 몫)
#   3) docker load → 다이제스트 대조(image inspect .Id = 묶음 images/DIGESTS의 설정 또는 매니페스트 다이제스트)
#   4) 설치 파일 복사($NEODB_HOME/releases/<판>, current 링크) · 설정 파일($NEODB_HOME/neodb.env — 있으면 그대로)
#   5) 비밀 값 준비: 묶음의 prod-secrets 도구를 neodb/api 이미지의 node로(망 없이) — 있는 파일은 덮지 않는다
#   6) docker compose up --pull never(compose의 pull_policy: never와 함께 — 레지스트리에 닿을 일이 생기면 실패한다)
#   7) 준비 대기: postgres healthy · db-migrate 종료 0 · api 전부 healthy + /readyz 200 · web healthy(/healthz) · HTTPS 입구
#   8) 결과 요약
#
# 환경 변수: NEODB_HOME(/opt/neodb) · NEODB_PROJECT(neodb — compose 프로젝트 · 컨테이너 이름 앞부분) ·
#   NEODB_SECRETS_DIR($NEODB_HOME/secrets — neodb-tls-cert · neodb-tls-key를 먼저 둔다) · NEODB_READY_TIMEOUT(600초) ·
#   NEODB_SIGN_PUBKEY(서명 공개 키 PEM — 주면 서명 없는 묶음을 거부) · NEODB_REQUIRE_SIGNATURE(1이면 서명 필수)
# 종료 코드: 0 성공 · 1 설치 실패 · 2 아직 없는 명령 · 3 묶음 무결성 실패(해시 · 서명 · 경로) · 64 사용법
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

say() { printf '%s\n' "$*"; }
die() { _code=$1; shift; printf 'neodb.sh: %s\n' "$*" >&2; exit "$_code"; }
cleanup() { if [ -n "$STAGE" ] && [ -d "$STAGE" ]; then rm -rf "$STAGE"; fi; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

usage() {
  say '사용법: neodb.sh install <neodb-<판>.tar>'
  say '        neodb.sh upgrade | rollback | backup | restore | status | rotate-secrets | admin-bootstrap   (아직 없음)'
}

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
verify_bundle() {
  _bundle=$1
  [ -f "$_bundle" ] || die "$EXIT_USAGE" "묶음 파일이 없습니다: $_bundle"
  _list=$(tar_local -tf "$_bundle" 2>/dev/null) || die "$EXIT_INTEGRITY" "묶음을 tar로 읽지 못했습니다(깨졌거나 tar가 아님) — 설치하지 않았습니다"
  TOP=$(printf '%s\n' "$_list" | head -n 1 | sed 's|^\./||; s|/.*$||')
  case "$TOP" in neodb-[0-9]*) ;; *) die "$EXIT_INTEGRITY" "묶음 최상위 폴더가 neodb-<판>이 아닙니다($TOP) — 설치하지 않았습니다" ;; esac
  _bad=$(printf '%s\n' "$_list" | sed 's|^\./||' | awk -v top="$TOP" '
    /^\// || /(^|\/)\.\.(\/|$)/ { print; next }
    $0 != top && $0 != top "/" && index($0, top "/") != 1 { print }' | head -n 3)
  [ -z "$_bad" ] && [ -n "$TOP" ] || die "$EXIT_INTEGRITY" "묶음에 허용하지 않는 경로가 있습니다: $_bad — 설치하지 않았습니다"
  STAGE=$(mktemp -d "${TMPDIR:-/tmp}/neodb-install.XXXXXX") || die "$EXIT_FAIL" '임시 폴더를 만들지 못했습니다'
  tar_local -xf "$_bundle" -C "$STAGE" || die "$EXIT_INTEGRITY" '묶음을 풀지 못했습니다 — 설치하지 않았습니다'
  REL_SRC="$STAGE/$TOP"
  [ -f "$REL_SRC/SHA256SUMS" ] || die "$EXIT_INTEGRITY" 'SHA256SUMS(해시 목록)가 없습니다 — 설치하지 않았습니다'
  # 해시 목록 꼴: "<64 hex>  <경로>", 경로에 .. · 절대 경로 없음
  if grep -v -E '^[0-9a-f]{64}  [A-Za-z0-9._/@+-]+$' "$REL_SRC/SHA256SUMS" | grep -q .; then die "$EXIT_INTEGRITY" 'SHA256SUMS 꼴이 이상합니다 — 설치하지 않았습니다'; fi
  if grep -E '^[0-9a-f]{64}  (/|(.*/)?\.\.(/|$))' "$REL_SRC/SHA256SUMS" | grep -q .; then die "$EXIT_INTEGRITY" 'SHA256SUMS에 허용하지 않는 경로가 있습니다 — 설치하지 않았습니다'; fi
  # 서명 확인 → 전체 해시 확인(03 §17.3 순서)
  if [ -f "$REL_SRC/SHA256SUMS.sig" ]; then
    [ -n "${NEODB_SIGN_PUBKEY:-}" ] || die "$EXIT_INTEGRITY" '서명 파일이 있는데 공개 키(NEODB_SIGN_PUBKEY)를 주지 않았습니다 — 설치하지 않았습니다'
    openssl dgst -sha256 -verify "$NEODB_SIGN_PUBKEY" -signature "$REL_SRC/SHA256SUMS.sig" "$REL_SRC/SHA256SUMS" >/dev/null 2>&1 \
      || die "$EXIT_INTEGRITY" '서명이 맞지 않습니다 — 설치하지 않았습니다'
    SIGNATURE='확인함(SHA256SUMS.sig)'
  elif [ -n "${NEODB_SIGN_PUBKEY:-}" ] || [ "${NEODB_REQUIRE_SIGNATURE:-0}" = 1 ]; then
    die "$EXIT_INTEGRITY" '서명 없는 묶음입니다(서명 필수로 설정됨) — 설치하지 않았습니다'
  else
    SIGNATURE='없음 — 서명 방식은 D-8 결정 전, 해시 목록만 확인'
  fi
  _log="$STAGE/sums.log"
  if ! (cd "$REL_SRC" && sums_check SHA256SUMS) >"$_log" 2>&1; then
    grep -v ': OK$' "$_log" | head -n 5 >&2
    die "$EXIT_INTEGRITY" 'SHA-256 해시가 맞지 않습니다 — 묶음이 바뀌었거나 깨졌습니다. 설치하지 않았습니다'
  fi
  # 목록 밖 파일이 없어야 한다(SHA256SUMS · 서명 파일만 예외)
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

compose() {
  COMPOSE_PROJECT_NAME="$NEODB_PROJECT" NEODB_VERSION="$TAG" NEODB_SECRETS_DIR="$NEODB_SECRETS_DIR" \
    docker compose -p "$NEODB_PROJECT" --env-file "$NEODB_HOME/neodb.env" -f "$REL_DIR/install/compose.prod.yml" "$@"
}
# 이 프로젝트의 컨테이너 상태 한 줄씩: <서비스> <이름> <상태> <건강>
states() { compose ps -a --format '{{.Service}} {{.Name}} {{.State}} {{.Health}}' 2>/dev/null; }

# ── 2) 사전 점검 — 아직 아무것도 바꾸지 않는다 ──────────────────────────────────────
preflight() {
  docker version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker를 쓸 수 없습니다(엔진 · 권한 확인)'
  docker compose version >/dev/null 2>&1 || die "$EXIT_FAIL" 'docker compose(v2)를 쓸 수 없습니다'
  for _f in neodb-tls-cert neodb-tls-key; do
    [ -f "$NEODB_SECRETS_DIR/$_f" ] || die "$EXIT_FAIL" "TLS 파일이 없습니다: $NEODB_SECRETS_DIR/$_f — 기관 인증서(내부 CA 체인 포함 PEM)와 개인 키를 먼저 둡니다(docs/INSTALL.md)"
  done
  if [ -n "$(docker ps -a -q --filter "label=com.docker.compose.project=$NEODB_PROJECT")" ]; then
    die "$EXIT_FAIL" "프로젝트 $NEODB_PROJECT가 이미 설치돼 있습니다 — 새 판 반영은 upgrade(아직 없음) 몫"
  fi
}

# ── 3) docker load → 다이제스트 대조 ─────────────────────────────────────────────
load_images() {
  LOADED=0
  while read -r _ref _cfg _man _file; do
    case "$_ref" in ''|'#'*) continue ;; esac
    say "이미지 불러오기: $_ref ($_file)"
    docker load -i "$REL_SRC/$_file" >/dev/null || die "$EXIT_FAIL" "docker load 실패: $_file"
    _id=$(docker image inspect --format '{{.Id}}' "$_ref" 2>/dev/null) || die "$EXIT_FAIL" "불러온 이미지를 찾지 못했습니다: $_ref"
    if [ "$_id" != "$_cfg" ] && [ "$_id" != "$_man" ]; then
      die "$EXIT_INTEGRITY" "다이제스트가 명세와 다릅니다: $_ref ($_id) — 기동하지 않았습니다"
    fi
    say "  다이제스트 일치: $_id"
    LOADED=$((LOADED + 1))
  done < "$REL_SRC/images/DIGESTS"
  [ "$LOADED" -gt 0 ] || die "$EXIT_INTEGRITY" '묶음에 이미지가 없습니다'
}

# ── 4) 설치 파일 · 설정 ─────────────────────────────────────────────────────────
place_release() {
  REL_DIR="$NEODB_HOME/releases/$VERSION"
  mkdir -p "$NEODB_HOME/releases" || die "$EXIT_FAIL" "설치 폴더를 만들지 못했습니다: $NEODB_HOME"
  rm -rf "$REL_DIR.tmp" && mkdir -p "$REL_DIR.tmp" || die "$EXIT_FAIL" "설치 폴더를 만들지 못했습니다: $REL_DIR"
  # 이미지 tar는 불러왔으므로 복사하지 않는다(DIGESTS만 남긴다)
  for _x in install tools db docs release-manifest.json SHA256SUMS; do
    [ -e "$REL_SRC/$_x" ] && cp -R "$REL_SRC/$_x" "$REL_DIR.tmp/"
  done
  mkdir -p "$REL_DIR.tmp/images" && cp "$REL_SRC/images/DIGESTS" "$REL_DIR.tmp/images/"
  rm -rf "$REL_DIR" && mv "$REL_DIR.tmp" "$REL_DIR" || die "$EXIT_FAIL" "설치 파일을 옮기지 못했습니다: $REL_DIR"
  ln -sfn "releases/$VERSION" "$NEODB_HOME/current" 2>/dev/null || printf '%s\n' "$VERSION" > "$NEODB_HOME/current-version"
  if [ -f "$NEODB_HOME/neodb.env" ]; then ENV_ACTION='있음 — 그대로'
  else cp "$REL_DIR/install/.env.example" "$NEODB_HOME/neodb.env" && ENV_ACTION='새로 만듦(.env.example)'
  fi
}

# ── 5) 비밀 값 — prod-secrets 방식(있는 파일은 그대로) ─────────────────────────────
prepare_secrets() {
  mkdir -p "$NEODB_SECRETS_DIR" && chmod 0700 "$NEODB_SECRETS_DIR" 2>/dev/null
  # 운영 서버에 Node가 없어도 되게 neodb/api 이미지의 node로 돌린다 — 망 없이 · 읽기 전용 루트 · 소유 바꾸기에 필요한 권한만
  SECRETS_OUT=$(docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER \
    --security-opt no-new-privileges:true --entrypoint node \
    -v "$NEODB_SECRETS_DIR:/secrets" -v "$REL_DIR/tools:/tools:ro" "neodb/api:$TAG" /tools/scripts/prod-secrets.mjs --dir /secrets --chown 2>&1) \
    || { printf '%s\n' "$SECRETS_OUT" >&2; die "$EXIT_FAIL" '비밀 파일을 준비하지 못했습니다'; }
  # TLS 파일: nginx(UID 101)만 읽게 — 소유 101 · 0400(03 §17.3)
  docker run --rm --network none --read-only --user 0:0 --cap-drop ALL --cap-add CHOWN --cap-add FOWNER --security-opt no-new-privileges:true \
    --entrypoint sh -v "$NEODB_SECRETS_DIR:/secrets" "neodb/api:$TAG" -c 'chown 101:101 /secrets/neodb-tls-cert /secrets/neodb-tls-key && chmod 0400 /secrets/neodb-tls-cert /secrets/neodb-tls-key' \
    || die "$EXIT_FAIL" 'TLS 파일 소유 · 권한을 맞추지 못했습니다'
  SECRETS_SUMMARY=$(printf '%s\n' "$SECRETS_OUT" | grep -c '새로 만듦')/$(printf '%s\n' "$SECRETS_OUT" | grep -c '^  neodb-secret-')
}

# ── 7) 준비 대기 ────────────────────────────────────────────────────────────────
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
  # 사용자 입구(HTTPS) — 호스트에서 게시 포트로. curl · wget이 없으면 건너뛰고 적는다
  _port=$(sed -n 's/^NEODB_HTTPS_PORT=\([0-9][0-9]*\).*$/\1/p' "$NEODB_HOME/neodb.env" | tail -n 1)
  _port=${_port:-443}
  if command -v curl >/dev/null 2>&1; then
    _h=$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1:$_port/api/healthz") || _h=실패
  elif command -v wget >/dev/null 2>&1; then
    if wget -q --no-check-certificate -O /dev/null "https://127.0.0.1:$_port/api/healthz" 2>/dev/null; then _h=200; else _h=실패; fi
  else _h='확인 안 함(curl · wget 없음)'
  fi
  case "$_h" in 200|확인*) ;; *) die "$EXIT_FAIL" "HTTPS 입구 https://127.0.0.1:$_port/api/healthz 실패($_h)" ;; esac
  READY_LINES="$READY_LINES
  HTTPS 입구 https://127.0.0.1:$_port/api/healthz $_h"
}

cmd_install() {
  [ $# -eq 1 ] || { usage >&2; exit "$EXIT_USAGE"; }
  verify_bundle "$1"
  preflight
  load_images
  place_release
  prepare_secrets
  say "기동: docker compose -p $NEODB_PROJECT up -d --pull never (이미지 $TAG)"
  compose up -d --pull never || die "$EXIT_FAIL" 'docker compose up 실패 — 레지스트리에서 받으려 했다면 묶음에 없는 이미지가 있는 것'
  wait_ready
  printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" install "$VERSION" >> "$NEODB_HOME/history"
  say ''
  say "설치 완료 — NeoDB $VERSION (이미지 $TAG · 프로젝트 $NEODB_PROJECT)"
  say "  묶음: 해시 $HASH_COUNT개 확인 · 서명 $SIGNATURE · 이미지 $LOADED개 불러옴(다이제스트 일치)"
  say "  설치 폴더: $REL_DIR · 설정 $NEODB_HOME/neodb.env($ENV_ACTION)"
  say "  비밀 파일: $NEODB_SECRETS_DIR — 새로 만듦/전체 $SECRETS_SUMMARY(값은 표시하지 않음)"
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
