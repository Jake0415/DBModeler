#!/bin/sh
# neodb-web 진입 스크립트(T-P1-19 TP119-03) — 80 → 443 이동의 목적지 포트를 실제 HTTPS 게시 포트로 맞춘 뒤 nginx로 바뀐다.
# compose가 넘기는 NEODB_HTTPS_PORT(호스트에 게시한 HTTPS 포트, 기본 443)를 보고 /tmp/neodb-runtime/https-port.conf에
#   set $neodb_https_port_suffix "";        (443 — 주소에 포트를 붙이지 않는다)
#   set $neodb_https_port_suffix ":18443";  (그 밖)
# 를 쓴다. nginx.conf의 80 server가 이 조각을 include 한다. 이미지 이름: /usr/local/bin/neodb-web-entrypoint(web.Dockerfile).
# 값은 숫자(1 ~ 65535, 0으로 시작하지 않음)만 받는다 — 그 밖은 nginx 설정에 글을 넣을 수 있으므로 띄우지 않는다(종료 64).
# 읽기 전용 루트 — 쓰는 곳은 /tmp(tmpfs)뿐이다. 끝에서 exec로 nginx가 PID 1이 된다(STOPSIGNAL SIGQUIT이 nginx에 바로 간다).
set -eu

port="${NEODB_HTTPS_PORT-443}"
case "$port" in
  '' | *[!0-9]* | 0*)
    echo "neodb-web: NEODB_HTTPS_PORT가 1 ~ 65535 숫자가 아닙니다(지금 '$port') — 띄우지 않습니다" >&2
    exit 64
    ;;
esac
if [ "${#port}" -gt 5 ] || [ "$port" -gt 65535 ]; then
  echo "neodb-web: NEODB_HTTPS_PORT가 1 ~ 65535 숫자가 아닙니다(지금 '$port') — 띄우지 않습니다" >&2
  exit 64
fi

if [ "$port" = 443 ]; then suffix=''; else suffix=":$port"; fi
mkdir -p /tmp/neodb-runtime
printf 'set $neodb_https_port_suffix "%s";\n' "$suffix" > /tmp/neodb-runtime/https-port.conf

# 공식 ERD 인쇄 전용 입구(8082, T-P6-701)가 받는 출처 = neodb-net-app 서브넷(compose NEODB_NET_APP_SUBNET). IPv4 CIDR(a.b.c.d/n)만 받는다 —
# 그 밖의 값은 nginx 설정에 글을 넣을 수 있으므로 띄우지 않는다(종료 64). 값이 없으면 조각을 만들지 않는다(그 입구는 모두 403)
mkdir -p /tmp/neodb-runtime/print
# 함수 안에서 나눈다 — 위치 인자("$@" = nginx 인자)를 건드리지 않는다
is_cidr4() {
  case "$1" in
    *[!0-9./]* | */*/* | */ | /* | .* | *./* | *..* ) return 1 ;;
    */*) ;;
    *) return 1 ;;
  esac
  _bits=${1#*/}
  case "$_bits" in '' | *[!0-9]*) return 1 ;; esac
  [ "${#_bits}" -le 2 ] && [ "$_bits" -le 32 ] || return 1
  _ifs=$IFS
  IFS=.
  # shellcheck disable=SC2086
  set -- ${1%/*}
  IFS=$_ifs
  [ "$#" -eq 4 ] || return 1
  for _o in "$@"; do
    case "$_o" in '' | *[!0-9]*) return 1 ;; esac
    [ "${#_o}" -le 3 ] && [ "$_o" -le 255 ] || return 1
  done
  return 0
}
subnet="${NEODB_NET_APP_SUBNET-}"
if [ -n "$subnet" ]; then
  if ! is_cidr4 "$subnet"; then
    echo "neodb-web: NEODB_NET_APP_SUBNET이 IPv4 CIDR(a.b.c.d/n)가 아닙니다(지금 '$subnet') — 띄우지 않습니다" >&2
    exit 64
  fi
  printf 'allow %s;\n' "$subnet" > /tmp/neodb-runtime/print/allow.conf
fi

exec nginx "$@"
