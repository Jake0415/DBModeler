역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6B05.md, 결정 docs/impl/decisions/D-069-p2-g6-boost.md(4번 — 리뷰 기준)
작업: T-P2-G6B05 리뷰 — 범위 `ab034c9...b99f0ae`(worktree t-p2-g6b05, 브랜치 Jake0415/t-p2-g6b05). P2 끝 관문 보강 시험 추가 작업.
모델 · effort: gpt-6.2-sol · medium
## 중점(D-069 4 — 막는 실패는 이것만)
- 태그만 붙고 그 행 문장의 핵심 기대를 단언하지 않는 시험(행 ID별로 대조 — 지시서 추적 ID 목록 · docs/impl/trace/behaviors/*.json · requirements.json 문장).
- 기대를 목업이 아니라 구현에서 베낀 것(목업 docs/ux/mockups + assets/app.js와 다른 기대).
- (지적하지 않음) resetScenarioBeforeAll · e2e:db:reset 스냅샷 복원은 승인된 초기화 도구다 — DB 직접 쓰기가 아니다.
- (지적하지 않음) 작업 보고 · 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(main 체크아웃 — worktree에는 없음) ‘배정 재검토’ · ‘결정’에 올린 행(다른 단계 몫 · 제외)에 시험이 없는 것.
- test.skip · test.fixme · 조건부 건너뜀 · 기대 완화(통과만 하는 단언), E2E에서 DB 직접 쓰기, 범위 밖 파일 수정.
- 그 밖(시험 구조 · 이름 · 중복 · 불안정 가능성)은 중간 · 낮음으로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6B05-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
