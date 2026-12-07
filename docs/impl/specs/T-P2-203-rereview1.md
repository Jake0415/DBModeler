역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-203-fix1.md
작업: T-P2-203 재리뷰 1 — 범위 `2d26f93...3177c03`(worktree t-p2-203)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2203-01: 문서 안 최종 이름+약어 중복 검사, 신규 · 이름 변경 공통 최종 키 advisory 잠금 뒤 재조회(동시 승인 하나만 반영).
- TP2203-02: 같은 문서에서 새로 참조하는 도메인 · 단어의 사용 중지 · 삭제 막음.
- TP2203-03: 잠금 순서 advisory(채번 · 최종 키 정렬) → 사전 행(수정 FOR UPDATE · 참조 FOR KEY SHARE, 종류 · id 순) → 쓰기(apply.sql lockApply 주석), 동시 승인 통합 시험이 실제로 교착 · 경합을 재현하는지.
- TP2203-04: 코드 최종 scope · targetSystem 검사 → recheck_fail(500 아님) · 이력.
- TP2203-05: 코드값 이력 before/after = 반영 전후 실제 행 전체.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
