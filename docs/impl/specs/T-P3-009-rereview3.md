역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-009-review.md(재리뷰 2와 조정자 판정), 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-009-fix3.md, 목업 docs/ux/mockups/dictionary.html(642 ~ 644 · 656 · 662 ~ 663 · 764 ~ 765)
작업: T-P3-009 재리뷰 3 — git diff 94a73ca9..9f9ac0f0(수정 3만). worktree t-p3-009.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 볼 것
- TP3009-R2-01 · 02가 고쳐졌는지(각각 고쳐짐 / 남음): 01 적용 범위 · 대상 시스템 병합 시 나중에 고른 값이 이김(두 순서), 02 trim한 이름이 같으면 분석 상태 · 자동 약어 유지, 실제 이름 변경은 즉시 약어 비움(R1-04 유지).
- 시험이 실제 실패를 잡는지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 범위 밖: F-1010 · F-984 · F-985.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3009-R3-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
