역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F32.md, 결정 D-091
작업: T-P2-G6F32 리뷰 — `git diff main...Jake0415/t-p2-g6f32`(커밋 732e1545까지). worktree t-p2-g6f32.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- vitest.config.ts · scripts/vitest-run-limits.mjs: 동시 상한 · 시간 제한이 G1 · G4 · trace:test 모두에 같게 적용되는지. 통합 설정(vitest.integration.config.ts)에 의도치 않게 번지거나 빠지는지.
- trace-test.mjs: 판정(러너 종료 코드 · 실패 · 건너뜀 0)이 그대로인지, meta.json 새 키 vitestLimits가 기존 판정 · 읽는 곳(trace:check 등)을 깨지 않는지.
- scan-images.test.ts TP118B-07만 60초 — 근거(자식 프로세스 25번, 단독 7.1초)가 타당한지, 실제 결함을 가리는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F32-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
