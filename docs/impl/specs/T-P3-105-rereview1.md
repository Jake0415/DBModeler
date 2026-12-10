역할: reviewer
먼저 읽기:
- 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-105-review.md(리뷰 1과 조정자 판정)
- 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105-fix1.md
- 계약 packages/api-client/contract/fragments/dict-batch.openapi.json
- docs/ux/07-dict-excel-roundtrip.md(E3)
- 목업 docs/ux/mockups/excel-import.html + assets/app.js(BH-090 · 099 · 101 · 102 · 107 · 110)

작업: T-P3-105 재리뷰 1 — git diff 856e4607..f72d90d9(수정 1만). worktree t-p3-105. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- TP3105-01 ~ 05가 고쳐졌는지(각각 고쳐짐 / 남음):
  - 01: skipped 반영(서버 사유 표시, 건수 · 되돌리기는 반영된 행만)
  - 02: 부분 저장 시 저장된 행의 되돌리기 기록과 부분 저장 알림
  - 03: 저장을 차례로 처리, 떠날 때 저장하지 않은 입력 보존
  - 04: 실제 행 · 머리 높이로 가상화(밀도 32 · 44)
  - 05: 쪽 실패 시 [다시 시도], 범위 · 버전이 바뀌면 미리보기 무효
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음):
  - 06 ~ 08은 F-1059 ~ F-1061이다.
  - typecheck는 main 옛 dist 환경 문제다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3105-R1-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다.
- 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
