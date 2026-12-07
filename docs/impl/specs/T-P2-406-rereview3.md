역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406-fix3.md
작업: T-P2-406 재리뷰 3 — 범위 `9f4e72d...b6bc599`(worktree t-p2-406, 브랜치 Jake0415/t-p2-406). FE L3. 수정 3부터 high.
모델 · effort: gpt-6.2-sol · high
## 범위(속도 규칙 1)
- 재리뷰 2 지적 TP2406R2-01(문서 전체 대기열 회귀)이 고쳐졌는지 + 고친 부분(attrQueue.ts 새 파일 · ModelPage · NameAssist)만. R2-02(F-476)도 같이 고쳤다 — 고쳐졌는지만.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘넘김’.
- 조정자 결정(지적하지 않음): 화면을 떠날 때 도메인을 기다리던 속성은 이름 · 물리명 · 도메인명만 반영하고 타입 · 길이는 비운 채 안내 토스트. 조회 실패 뒤 [다시 시도]를 누르지 않고 떠나면 반영하지 않음(R1-03 규칙 유지).
- 이미 넘긴 것: F-468 ~ 470 · F-474 · F-475.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2406R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
