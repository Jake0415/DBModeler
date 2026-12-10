역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F40.md, 결정 D-091(덧붙임 13)
작업: T-P2-G6F40 리뷰 — `git diff main...Jake0415/t-p2-g6f40`(커밋 3c24fed5까지). worktree t-p2-g6f40.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- e2e/fixtures/scenario-db.ts: 훅 시간 제한 180초 · afterAll 2배의 근거, afterAll이 시작 초기화를 기다린 뒤 잠금을 푸는 순서, ‘시험이 안 돌았으면 되돌림 생략’ · ‘끊긴 초기화면 한 번 다시 만들기’가 시드 상태를 확인하지 않은 채 시험을 시작하게 만들지 않는지(시드 지문 확인 · 잠금 확인 TP113-06 유지), 다음 파일이 더럽혀진 DB에서 시작할 가능성.
- 시험용 옵션(url · reset · read · timeoutMs)이 관문 실행에서 쓰일 수 없는지(환경 변수 · 기본값으로 판정이 바뀌지 않는지).
- 새 회귀 시험 e2e/fixtures/scenario-db-restart.spec.ts + restart-probe/: Playwright 설정(playwright.config.ts testDir · testMatch · 프로젝트)상 관문(trace:test)이나 기존 프로젝트에 끼어 돌지 않는지, 끼어 돈다면 공용 DB · 잠금 키를 건드리지 않는지(가짜 초기화 · 시험용 잠금 키). 추적 태그가 없는 시험이 관문 판정(meta.json)에 미치는 영향.
- 강제 실패(NEODB_E2E_FAIL_AT) 거부 등 기존 안전장치가 그대로인지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F40-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
