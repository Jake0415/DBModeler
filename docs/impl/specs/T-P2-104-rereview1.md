역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-104-fix1.md
작업: T-P2-104 재리뷰 1 — 범위 `8c5e782...8d75f30`(worktree t-p2-104: e2e 시험 3파일)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2104-01: 빈 검색 EXPLAIN이 API와 같은 트랜잭션 · 설정(read only · enable_sort off)으로 도는지.
- TP2104-02: 가상화 측정이 nextCursor 소진 · 마지막 결과(또는 시간 상한)로 진행을 판정하고 DOM 행 수를 따로 기록하는지 — 가상화 구현에서도 깨지지 않는지.
- TP2104-03: 6단어 사례의 여섯째 단어가 기대 행에 없고 서로 다른 두 단어로 확인하는지.
- 함께 고친 05(삭제 범위 · try/finally) · 06(응답 대기 먼저 등록 · 최종 요청 1회).
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2104-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
