역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-203-fix3.md
작업: T-P2-203 재리뷰 3 — 범위 `3ca3c2c...155f0c5`(worktree t-p2-203)
모델 · effort: gpt-6.2-sol · high
## 볼 것(속도 규칙 1 — 이것만)
- R2-01: SQL 쓰기(apply.sql.ts addValues · changeSet)가 이름 · 약어 · scope · targetSystem을 computeFinals 최종값으로 쓰는지(부분 변경 칸 목록은 유지).
- 신규 중복 재검사(apply-recheck.ts)가 최종 이름 · 약어를 쓰는지.
- finalScope: 공백 · 빈 문자열 · null scope → 기본값(신규 common, 변경은 사전 원본), pickAfter도 같은 규칙.
- 함께 바뀐 곳: loadFacts 중복 후보 이름(finalNameAbbr), 도메인 데이터 타입 검사(pickAfter), apply.service codeFinal 이동 — 동작이 바뀌지 않았는지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. F-378(RulesItemCheck 연결)은 203b 몫이라 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203-R3-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
