역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-404-fix1.md, 결정 docs/impl/decisions/D-034-idempotency-common-and-catalog-order.md
작업: T-P2-404 재리뷰 1 — 범위 `c44a101...e70b560`(worktree t-p2-404 — origin/main 병합분 제외, catalog 변경만). 속도 규칙 1: TP2404-02 · 03이 고쳐졌는지 + 고친 부분(F-331 빈 owner 400 포함)만. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 02: 쓰기 5곳 모두 ① 업무 잠금(권고 잠금 · 대상 행 FOR UPDATE) ② 실행자 사용자 행 FOR SHARE + 새 문장으로 세션 rev · 권한 · 범위 재검사 ③ 쓰기 순서인지, 영역 수정은 잠근 행의 소속 시스템으로 재검사하는지, 교착(잠금 순서 뒤바뀜) 위험이 없는지, 경합 시험이 실제로 잠금 대기를 확인한 뒤 회수를 커밋하는지.
- 03: 조각 정렬 · cursor 설명 문구만 바뀌었는지(모양 변경 없음), 생성물 · 앱 복사본 일치, 쪽 경계 시험.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2404-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
