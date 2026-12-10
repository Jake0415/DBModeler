역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F33.md, 결정 D-091(덧붙임 4)
작업: T-P2-G6F33 리뷰 — `git diff main...Jake0415/t-p2-g6f33`(커밋 8d2ec790까지). worktree t-p2-g6f33.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- scripts/allure-vitest-dom-safe.mjs: Node.prototype toJSON이 allure 리포터가 붙을 때(trace:test)만 설치되는지, 단언 판정 · vitest 오류 메시지 · 시험 결과에 영향이 없는지(예: 시험이 JSON.stringify(요소)를 쓰거나 toEqual 비교에 toJSON이 끼는 경우). 열거 안 됨.
- scripts/allure-vitest-reporter.mjs registerSetupFile 덮어쓰기가 allure-vitest 버전 변경에 깨지기 쉬운지 · 실패하면 조용히 빠지는지(관문이 원인 모르게 다시 멈추는지).
- apps/web/test/model-grid-page.test.ts TPG6F26-04 가짜 시계 전환이 단언을 약하게 하지 않는지 · 가짜 시계 정리(finally).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F33-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
