역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406-fix4.md
작업: T-P2-406 재리뷰 4 — 범위 `b6bc599...08760e6`(worktree t-p2-406, 브랜치 Jake0415/t-p2-406). FE L3.
모델 · effort: gpt-6.2-sol · high
## 범위(속도 규칙 1)
- 재리뷰 3 지적 TP2406R3-01(떠날 때 부분 반영의 타입 · 길이 · 소수점 비움) · R3-02(실제로 쓴 속성만 집계)가 고쳐졌는지 + 고친 부분(write()의 clear 모드 · written/stale 반환 · 집계)만.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘넘김’.
- 이미 넘긴 것: F-468 ~ 470 · F-474 · F-475. 조정자 결정(떠날 때 이름 · 물리명 · 도메인명만 + 안내, 조회 실패 뒤 떠나면 반영 안 함)은 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2406R4-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
