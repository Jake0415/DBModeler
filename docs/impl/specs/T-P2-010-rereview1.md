역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 1 지시서 docs/impl/specs/T-P2-010-fix1.md
작업: T-P2-010 재리뷰 1 — 범위 `a8c9140..ab8f968`(worktree t-p2-010, INSTALL.md §7 · compose-prod.test.ts)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1 · 도구 작업 수정 2회까지)
- 이전 지적 TP2010-01(덤프 전 쓰기 중단 · 복원 오류 시 중단 · 확인 전 원본 보존) · 02(DB 소유자 · PUBLIC 회수 · CONNECT 권한)가 고쳐졌는지 + 이번에 고친 부분만.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)만 막는 실패, 그 밖은 ‘후속 후보’. 실제 C 클러스터 실행 검증이 없는 것은 지적하지 않는다(문서 · 정적 시험 범위, 운영 리허설은 P6 F-259).
금지: 파일 수정 · 커밋 · npm install · docker 명령 · trace:test · test:record. 읽기 · git diff · git show · (필요하면) compose-prod.test.ts vitest만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2010-R). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
