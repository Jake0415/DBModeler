역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406r-fix2.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406r-rereview1.md
작업: T-P2-406r 재리뷰 2 — 범위 `5457acd...c6fae9e` 중 수정 2 커밋 c6fae9e(worktree t-p2-406r — 사이의 b468861은 main 7343a1f(603w) 병합 커밋, 병합으로 들어온 603w 변경은 보지 않되 충돌 해결(ModelHead · ModelPage)이 603w · 406r 기능을 모두 살렸는지는 본다). **속도 규칙 1: TP2406r-R1-01 ~ 04(및 원래 02 · 04 · 05 · 06 · 07)가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01: 사본 최신 판정 = Y.Doc update 순번(rev) — 삭제만의 변경(del 표식 제거)도 잡는지. 보관됨 + 새 편집 → 쓰기 끝날 때까지 kept 아님. 속성 입력 대기만 있어도 이동 가로채기 · 확정 · 보관. 덧붙임(순변경 0이면 낡은 사본 지움)이 편집을 잃는 경로를 만들지 않는지.
- R1-02: 비교 행 0 자동 삭제 = 사본 버전 = 서버본 버전 + 미저장 없음일 때만.
- R1-03: 재대조 때 사용자 선택 유지 · 바뀐 행만 해제 · 안내 n = 실제 해제 수.
- R1-04: guardIds(삭제 영향 관계 id)를 적용 직전 대조에 포함.
- 병합 충돌 해결: 603w 머리 버튼 · 사본 띠 · 확인 패널과 406r 작업 메뉴 · 띠 · 패널이 모두 동작하는지(오른쪽 패널 우선순위 603 확인 > 작업본 기록 > 기본).
- 조정자 결정(지적하지 않음): F-529 · F-530 · F-585 · F-590 · F-591.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r-R2-). 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
