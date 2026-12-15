# usage: rv.sh <worktree> <title> <spec> [effort] [tag]
# RV_MODEL: 리뷰 모델(기본 gpt-6.2-sol). 재리뷰 3회차부터 RV_MODEL=gpt-6.3-astra (2026-12-15 사용자 지시, D-166).
# Codex 리뷰어를 띄우고 **보고가 나올 때까지 기다린 뒤** 결과 요약을 출력하고 끝난다(백그라운드 실행 권장 — 끝나면 조정자가 깨어남).
# 2026-12-08: codex read-only 샌드박스는 orca brief · worker_done이 EPERM → 완료 알림이 오지 않아 무한 대기가 생겼다. 그래서
#   ① 지시 원문을 터미널로 직접 보내고 ② codex 세션 기록(~/.codex/sessions)에서 최종 보고를 감시해 ③ 찾으면 터미널을 닫고 작업을 completed로 바꾼다.
S=$(cygpath -m "${RV_TMP:-$TEMP}"); DIR=$(cygpath -m "$(cd "$(dirname "$0")" && pwd)")
E=${4:-medium}; TAG=${5:-$(basename "$3" .md | sed 's/^T-P2-//; s/-\(re\)\?review[0-9]*$//')}
MAXMIN=${RV_MAXMIN:-90}
START=$(node -e "console.log(Date.now())")
RTK_DISABLED=1 orca terminal create --worktree "path:C:/Users/ysh/orca/workspaces/DBModeler/$1" --title "$2" --command "codex -s read-only -a never -c windows.sandbox=unelevated -m ${RV_MODEL:-gpt-6.2-sol} -c model_reasoning_effort=$E" --json > $S/tc_$1.json
H=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$S/tc_$1.json','utf8')).result.terminal.handle)")
RTK_DISABLED=1 orca terminal wait --terminal $H --for tui-idle --timeout-ms 60000 --json >/dev/null 2>&1
RUN=${NEODB_RUN:-$(cat "$(dirname "$0")/RUN" 2>/dev/null | tr -d '\r\n ')}; RUN=${RUN:-run_aa83e9a41350}
RTK_DISABLED=1 orca orchestration task-create --run $RUN --spec-file "$3" --json > $S/t_$1.json
T=$(node -e "const r=JSON.parse(require('fs').readFileSync('$S/t_$1.json','utf8'));const x=r.result||r;console.log(x.id||x.taskId||(x.task||{}).id)")
D=$(RTK_DISABLED=1 orca orchestration worker-start --run $RUN --task $T --terminal $H --json 2>&1 | grep -o '"dispatchId":"[^"]*"' | cut -d'"' -f4)
echo "$1 tag=$TAG H=$H T=$T D=$D"
if [ -z "$H" ] || [ -z "$T" ] || [ -z "$D" ]; then echo "시작 실패 — H=$H T=$T D=$D (조용히 기다리지 않고 바로 끝냄)"; [ -n "$H" ] && RTK_DISABLED=1 orca terminal close --terminal $H >/dev/null 2>&1; exit 4; fi
RTK_DISABLED=1 orca terminal wait --terminal $H --for tui-idle --timeout-ms 120000 --json >/dev/null 2>&1
MSG="Orca 연결(orca 명령)은 쓰지 않는다 — 권한 오류가 나도 무시하고 아래 지시대로 진행한다. 지시(파일 $3 와 같음): $(tr '\n' ' ' < "$3") 보고는 이 대화에 텍스트로 남긴다. 보고 첫 줄은 반드시 '치명 n · 높음 n · 중간 n · 낮음 n'(지적 없으면 '치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과')."
RTK_DISABLED=1 orca terminal send --terminal $H --text "$MSG" --enter >/dev/null 2>&1
# 전달 확인: 3분 안에 화면에 작업 중 표시가 없으면 한 번 다시 보내고, 그래도 없으면 실패로 끝낸다(조용히 기다리지 않음)
ok=0; for k in 1 2; do for j in $(seq 1 18); do sleep 10; if RTK_DISABLED=1 orca terminal read --terminal $H --screen 2>&1 | grep -q "Working (\|esc to interrupt\|Ran [0-9]* command"; then ok=1; break 2; fi; done; [ $k = 1 ] && RTK_DISABLED=1 orca terminal send --terminal $H --text "$MSG" --enter >/dev/null 2>&1; done
if [ $ok = 0 ]; then echo "전달 실패 — 리뷰어 $H 가 6분 안에 작업을 시작하지 않음(조정자 확인 필요, 터미널 닫지 않음)"; exit 5; fi
echo "전달 확인 — 리뷰어 작업 시작"
# 감시: 1분마다 보고 확인, 최대 MAXMIN분
for i in $(seq 1 $MAXMIN); do
  sleep 60
  if node "$DIR/rvx.js" "$TEMP" --since $START "$TAG" > $S/rvx_$TAG.log 2>&1; then
    cat $S/rvx_$TAG.log; sleep 20; node "$DIR/rvx.js" "$TEMP" --since $START "$TAG" >/dev/null 2>&1   # 마지막 글자까지 다시 읽기
    RTK_DISABLED=1 orca terminal close --terminal $H >/dev/null 2>&1
    RTK_DISABLED=1 orca orchestration task-update --id $T --status completed >/dev/null 2>&1
    echo "리뷰 끝($i분) — 터미널 닫음 · 작업 completed"; exit 0
  fi
  if RTK_DISABLED=1 orca terminal read --terminal $H --limit 1 2>&1 | grep -q "status: exited"; then echo "리뷰 터미널이 보고 없이 종료됨($i분) — 조정자 확인 필요"; exit 2; fi
done
echo "시간 초과($MAXMIN분) — 보고 없음. 터미널 $H 확인 필요(닫지 않음)"; exit 3
