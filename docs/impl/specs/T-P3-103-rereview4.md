역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-103-review.md(재리뷰 3), 결정 D:/project/DBModeler/docs/impl/decisions/D-101-p3-103-baseline-domain.md, 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-103-fix4.md, docs/ux/07-dict-excel-roundtrip.md(§E2)
작업: T-P3-103 재리뷰 4 — git diff 218feb4b..d44d7e1a(수정 4만). worktree t-p3-103. apps/api.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 3 치명 1)
- TP3103-R3-01: 내보내기 시각 기록과 행 조회 사이 개명이면 파일 값과 병합 기준값이 달라지고, 이름 재사용 때 다른 도메인을 가리키게 병합된다(dict-batch-ctx.ts:170).

## 볼 것
- R3-01이 D-101대로 고쳐졌는가(고쳐짐 / 남음): 파일에 쓴 바로 그 행 값으로 scope.domNames를 만들고(다시 조회 없음), 병합 기준값은 그 값만 쓰는가. 맵 없는 옛 기준본만 이력 방식인가.
- 기준본 도메인 이름 부류가 닫혔는가. 시험이 실제 실패를 잡는가. F-1079 잠금 시험이 대상 대기를 보장하는가.
- D-101 방식 자체는 조정자 결정이다 — 지적하지 않는다.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3103-R4-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
