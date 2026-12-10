역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-106.md, 계약 packages/api-client/contract/fragments/dict-batch.openapi.json, docs/ux/07-dict-excel-roundtrip.md, 목업 docs/ux/mockups/excel-import.html(6단계 · 배너) + assets/app.js, 동작 목록 docs/impl/trace/behaviors/excel-import.json(BH-111 ~ 139)
작업: T-P3-106 리뷰 — git diff c7249b4e..e83259dc(105 병합 뒤 이 작업만). worktree t-p3-106. apps/web(엑셀 가져오기 6단계 · 이어서 작업 · 반영본 확인 · 다시 검증 · 조회 전용).
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 목업 · 계약과 다른 동작: 6단계 요약 · 막는 이유 순서 · 신청(If-Match · Idempotency-Key · token) · ?resume= · ?verify= · ?step= · 다른 탭 변경 · 사용자 바뀜 · 다시 검증 · 바구니로 보내기.
- 권한: appr.da 자기 승인 안내, 사전 신청 권한이 없으면 조회 전용, 다른 사람 묶음은 열람만.
- 시험이 실제 실패를 잡는지(가짜 서버가 계약 모양 그대로인지).
- 조정자 판단(지적하지 않음):
  - BH-123 · 124 · 131 · 132 · BH-113의 비허용 문구는 계약에 자료가 없다 → 계약 보강 followup(F-1066).
  - excel-import-page.test.ts 실패 3건(BH-028 · 032, FormData)은 105 상태에서도 같다 → 별도 확인.
  - typecheck는 main 옛 dist 환경 문제다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만. orca 명령은 쓰지 않는다.
보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 10줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
