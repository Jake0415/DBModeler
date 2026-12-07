역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-104.md, docs/impl/decisions/D-037-p2-dict-e2e-perf-triage.md
작업: T-P2-104 리뷰 — 범위 `git diff origin/main...HEAD`(worktree t-p2-104: e2e/behaviors/dictionary.spec.ts · e2e/perf/dict-search-perf.spec.ts · e2e/fixtures/dict-data.ts)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 시험이 목업 · BH 기대를 실제로 단언하는지(거짓 통과 — 항상 참인 단언 · 너무 넓은 선택자 · 존재만 확인), 실패한 2건(BH-049 · F-314)이 정확한 이유로 실패하는지, fixme 1건(std-common-014)의 사유.
- 불안정 요인: 고정 sleep · 경합 · 순서 의존 · 다른 시험이 남긴 데이터 의존.
- 데이터 안전: 5만 합성 적재 · 표지 행이 끝나면 지워지고 시드가 복원되는지, 지우는 질의가 합성 행만 지우는지(표지 · 범위 조건), main DB가 아닌 E2E DB에서만 도는지.
- 성능 spec: 측정 방법이 03-test-plan §3-1 · 23 §2와 비교 가능한지(데우기 · 표본 수 · DB 몫 분리), 기준 판정이 맞는지.
- 권한 사례(401 · 403 · 조회 전용)가 실제 응답 · 화면을 확인하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2104-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송.
