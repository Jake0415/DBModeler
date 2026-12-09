역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F31.md, 결정 D-090 · D-022(덧붙임 1)
작업: T-P2-G6F31 리뷰 — `git diff main...Jake0415/t-p2-g6f31`(커밋 a08a9bf8까지). worktree t-p2-g6f31.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점(관문 기준이 낮아지지 않았는지가 핵심)
- scripts/test-record-lib.mjs rowPhasesOf · deferralBasis에서 MS 조건을 뺀 뒤에도: 보류 근거가 원본 assign.json 값만인지, 지금 · 이전 단계 · 미배정 · 추적표 밖 · 섞인 태그 제목은 건너뜀 = 실패인지. ci-e2e-lib futureRowFixme와 판정이 갈리는 경우.
- 종류 무관으로 넓혀 생기는 새 보류 길(예: RBAC · 시나리오 행이 화면 항목 근거로 통째로 뒤 단계가 되는 경우)이 관문을 약하게 하는지.
- 바뀐 S-09 기대가 근거 있는 변경인지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TPG6F31-, 파일:줄 · 문제 · 근거 · 제안. 30줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
