# usage: wd.sh [분=40] — 심장 박동: 정해진 시간 뒤 진행 중 작업 · 열린 터미널 요약을 출력하고 끝난다(백그라운드 — 알림이 끊겨도 조정자가 깨어나 점검).
M=${1:-40}; sleep $((M*60))
RUN=${NEODB_RUN:-$(cat "$(dirname "$0")/RUN" 2>/dev/null | tr -d '\r\n ')}; RUN=${RUN:-run_aa83e9a41350}
echo "[점검 $(date +%H:%M)] 끝나지 않은 작업:"; RTK_DISABLED=1 orca orchestration task-list --run $RUN 2>&1 | grep -v "status=completed" | cut -c1-120 | head -20
