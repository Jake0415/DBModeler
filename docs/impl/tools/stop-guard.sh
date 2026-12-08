#!/bin/bash
# Stop 훅 — 조정자(main 체크아웃 D:/project/DBModeler)가 감독(sup.js) 없이 턴을 끝내지 못하게 막는다. 2026-12-08 사용자 지시(멈춤 근본 방지).
# 감독은 1분마다 $TEMP/neodb-sup.alive 를 갱신한다. 3분 안에 갱신이 없으면 block → 조정자가 감독을 띄우고 나서야 끝낼 수 있다.
# 끄기: $TEMP/neodb-sup.off 파일을 만든다(일을 완전히 마쳤을 때만).
# 조정자가 아닌 세션은 막지 않는다: Claude 데스크톱 앱 세션(사람이 점검 · 질문하는 세션) · NEODB_NO_GUARD=1 로 띄운 세션.
# 두 번째 시도라 그냥 보낼 때는 $TEMP/neodb-sup.unguarded 를 남긴다 → 외부 감시(ext-watch.js)가 기다리지 않고 조정자를 깨운다.
IN=$(cat)
[ "$CLAUDE_CODE_ENTRYPOINT" = "claude-desktop" ] && exit 0
[ "$NEODB_NO_GUARD" = "1" ] && exit 0
case "$(cygpath -m "$PWD" 2>/dev/null || pwd)" in D:/project/DBModeler|/d/project/DBModeler) ;; *) exit 0;; esac
T=$(cygpath -u "${TEMP:-/tmp}" 2>/dev/null || echo "${TEMP:-/tmp}")
[ -f "$T/neodb-sup.off" ] && exit 0
F="$T/neodb-sup.alive"
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if [ -f "$F" ] && [ $(( $(date +%s) - $(stat -c %Y "$F") )) -lt 180 ]; then exit 0; fi
  sleep 2
done
# 같은 끝내기 시도에서 이미 한 번 막았으면 무한 반복을 피하려고 경고만 남기고 보낸다
if printf '%s' "$IN" | grep -q '"stop_hook_active": *true'; then
  date +%s > "$T/neodb-sup.unguarded"
  echo '{"systemMessage":"경고: 감독(sup.js)이 돌지 않는 채 턴이 끝났습니다 — 다음 턴 시작 때 바로 띄우세요."}'; exit 0
fi
echo '{"decision":"block","reason":"감독(sup.js)이 돌고 있지 않습니다(3분 안 생존 신호 없음). 턴을 끝내기 전에 Bash 백그라운드로 `node docs/impl/tools/sup.js 30` 을 띄우세요 — 무한 대기 방지(docs/impl/02-orca-runbook.md §7-1). 일을 완전히 마쳤으면 $TEMP/neodb-sup.off 를 만드세요."}'
exit 0
