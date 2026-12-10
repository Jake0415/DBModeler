역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-024-review.md(리뷰 1과 조정자 판정), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-024-fix1.md, 목업 docs/ux/mockups/model.html(2701 ~ 2716)
작업: T-P3-024 재리뷰 1 — `git diff 9f1c4402..ac4df012`(수정 1만). worktree t-p3-024.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3024-01: SystemView 지금 영역 카드 엔터티 수 = 작업본 라이브 엔터티(참조 제외), 저장 전 추가 · 삭제 단위 시험, 기존 108 단위 기대 변경의 근거.
- TP3024-02: model-g6b03.spec.ts 1204 [BH-model-189] 새 선 실제 클릭 지점 확인 + 패널 ‘주문 → 쀍상품’ 단언.
- TP3024-03: model-g6b02.spec.ts 696 [BH-model-108] 카드 요약 정확 비교.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩. 04 · 05는 이미 followups.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3024-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
