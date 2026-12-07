역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-202b-fix1.md
작업: T-P2-202b 재리뷰 1 — 범위 `e50f0f6...33a7c7f`(worktree t-p2-202b)
모델 · effort: gpt-6.2-sol · medium
## 볼 것(속도 규칙 1 — 이것만)
- TP2202b-01: 결재 중 신규 단어가 분해 입력에 들어가는지(이름 일치 조건과 분리), F-362 종류 조건은 이름 충돌 · 문서 번호 선택에만, 열람 판정(canUserSeeDoc) · docId 제외 유지. 결재 중 단어를 포함한 용어 = 경고 · blocking false · 신청 201.
- TP2202b-02: FORBIDDEN_STALE_PERMISSION 시험이 실제로 서비스 재검사 분기를 검증하는지(가드를 지난 실행자 · DB 권한 회수 · 판정 없음).
- 덧붙임: F-362 통합 시험의 다른 종류 항목을 코드로 바꾼 것이 시험 의도를 약하게 하지 않았는지.
- 이번 수정이 만든 회귀(높음 이상)만 새 지적. 그 밖은 ‘followups 후보’. TP2202b-03은 F-381.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2202b-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
