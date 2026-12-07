역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-105.md
작업: T-P2-105 리뷰 — 범위 `068c36d...106261b`(worktree t-p2-105, e2e/scenarios/s14-dict-view.spec.ts 새 파일)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- S-14(01-task-list §2 48줄) · PERMS(packages/rules dict.view · dict.request)과 단언이 맞는지: tview · tadm = 검색 · 상세 · API 200 + 조회 전용 문구(BH-093) + 신청 버튼 DOM 없음(숨김, R-17 · F-40), tmodin = 문구 없음 · 자리 있음.
- 단언이 실제로 실패할 수 있는지(항상 참인 단언 · 빈 목록에서 통과하는 not.toBeVisible 등).
- 시험이 DB에 직접 넣는 기관 단어 1건의 정리(afterAll · 시드 복원 · 지문 비교)가 다른 시험에 새지 않는지, 고정 대기(waitForTimeout) · 순서 의존이 없는지.
- T-P2-204로 미룬 칸은 지적하지 않는다. 목업 화면 차이(저장한 검색 메뉴 등)는 103 몫 — 지적하지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record. 읽기 · git diff만(Playwright 실행 금지 — 작업자가 9/9 증거 제출).
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2105-). outcome: 막는 실패 0이면 succeeded. 보고 전송
