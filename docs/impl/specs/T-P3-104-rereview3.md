역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-104-review.md(재리뷰 2와 조정자 판정), 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-104-fix3.md, 계약 packages/api-client/contract/fragments/dict-batch.openapi.json(1136 — overrides를 mapHeaders에 적용)
작업: T-P3-104 재리뷰 3 — git diff 407b6bba..2082ef38(수정 3만). worktree t-p3-104.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 볼 것
- TP3104-R2-01이 고쳐졌는지(고쳐짐 / 남음): 3단계에서 다른 열을 추가로 고쳐도 미리보기와 PUT이 같은 전체 매핑(서버 확정 매핑 + 지금 고친 열 — mappingOverrides)을 써서 필수 열 매핑이 빠지지 않는지.
- 가짜 서버(dictBatchServer.ts) 변경이 계약 1136줄과 같고 시험을 느슨하게 하지 않는지.
- 시험이 실제 실패를 잡는지(두 번째 PUT 본문 단언).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): main 체크아웃 dist가 옛 계약이라 그대로 돌린 typecheck 오류 47건 · 올리기 시험 3건 — 101 · 103 병합 뒤 해소되는 환경 문제.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3104-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
