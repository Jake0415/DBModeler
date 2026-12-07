역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-103-fix2.md
작업: T-P2-103 재리뷰 2 — 범위 `ec7c679...5595c4c`(worktree t-p2-103). 속도 규칙 1: 이전 지적 TP2103-R1-01이 고쳐졌는지 + 고친 부분(R1-02 공통표준 주소 복원 · TP2103-01 시험 보강 포함)만 본다. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고(followups)'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- R1-01: 받는 중(isFetching · 400 뒤 첫 쪽 복구)에는 표 끝 감시가 이어 받기를 부르지 않는지, fetchNextPage({ cancelRefetch: false })로 진행 중 첫 쪽 요청이 취소되지 않는지, 이 변경 때문에 정상 이어 받기가 멈추는 경우(받기 끝난 뒤 감시가 다시 걸리지 않음 등)가 없는지. 시험이 첫 쪽 응답을 늦춘 채 검증하는지.
- R1-02: StdCommonPage 같은 경로 tab · q · sel 복원이 반복 갱신 없이 동작하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2103-R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송
