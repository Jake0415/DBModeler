#!/bin/sh
# neodb/backup 진입 스크립트(T-P1-15b · T-P6-703 — 인프라 03 §7 · §17.1 · §14 I-06). POSIX sh(Debian dash).
# neodb-backup 컨테이너는 늘 떠 있지 않는다 — neodb.sh backup · restore(예약은 호스트 cron · systemd 타이머)가 한 번 돌리고 끝낸다.
#   status                 (기본 — compose up 때) 키 파일 · 설정 확인 + 저장소 상태 출력. 키 파일이 없거나 권한이 틀리면 종료 78, 그 밖은 0
#   backup-db [auto|full|diff|incr]   DB 백업 — 저장소(stanza)가 없으면 만들고 → check(WAL 보관 동작 확인) → 백업(끝나면 pgBackRest가 보관 기간 지난 것 정리)
#                          auto = 일요일(NEODB_BACKUP_FULL_DOW, 1~7 · 기본 7) 전체, 다른 날 차등. 전체가 없으면 pgBackRest가 전체로 바꾼다
#   files-snapshot         파일 하루 스냅샷(UID 1000으로 — 업로드 · 산출물은 앱 UID 1000 소유 0600): rsync --link-dest(바뀌지 않은 파일은 하드 링크) + manifest(키 · 크기 · sha256)
#                          → 끝난 스냅샷만 이름(YYYYMMDDTHHMMSSZ)으로 게시 → 보관 정리(30일 + 최근 12개월 달마다 마지막 하나)
#   precheck <시점>        복원 전 확인(아무것도 바꾸지 않음): 시점 꼴 · 저장소 · 키로 열림 · 시점 이전 백업 있음
#   restore-db <시점>      DB 복원(postgres가 멈춘 상태에서 · UID 999): pgBackRest restore --delta → 기동하면 시점까지 WAL을 받아 재생하고 승격
#   restore-files <시점>   파일 복원(UID 1000): 시점 이전 마지막 스냅샷을 파일 볼륨에 rsync --delete → manifest 대조
#   check-files            표준 입력의 manifest(JSONL — DB가 가리키는 파일 키 · sha256)를 파일 볼륨과 대조
# 시점 = latest 또는 시간대가 있는 시각(2026-12-17T03:15:00Z · '2026-12-17 12:15:00+09:00'). 값(키 · 비밀번호)은 출력하지 않는다.
# 종료 코드: 0 성공 · 1 실패(복사 · 대조 실행 · manifest 생성 실패 포함) · 2 파일 스냅샷 없음(복구 확인 필요) · 3 대조로 확인된 불일치(MISSING · CHANGED · BAD — 복구 확인 필요)
#           64 사용법 · 시점 꼴 · 78 설정 오류(키 파일)
set -u

STANZA=neodb
PGDATA_DIR=${NEODB_PGDATA:-/var/lib/postgresql/18/docker}
REPO=${NEODB_BACKUP_REPO:-/var/lib/pgbackrest}
FILES=${NEODB_FILES:-/data/files}
SNAPS="$REPO/files"
STATUS="$REPO/status"
PGB=neodb-pgbackrest
EXIT_FAIL=1
EXIT_NOSNAP=2
EXIT_MISMATCH=3
EXIT_USAGE=64
EXIT_CONF=78
NL='
'

say() { printf '%s\n' "$*"; }
die() { _c=$1; shift; printf 'neodb-backup: %s\n' "$*" >&2; exit "$_c"; }
# 키 보조 실행 파일의 설정 오류(78)는 그대로 넘긴다
pgb() { "$PGB" --stanza="$STANZA" "$@"; }

# >>> target_check
# 복구 시점 인자 — latest 또는 시간대가 있는 시각(ISO-8601: 2026-12-17T03:15:00Z · '2026-12-17 12:15:00+09:00' · +0900 · +09).
# 결과: TARGET_KIND(latest | time) · TARGET_PG(pgBackRest --target 꼴 'YYYY-MM-DD HH:MM:SS+HH:MM') · TARGET_EPOCH(초 — latest면 지금).
# 시간대 없는 시각(서버 시간대에 따라 뜻이 바뀜) · 범위 밖 · 없는 날짜 · 미래(지금 = NEODB_NOW 또는 date) · 다른 글자 · 줄바꿈은 거부: 이유를 표준 오류로 · 반환 1
target_check() {
  TARGET_KIND=''
  TARGET_PG=''
  TARGET_EPOCH=''
  _tc_now=${NEODB_NOW:-$(date -u +%s)}
  if [ "$1" = latest ]; then TARGET_KIND=latest; TARGET_EPOCH=$_tc_now; return 0; fi
  _tc_bad="복구 시점 꼴이 아닙니다 — latest 또는 시간대가 있는 시각(예 2026-12-17T03:15:00Z · '2026-12-17 12:15:00+09:00')"
  case "$1" in *"$NL"*|'') echo "neodb-backup: $_tc_bad" >&2; return 1 ;; esac
  _tc=$(printf '%s\n' "$1" | sed -n 's/^\([0-9]\{4\}\)-\([0-9]\{2\}\)-\([0-9]\{2\}\)[T ]\([0-9]\{2\}\):\([0-9]\{2\}\):\([0-9]\{2\}\) \{0,1\}\(.*\)$/\1 \2 \3 \4 \5 \6 \7/p')
  [ -n "$_tc" ] || { echo "neodb-backup: $_tc_bad" >&2; return 1; }
  set -f
  # shellcheck disable=SC2086
  set -- $_tc
  set +f
  if [ $# -lt 7 ]; then echo "neodb-backup: 시점에 시간대가 없습니다(Z · +09:00 꼴) — 서버 시간대에 따라 뜻이 바뀌어 받지 않습니다" >&2; return 1; fi
  if [ $# -gt 7 ]; then echo "neodb-backup: $_tc_bad" >&2; return 1; fi
  _tc_z=$7
  case "$_tc_z" in
    Z) _tc_z=+00:00 ;;
    [+-][0-9][0-9]) _tc_z=$_tc_z:00 ;;
    [+-][0-9][0-9][0-9][0-9]) _tc_z=$(printf '%s' "$_tc_z" | sed 's/^\(...\)\(..\)$/\1:\2/') ;;
    [+-][0-9][0-9]:[0-9][0-9]) ;;
    *) echo "neodb-backup: 시점의 시간대가 꼴이 아닙니다($_tc_z) — Z · +09:00 · +0900 · +09만" >&2; return 1 ;;
  esac
  _tc_zh=$(printf '%s' "$_tc_z" | cut -c2-3 | sed 's/^0//')
  _tc_zm=$(printf '%s' "$_tc_z" | cut -c5-6 | sed 's/^0//')
  if [ "$_tc_zh" -gt 14 ] || [ "$_tc_zm" -gt 59 ]; then echo "neodb-backup: 시점의 시간대가 범위 밖입니다($_tc_z)" >&2; return 1; fi
  _tc_mo=$(printf '%s' "$2" | sed 's/^0//'); _tc_d=$(printf '%s' "$3" | sed 's/^0//')
  _tc_h=$(printf '%s' "$4" | sed 's/^0//'); _tc_mi=$(printf '%s' "$5" | sed 's/^0//'); _tc_s=$(printf '%s' "$6" | sed 's/^0//')
  if [ "$_tc_mo" -lt 1 ] || [ "$_tc_mo" -gt 12 ] || [ "$_tc_d" -lt 1 ] || [ "$_tc_d" -gt 31 ] || [ "$_tc_h" -gt 23 ] || [ "$_tc_mi" -gt 59 ] || [ "$_tc_s" -gt 59 ]; then
    echo "neodb-backup: 시점 값이 범위 밖입니다(달 1~12 · 날 1~31 · 시 0~23 · 분 · 초 0~59)" >&2; return 1
  fi
  _tc_iso="$1-$2-$3T$4:$5:$6$_tc_z"
  TARGET_EPOCH=$(date -u -d "$_tc_iso" +%s 2>/dev/null) || { echo "neodb-backup: 없는 날짜입니다($1-$2-$3) — 범위 밖" >&2; return 1; }
  # 날짜가 넘어가 바뀌지 않았는지(GNU date가 받아도 같은 날로 되돌아와야 한다 — 시간대를 더해 같은 지역 날짜)
  _tc_off=$((_tc_zh * 3600 + _tc_zm * 60))
  case "$_tc_z" in -*) _tc_off=$((0 - _tc_off)) ;; esac
  _tc_back=$(date -u -d "@$((TARGET_EPOCH + _tc_off))" +%Y-%m-%d 2>/dev/null)
  [ "$_tc_back" = "$1-$2-$3" ] || { echo "neodb-backup: 없는 날짜입니다($1-$2-$3) — 범위 밖" >&2; return 1; }
  if [ "$TARGET_EPOCH" -gt "$_tc_now" ]; then echo "neodb-backup: 시점이 미래입니다(지금보다 뒤 — 복구할 WAL이 아직 없습니다)" >&2; return 1; fi
  TARGET_PG="$1-$2-$3 $4:$5:$6$_tc_z"
  TARGET_KIND=time
  return 0
}
# <<< target_check

# >>> pick_snapshot
# 스냅샷 이름(YYYYMMDDTHHMMSSZ — 끝난 것만 이 이름이다. 작업 중은 .partial-*)의 UTC 초
snap_epoch() {
  case "$1" in [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z) ;; *) return 1 ;; esac
  date -u -d "$(printf '%s' "$1" | sed 's/^\(....\)\(..\)\(..\)T\(..\)\(..\)\(..\)Z$/\1-\2-\3T\4:\5:\6Z/')" +%s 2>/dev/null
}
# 파일 스냅샷 고르기 — $1 = 이름 목록(공백 · 줄바꿈 구분) · $2 = 기준 시각(초). 기준 이전(같음 포함) 중 가장 늦은 것을 출력, 없으면 반환 1
pick_snapshot() {
  _ps_best=''
  _ps_be=''
  for _ps in $1; do
    _ps_e=$(snap_epoch "$_ps") || continue
    [ "$_ps_e" -le "$2" ] || continue
    if [ -z "$_ps_be" ] || [ "$_ps_e" -gt "$_ps_be" ]; then _ps_best=$_ps; _ps_be=$_ps_e; fi
  done
  [ -n "$_ps_best" ] || return 1
  printf '%s\n' "$_ps_best"
}
# <<< pick_snapshot

# >>> prune_list
# 파일 스냅샷 보관 정리 대상(설계 §7 — 30일 + 월말 12개월) — $1 = 이름 목록 · $2 = 지금(초).
# 남김: 30일 안 전부 · 최근 12개월(이번 달 포함)의 달마다 가장 늦은 것 · 전체에서 가장 늦은 것(백업이 멈춰도 마지막 사본은 남긴다). 나머지 이름을 한 줄씩 출력
prune_list() {
  _pl_now_ym=$(date -u -d "@$2" +%Y%m)
  for _pl in $1; do
    _pl_e=$(snap_epoch "$_pl") || continue
    printf '%s %s\n' "$_pl" "$_pl_e"
  done | awk -v now="$2" -v nym="$_pl_now_ym" '
    { n[++k] = $1; e[$1] = $2; ym = substr($1, 1, 6); mi[$1] = substr(ym, 1, 4) * 12 + substr(ym, 5, 2) - 1
      if (!(mi[$1] in last) || $1 > last[mi[$1]]) last[mi[$1]] = $1
      if ($1 > newest) newest = $1 }
    END { nowi = substr(nym, 1, 4) * 12 + substr(nym, 5, 2) - 1
      for (i = 1; i <= k; i++) { x = n[i]; keep = 0
        if (x == newest) keep = 1
        if (now - e[x] <= 30 * 86400) keep = 1
        if (last[mi[x]] == x && nowi - mi[x] < 12) keep = 1
        if (!keep) print x } }'
}
# <<< prune_list

# >>> manifest_compare
# 16진 이름 → 경로(F-1872) — $1 = 이름 바이트의 16진(소문자 · 짝수 길이 · 00 없음). 결과는 변수 _hp(명령 치환이 끝 줄바꿈을 지우므로 표준 출력이 아님).
# 꼴이 아니면 반환 1. 바이트마다 8진 이스케이프(\ooo)로 바꿔 printf 형식으로 — % · \ 글자가 형식에 들어가지 않는다
hex_path() {
  case "$1" in ''|*[!0-9a-f]*) return 1 ;; esac
  [ $((${#1} % 2)) = 0 ] || return 1
  _hp_f=$(printf '%s\n' "$1" | awk '{ for (i = 1; i <= length($0); i += 2) { b = substr($0, i, 2); if (b == "00") exit 1
    v = (index("0123456789abcdef", substr(b, 1, 1)) - 1) * 16 + index("0123456789abcdef", substr(b, 2, 1)) - 1; printf "\\%03o", v } }') || return 1
  # shellcheck disable=SC2059 # 형식은 위에서 만든 8진 이스케이프뿐
  _hp=$(printf "${_hp_f}x") || return 1
  _hp=${_hp%x}
}
# 파일 대조 — $1 = manifest(JSONL 한 줄에 하나: {"key":"<파일 뿌리 기준 상대 경로>","bytes":<크기|null>,"sha256":"<64자>"}) · $2 = 파일 뿌리.
# 이름에 허용 글자(영문 · 숫자 · . _ / -) 밖 글자가 있으면 key 대신 {"keyhex":"<이름 바이트 16진>",…} — 결과 줄의 키는 hex:<16진>(F-1872).
# 줄마다 결과: MISSING <키>(없음 · 일반 파일 아님 · 링크) · CHANGED <키>(크기 또는 sha256 다름 — 크기 null이면 sha256만) · BAD <줄 번호>(꼴이 아님 · 뿌리 밖 경로 — 열지 않음).
# $3 = list-ok면 맞은 파일도 OK <키>로 낸다(DB 참조 대조 — 키별 판정용, TP6703-RR1-04).
# 마지막 줄 SUMMARY ok=… missing=… changed=… bad=… · 반환 0 = 모두 맞음, 1 = 모두 실제로 비교했고 하나라도 다름,
# 2 = 대조를 실행하지 못함(크기 조회 stat · 해시 sha256sum 실패 · 해시 꼴 아님 — 그 자리에서 멈추고 SUMMARY를 내지 않는다, TP6703-RR1-01)
manifest_compare() {
  _mc_ok=0; _mc_mi=0; _mc_ch=0; _mc_bd=0; _mc_ln=0
  while IFS= read -r _mc_line || [ -n "$_mc_line" ]; do
    _mc_ln=$((_mc_ln + 1))
    [ -n "$_mc_line" ] || continue
    _mc_p=$(printf '%s\n' "$_mc_line" | sed -n -e 's/^{"key":"\([A-Za-z0-9._\/-]*\)","bytes":\([0-9][0-9]*\|null\),"sha256":"\([0-9a-f]\{64\}\)"}$/\3 \2 K\1/p' \
      -e 's/^{"keyhex":"\([0-9a-f]*\)","bytes":\([0-9][0-9]*\|null\),"sha256":"\([0-9a-f]\{64\}\)"}$/\3 \2 H\1/p')
    if [ -z "$_mc_p" ]; then printf 'BAD %s\n' "$_mc_ln"; _mc_bd=$((_mc_bd + 1)); continue; fi
    _mc_sha=${_mc_p%% *}
    _mc_r=${_mc_p#* }
    _mc_by=${_mc_r%% *}
    _mc_kv=${_mc_r#* }
    case "$_mc_kv" in
      K*) _mc_key=${_mc_kv#K}; _mc_path=$_mc_key ;;
      *) _mc_key="hex:${_mc_kv#H}"
         if ! hex_path "${_mc_kv#H}"; then printf 'BAD %s\n' "$_mc_ln"; _mc_bd=$((_mc_bd + 1)); continue; fi
         _mc_path=$_hp ;;
    esac
    case "/$_mc_path/" in *//*|*/../*|*/./*) printf 'BAD %s\n' "$_mc_ln"; _mc_bd=$((_mc_bd + 1)); continue ;; esac
    _mc_f="$2/$_mc_path"
    if [ -L "$_mc_f" ] || [ ! -f "$_mc_f" ]; then printf 'MISSING %s\n' "$_mc_key"; _mc_mi=$((_mc_mi + 1)); continue; fi
    if [ "$_mc_by" != null ]; then
      _mc_sz=$(stat -c %s "$_mc_f") || { printf 'neodb-backup: 대조 실행 실패 — 크기를 읽지 못함: %s\n' "$_mc_key" >&2; return 2; }
      case "$_mc_sz" in ''|*[!0-9]*) printf 'neodb-backup: 대조 실행 실패 — 크기 꼴이 아님: %s\n' "$_mc_key" >&2; return 2 ;; esac
      if [ "$_mc_sz" != "$_mc_by" ]; then printf 'CHANGED %s\n' "$_mc_key"; _mc_ch=$((_mc_ch + 1)); continue; fi
    fi
    _mc_h=$(sha256sum < "$_mc_f") || { printf 'neodb-backup: 대조 실행 실패 — 해시 계산 실패: %s\n' "$_mc_key" >&2; return 2; }
    _mc_h=${_mc_h%% *}
    case "$_mc_h" in *[!0-9a-f]*|'') printf 'neodb-backup: 대조 실행 실패 — 해시 꼴이 아님: %s\n' "$_mc_key" >&2; return 2 ;; esac
    [ "${#_mc_h}" = 64 ] || { printf 'neodb-backup: 대조 실행 실패 — 해시 꼴이 아님: %s\n' "$_mc_key" >&2; return 2; }
    if [ "$_mc_h" != "$_mc_sha" ]; then printf 'CHANGED %s\n' "$_mc_key"; _mc_ch=$((_mc_ch + 1)); continue; fi
    [ "${3:-}" != list-ok ] || printf 'OK %s\n' "$_mc_key"
    _mc_ok=$((_mc_ok + 1))
  done < "$1"
  printf 'SUMMARY ok=%s missing=%s changed=%s bad=%s\n' "$_mc_ok" "$_mc_mi" "$_mc_ch" "$_mc_bd"
  [ $((_mc_mi + _mc_ch + _mc_bd)) -eq 0 ]
}
# <<< manifest_compare

# manifest 쓰기 — $1 = 스냅샷 data 폴더 · $2 = 출력 파일. 모든 파일을 넣는다(F-1872 · TP6703-RR2-01 — 건너뛰는 이름 없음):
# 허용 글자(영문 · 숫자 · . _ / -)만인 이름은 {"key":"…"}, 그 밖(공백 · 줄바꿈 · 한글 등)은 {"keyhex":"<이름 바이트 16진>"} — 대조(manifest_compare)가 같은 형식으로 읽는다.
# 이름은 NUL 구분(find -print0)으로 받아 16진 바이트(od)로 바꾼 뒤 한 줄에 하나로 — 이름 속 줄바꿈 · 공백이 목록을 깨지 않는다.
# 완성될 때만 $2가 생긴다(TP6703-03): 임시 파일에 쓰고 → 열거 · 가공 · 크기 · 해시 · 쓰기 단계마다 종료 코드 확인 → 실제 행 수 = 원본 파일 수(따로 센 값) 검증 → 원자적 이름 바꾸기.
# 하나라도 실패하면 임시 파일을 지우고 이유를 표준 오류로 · 반환 1($2 없음 — 호출자는 게시 · 보관 정리를 하지 않는다)
write_manifest() {
  _wm_fail() { rm -f "$2.list" "$2.list0" "$2.list.x" "$2.list.p" "$2.list.s" "$2.tmp"; printf 'neodb-backup: manifest를 만들지 못했습니다 — %s\n' "$1" >&2; return 1; }
  # 원본 파일 수 — 목록 가공과 따로 센다(파일마다 점 하나 — 이름에 줄바꿈이 있어도 하나로 셈, TP6703-RR1-02)
  _wm_dots=$(cd "$1" && find . -type f -printf .) || { _wm_fail "파일 수 세기(find) 실패" "$2"; return 1; }
  case "$_wm_dots" in *[!.]*) _wm_fail "파일 수 세기 결과가 꼴이 아님" "$2"; return 1 ;; esac
  _wm_n=${#_wm_dots}
  # 열거(NUL 구분) → 16진 바이트(od) → 가공(이름마다 한 줄: K <이름> | H <16진>, 앞 ./ 떼기) → 정렬: 파이프 없이 단계마다 종료 상태를 본다
  ( cd "$1" && find . -type f -print0 ) > "$2.list0" || { _wm_fail "파일 열거(find) 실패" "$2"; return 1; }
  od -An -v -tx1 "$2.list0" > "$2.list.x" || { _wm_fail "목록 읽기(od) 실패" "$2"; return 1; }
  # 허용 글자: 0-9(30-39) · A-Z(41-5a) · a-z(61-7a) · -(2d) · .(2e) · /(2f) · _(5f). 00으로 끝나지 않은 마지막 조각(잘린 목록)은 X 줄 → 아래에서 실패
  awk 'BEGIN { for (i = 32; i < 127; i++) ch[sprintf("%02x", i)] = sprintf("%c", i) }
    function emit() { if (substr(cur, 1, 4) == "2e2f") cur = substr(cur, 5); else { print "X"; cur = ""; return }
      if (cur == "") { print "X"; return }
      safe = 1; s = ""
      for (j = 1; j <= length(cur); j += 2) { b = substr(cur, j, 2)
        if (!((b >= "30" && b <= "39") || (b >= "41" && b <= "5a") || (b >= "61" && b <= "7a") || b == "2d" || b == "2e" || b == "2f" || b == "5f")) { safe = 0; break }
        s = s ch[b] }
      if (safe) print "K " s; else print "H " cur
      cur = "" }
    { for (i = 1; i <= NF; i++) { if ($i == "00") emit(); else cur = cur $i } }
    END { if (cur != "") print "X" }' "$2.list.x" > "$2.list.p" || { _wm_fail "목록 가공(awk) 실패" "$2"; return 1; }
  rm -f "$2.list0" "$2.list.x"
  LC_ALL=C sort "$2.list.p" > "$2.list.s" || { _wm_fail "목록 정렬 실패" "$2"; return 1; }
  rm -f "$2.list.p"
  mv "$2.list.s" "$2.list" || { _wm_fail "목록 이름 바꾸기 실패" "$2"; return 1; }
  _wm_ln=$(grep -c '' "$2.list") || [ "$?" = 1 ] || { _wm_fail "목록 행 수를 읽지 못함" "$2"; return 1; }
  [ "${_wm_ln:-0}" = "$_wm_n" ] || { _wm_fail "가공한 목록 ${_wm_ln:-0}줄 ≠ 원본 파일 ${_wm_n}개" "$2"; return 1; }
  : > "$2.tmp" || { _wm_fail "임시 파일을 만들지 못함" "$2"; return 1; }
  while IFS= read -r _wm_l; do
    case "$_wm_l" in
      'K '?*) _wm_k=${_wm_l#K }; _wm_p=$_wm_k; _wm_field=key ;;
      'H '?*) _wm_k=${_wm_l#H }; hex_path "$_wm_k" || { _wm_fail "목록 줄 꼴이 아님(16진 이름): $_wm_k" "$2"; return 1; }; _wm_p=$_hp; _wm_field=keyhex ;;
      *) _wm_fail "목록 줄 꼴이 아님(잘린 목록): $_wm_l" "$2"; return 1 ;;
    esac
    _wm_b=$(stat -c %s "$1/$_wm_p") || { _wm_fail "크기를 읽지 못함: $_wm_k" "$2"; return 1; }
    _wm_h=$(sha256sum < "$1/$_wm_p") || { _wm_fail "해시 계산 실패: $_wm_k" "$2"; return 1; }
    _wm_h=${_wm_h%% *}
    case "$_wm_h" in *[!0-9a-f]*|'') _wm_fail "해시 꼴이 아님: $_wm_k" "$2"; return 1 ;; esac
    [ "${#_wm_h}" = 64 ] || { _wm_fail "해시 꼴이 아님: $_wm_k" "$2"; return 1; }
    printf '{"%s":"%s","bytes":%s,"sha256":"%s"}\n' "$_wm_field" "$_wm_k" "$_wm_b" "$_wm_h" >> "$2.tmp" || { _wm_fail "쓰기 실패: $_wm_k" "$2"; return 1; }
  done < "$2.list"
  # 게시 조건: 실제로 쓴 행 수 = 원본 파일 수(건너뛴 수를 더하지 않는다 — TP6703-RR2-01). 다르면 게시 · 보관 정리 전에 실패
  _wm_rows=$(grep -c '' "$2.tmp") || [ "$?" = 1 ] || { _wm_fail "manifest 행 수를 읽지 못함" "$2"; return 1; }
  [ "${_wm_rows:-0}" = "$_wm_n" ] || { _wm_fail "manifest 행 수 ${_wm_rows:-0} ≠ 원본 파일 ${_wm_n}개" "$2"; return 1; }
  rm -f "$2.list"
  mv "$2.tmp" "$2" || { _wm_fail "이름 바꾸기 실패" "$2"; return 1; }
  return 0
}
snap_names() { ls -1 "$SNAPS" 2>/dev/null | grep -E '^[0-9]{8}T[0-9]{6}Z$' | LC_ALL=C sort; }

# WAL 보관 지연(초) · 마지막 보관 WAL · 실패 수 — 소켓으로 postgres(OS 사용자 999 = peer)
archiver_line() {
  psql -h /var/run/postgresql -U postgres -d neodb -XAtq -F ' ' -c "SELECT coalesce(extract(epoch FROM now() - last_archived_time)::bigint, -1), coalesce(last_archived_wal, '-'), failed_count FROM pg_stat_archiver" 2>/dev/null
}

cmd_status() {
  say "neodb-backup: $(pgbackrest version 2>/dev/null || echo 'pgBackRest 없음') · $(rsync --version 2>/dev/null | head -n 1 | awk '{print $1, $3}')"
  _out=$(pgb info 2>&1)
  _rc=$?
  [ "$_rc" != "$EXIT_CONF" ] || { printf '%s\n' "$_out" >&2; exit "$EXIT_CONF"; }
  printf '%s\n' "$_out" | sed 's/^/  /'
  case "$_out" in *'missing stanza path'*|*'no valid backups'*) say '  저장소에 아직 백업이 없습니다 — neodb.sh backup(첫 실행이 저장소를 만든다)' ;; esac
  [ ! -f "$STATUS/last-backup" ] || sed 's/^/  마지막 DB 백업: /' "$STATUS/last-backup"
  _last=$(snap_names | tail -n 1)
  say "  마지막 파일 스냅샷: ${_last:-없음}"
  exit 0
}

cmd_backup_db() {
  _type=${1:-auto}
  case "$_type" in
    auto) if [ "$(date -u +%u)" = "${NEODB_BACKUP_FULL_DOW:-7}" ]; then _type=full; else _type=diff; fi ;;
    full|diff|incr) ;;
    *) die "$EXIT_USAGE" "백업 종류는 auto · full · diff · incr — 지금 $_type" ;;
  esac
  [ -d "$REPO/pg" ] && [ -w "$REPO/pg" ] || die "$EXIT_FAIL" "저장소 폴더($REPO/pg)가 없거나 쓸 수 없습니다(UID 999 소유여야 한다 — docs/INSTALL.md §8)"
  _t0=$(date -u +%s)
  # 저장소(stanza) — 이미 있고 이 DB와 맞으면 그대로 통과, 다른 DB의 저장소면 실패(덮지 않음)
  pgb stanza-create || die $? '저장소(stanza)를 만들지 못했거나 이 DB와 맞지 않습니다 — 다른 DB의 백업 저장소를 가리키는지 확인합니다'
  # WAL 보관(archive_command)이 실제로 되는지 — WAL을 하나 넘기고 저장소에 들어올 때까지 기다린다
  pgb check || die $? 'WAL 보관 확인(check)이 실패했습니다 — postgres의 archive_command · 저장소 키를 확인합니다(postgres 로그)'
  say "DB 백업 시작: $_type"
  pgb --type="$_type" backup || die $? "DB 백업($_type)이 실패했습니다"
  _t1=$(date -u +%s)
  _info=$(pgb info 2>/dev/null)
  _label=$(printf '%s\n' "$_info" | grep -E '^ +(full|diff|incr) backup: ' | tail -n 1 | sed 's/^ *//')
  _arch=$(archiver_line)
  mkdir -p "$STATUS" 2>/dev/null
  printf '%s %s %s초 · %s · WAL 보관 지연 %s초(마지막 %s · 실패 %s)\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$_type" "$((_t1 - _t0))" "${_label:-?}" \
    "$(printf '%s' "$_arch" | awk '{print $1}')" "$(printf '%s' "$_arch" | awk '{print $2}')" "$(printf '%s' "$_arch" | awk '{print $3}')" > "$STATUS/last-backup.new" \
    && mv "$STATUS/last-backup.new" "$STATUS/last-backup"
  say "DB 백업 끝: ${_label:-?} · $((_t1 - _t0))초"
  printf '%s\n' "$_info" | sed 's/^/  /'
}

cmd_files_snapshot() {
  [ -d "$FILES" ] || die "$EXIT_FAIL" "파일 폴더($FILES)가 없습니다"
  [ -d "$SNAPS" ] && [ -w "$SNAPS" ] || die "$EXIT_FAIL" "파일 스냅샷 폴더($SNAPS)가 없거나 이 UID($(id -u))가 쓸 수 없습니다(UID 1000 소유여야 한다 — docs/INSTALL.md §8)"
  _ts=$(date -u +%Y%m%dT%H%M%SZ)
  _t0=$(date -u +%s)
  _prev=$(snap_names | tail -n 1)
  # 끊긴 이전 작업의 흔적(.partial-*)만 치운다 — 이름이 그 꼴인 것만
  for _x in "$SNAPS"/.partial-*; do [ ! -e "$_x" ] || rm -rf "$_x"; done
  _part="$SNAPS/.partial-$_ts"
  mkdir "$_part" || die "$EXIT_FAIL" "스냅샷 작업 폴더를 만들지 못했습니다: $_part"
  # 업로드 받는 중 임시 파일(tmp/)은 넣지 않는다. 바뀌지 않은 파일은 앞 스냅샷과 하드 링크(공간 절약)
  if [ -n "$_prev" ]; then
    rsync -a --delete --exclude=/tmp/ --link-dest="$SNAPS/$_prev/data" "$FILES/" "$_part/data/" || die "$EXIT_FAIL" '파일 스냅샷(rsync)이 실패했습니다'
  else
    rsync -a --delete --exclude=/tmp/ "$FILES/" "$_part/data/" || die "$EXIT_FAIL" '파일 스냅샷(rsync)이 실패했습니다'
  fi
  # manifest가 완성 · 검증된 경우에만 게시 · 보관 정리(TP6703-03) — 실패면 작업 폴더를 치우고 게시 · 정리 없이 종료 1
  write_manifest "$_part/data" "$_part/manifest.jsonl" || { rm -rf "$_part"; die "$EXIT_FAIL" "manifest 생성 실패 — 스냅샷을 게시하지 않았고 보관 정리도 하지 않았습니다(앞 스냅샷 ${_prev:-없음} 그대로)"; }
  mv "$_part" "$SNAPS/$_ts" || die "$EXIT_FAIL" "스냅샷을 게시하지 못했습니다: $SNAPS/$_ts"
  _n=$(grep -c . "$SNAPS/$_ts/manifest.jsonl")
  _bytes=$(awk -F'"bytes":' '{ split($2, a, ","); s += a[1] } END { printf "%d", s }' "$SNAPS/$_ts/manifest.jsonl")
  _gone=0
  for _x in $(prune_list "$(snap_names)" "$(date -u +%s)"); do rm -rf "${SNAPS:?}/$_x" && _gone=$((_gone + 1)); done
  say "파일 스냅샷 끝: $_ts · 파일 $_n개 · ${_bytes}바이트 · $(( $(date -u +%s) - _t0 ))초 · 앞 스냅샷 ${_prev:-없음}(바뀌지 않은 파일은 하드 링크) · 보관 정리 $_gone개"
}

cmd_precheck() {
  target_check "${1:-}" || exit "$EXIT_USAGE"
  _out=$(pgb info 2>&1)
  _rc=$?
  [ "$_rc" != "$EXIT_CONF" ] || { printf '%s\n' "$_out" >&2; exit "$EXIT_CONF"; }
  printf '%s\n' "$_out" | sed 's/^/  /'
  case "$_out" in
    *'status: ok'*) ;;
    *cipher*|*decrypt*|*'unable to'*) die "$EXIT_FAIL" '저장소를 열지 못했습니다 — 복호화 키(neodb-secret-backup-cipher)가 이 저장소의 키인지 확인합니다(기관 보관 키를 비밀 폴더에)' ;;
    *) die "$EXIT_FAIL" '복원할 백업이 저장소에 없습니다(status가 ok가 아님) — 백업 저장소를 이 서버의 저장소 볼륨에 붙였는지 확인합니다' ;;
  esac
  # 시점 이전에 끝난 백업이 하나는 있어야 한다(pgBackRest가 시점 이전 백업을 고른다)
  _first=$(pgb info --output=json 2>/dev/null | grep -o '"timestamp":{"start":[0-9]*,"stop":[0-9]*}' | sed 's/.*"stop":\([0-9]*\)}/\1/' | sort -n | head -n 1)
  [ -n "$_first" ] || die "$EXIT_FAIL" '백업 목록을 읽지 못했습니다'
  if [ "$TARGET_KIND" = time ] && [ "$_first" -gt "$TARGET_EPOCH" ]; then
    die "$EXIT_FAIL" "시점($TARGET_PG)보다 앞서 끝난 백업이 없습니다(가장 이른 백업 끝 $(date -u -d "@$_first" +%Y-%m-%dT%H:%M:%SZ))"
  fi
  _snap=$(pick_snapshot "$(snap_names)" "$TARGET_EPOCH") || _snap=''
  say "PRECHECK ok 시점=${TARGET_PG:-latest} 파일스냅샷=${_snap:-없음}"
}

cmd_restore_db() {
  target_check "${1:-}" || exit "$EXIT_USAGE"
  [ ! -f "$PGDATA_DIR/postmaster.pid" ] || die "$EXIT_FAIL" "postgres가 멈추지 않았습니다($PGDATA_DIR/postmaster.pid) — 복원하지 않았습니다"
  mkdir -p "$PGDATA_DIR" && chmod 0700 "$PGDATA_DIR" || die "$EXIT_FAIL" "데이터 폴더를 준비하지 못했습니다: $PGDATA_DIR"
  # 기동한 postgres가 저장소에서 WAL을 받을 명령 — 이미지의 키 보조 실행 파일(키는 그 컨테이너의 비밀 파일에서)
  _rc="restore_command=$PGB --stanza=$STANZA archive-get %f \"%p\""
  _t0=$(date -u +%s)
  if [ "$TARGET_KIND" = latest ]; then
    pgb --delta --recovery-option="$_rc" restore || die $? 'DB 복원(pgBackRest restore)이 실패했습니다'
  else
    pgb --delta --type=time --target="$TARGET_PG" --target-action=promote --recovery-option="$_rc" restore || die $? 'DB 복원(pgBackRest restore)이 실패했습니다'
  fi
  say "RESTORE_DB ok 시점=${TARGET_PG:-latest} $(( $(date -u +%s) - _t0 ))초"
}

cmd_restore_files() {
  target_check "${1:-}" || exit "$EXIT_USAGE"
  [ -d "$FILES" ] && [ -w "$FILES" ] || die "$EXIT_FAIL" "파일 폴더($FILES)가 없거나 쓸 수 없습니다"
  _snap=$(pick_snapshot "$(snap_names)" "$TARGET_EPOCH") || { say "RESTORE_FILES none — 시점 이전 파일 스냅샷이 없습니다(파일은 복구 확인 필요)"; exit "$EXIT_NOSNAP"; }
  # 대조할 manifest가 없으면 복사 전에 멈춘다(대조를 실행할 수 없는 복원을 ‘맞음’으로 넘기지 않음 — TP6703-02)
  [ -f "$SNAPS/$_snap/manifest.jsonl" ] && [ -r "$SNAPS/$_snap/manifest.jsonl" ] || die "$EXIT_FAIL" "스냅샷 $_snap의 manifest가 없거나 읽을 수 없습니다 — 복원하지 않았습니다"
  _t0=$(date -u +%s)
  rsync -a --delete --exclude=/tmp/ "$SNAPS/$_snap/data/" "$FILES/" || die "$EXIT_FAIL" "파일 복원(rsync)이 실패했습니다: $_snap"
  say "RESTORE_FILES $_snap $(( $(date -u +%s) - _t0 ))초 — manifest 대조:"
  # 0 = 맞음 · 1 = 모두 비교했고 다름(3 — 확인된 불일치) · 그 밖(대조 실행 실패) = 1(호출부는 기동 전에 멈춤 — TP6703-RR1-01)
  manifest_compare "$SNAPS/$_snap/manifest.jsonl" "$FILES"
  compare_exit $?
}

# manifest_compare 반환 → 종료 코드: 0 → 0 · 1(확인된 불일치) → 3 · 그 밖(실행 실패) → 1
compare_exit() {
  case "$1" in
    0) exit 0 ;;
    1) exit "$EXIT_MISMATCH" ;;
    *) die "$EXIT_FAIL" '파일 대조를 실행하지 못했습니다(크기 · 해시 읽기 실패) — 불일치로 보지 않고 실패로 멈춥니다' ;;
  esac
}

cmd_check_files() {
  _in=$(mktemp) || die "$EXIT_FAIL" '임시 파일을 만들지 못했습니다'
  cat > "$_in" || { rm -f "$_in"; die "$EXIT_FAIL" '대조 목록(표준 입력)을 읽지 못했습니다'; }
  manifest_compare "$_in" "$FILES" list-ok
  _r=$?
  rm -f "$_in"
  compare_exit "$_r"
}

cmd=${1:-status}
[ $# -gt 0 ] && shift
case "$cmd" in
  status) cmd_status ;;
  backup-db) cmd_backup_db "$@" ;;
  files-snapshot) cmd_files_snapshot ;;
  precheck) cmd_precheck "$@" ;;
  restore-db) cmd_restore_db "$@" ;;
  restore-files) cmd_restore_files "$@" ;;
  check-files) cmd_check_files ;;
  *) die "$EXIT_USAGE" "명령: status | backup-db [auto|full|diff|incr] | files-snapshot | precheck <시점> | restore-db <시점> | restore-files <시점> | check-files" ;;
esac
