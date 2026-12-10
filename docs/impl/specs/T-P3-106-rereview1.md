역할: reviewer
먼저 읽기:
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-106.md
- 계약 packages/api-client/contract/fragments/dict-batch.openapi.json
- 목업 docs/ux/mockups/excel-import.html(500 ~ 510 · 919 ~ 962) + assets/app.js(BH-excel-import-122 · 125 · 126 · 134 · 136 · 137)
- apps/web/src/pages/dictionary/request/values.ts

작업: T-P3-106 재리뷰 1 — git diff d100cd9f..998104c2(수정 1만. 105 병합분은 보지 않는다). worktree t-p3-106. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 이전 지적(리뷰 1 높음)
- TP3106-01: ?step=5가 1단계로 열리고, 파일을 고르면 실제 묶음이 저장된다(BH-134).
- TP3106-02: 반영 완료 묶음을 ?verify=로 열어도 반영본(files/applied)을 내려받을 수 없다.
- TP3106-03: 새 업로드에서 기준 변경 409를 받아도 [다시 검증]이 없고, [새로고침]은 묶음 ID가 없는 주소를 연다(BH-122 · 136 · 137).
- TP3106-04: 기존 코드 그룹 변경이 빈 chg로 담기고, 신규 그룹의 코드값 · 순번이 바구니 신청 본문에서 빠진다(DX-16, values.ts:110).
- TP3106-05: 5단계 저장 충돌을 일반 오류로 처리해 다른 탭 변경 · 사용자 바뀜 안내와 저장 상태가 갱신되지 않는다(BH-125 · 126).

## 볼 것
- 위 01 ~ 05가 고쳐졌는가(각각 고쳐짐 / 남음).
- 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음):
  - 중간 06 · 07은 F-1072 · F-1073이다.
  - 계약 자료가 없는 BH-123 · 124 · 131 · 132는 F-1066이다.
  - outputs typecheck 2건은 main 옛 dist 문제다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-R1-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다.
- 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
