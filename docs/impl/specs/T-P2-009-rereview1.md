역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-009-fix1.md
작업: T-P2-009 재리뷰 1 — 범위 `8cd78d0...193032e`(worktree t-p2-009, scripts/test/release-bundle.test.ts만 — origin/main 병합분 제외). 속도 규칙 1: TP2009-01이 고쳐졌는지 + 고친 부분(TP2009-02 정리 포함)만. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 '참고'.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 01: onStart로 실행 슬롯을 얻은 뒤 120초 구조자와 110초 단언 기준이 같은 시점에서 시작하는지(FIFO 시험 1237 · 1251줄 근처).
- 02: afterAll의 stopBash가 대기 작업을 취소하고 실행 중 bash를 자손까지(taskkill /T) 끝낸 뒤 임시 폴더를 지우는지, 다른 시험 실행을 잘못 죽이지 않는지(Windows 외 환경에서 taskkill이 없을 때 처리 포함).
금지: 파일 수정 · 커밋 · npm install · release-bundle 시험 실행 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 통과 또는 치명 n · 높음 n, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2009-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송
