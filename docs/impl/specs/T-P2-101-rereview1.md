역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 1 지시서 docs/impl/specs/T-P2-101-fix1.md, 결정 docs/impl/decisions/D-030-dict-search-extra-index.md
작업: T-P2-101 재리뷰 1 — 범위 `df5974f..97b2947`(worktree t-p2-101)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1)
- 이전 지적 TP2101-01(검색 대상 열 · 여러 단어 결합 규칙 — 계획 · 계약 · rules 시험, SQL 적용은 102) · 02(적재 도중 실패 롤백 시험) · 03(실제 질의 p95 · EXPLAIN 증거)이 고쳐졌는지 + 이번에 고친 부분만(D-030 search_extra 생성 열 · 불변 함수 · 색인, 04 계약 문구 포함).
- 조정자 판정(지적하지 않음): 여러 단어 p95 13.1ms · 5만 초성 2자 20.2ms는 D-030 덧붙임 1로 막는 실패 아님(F-297, 104에서 재측정). 결과 순위 정렬 · 과거명 검색(F-298), 적재 시간 증가, F-287 ~ 289.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음 — 예: 생성 열 함수 보안(search_path · 권한) · 2자 이하에서 색인 없는 열을 보는 계획)만 막는 실패, 그 밖은 ‘후속 후보’.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show · (필요하면) npx vitest run packages/rules만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2101-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
