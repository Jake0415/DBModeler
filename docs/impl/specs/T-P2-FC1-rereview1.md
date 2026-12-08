역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 docs/impl/reviews/T-P2-FC1-review.md, 수정 지시서 docs/impl/specs/T-P2-FC1-fix1.md
작업: T-P2-FC1 재리뷰 1 — 범위 `4bd8725...2845f67`(worktree t-p2-fc1, 브랜치 Jake0415/t-p2-fc1). **속도 규칙 1: 이전 지적(TPFC1-01 · 02 · 03)이 고쳐졌는지 + 고친 부분만** 본다. 새 지적은 치명이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패 — 그 밖은 중간 이하로 적는다.
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 01 ImportUndo: 선택마다 dryRun(alsoRemove) 다시 부름 · 다시 세는 동안 실행 막음 · 늦은 응답 버림 · 실행은 마지막 dryRun의 seq · alsoRemove로만.
- 02 flow.ts: 도메인 이름 조회 직후 pinGate로 바뀐 행 stale · 사라진 행 제외 · 살아 있는 행만 검증.
- 03 WorkPanel: 이력 목록 = 지금 ver · 취소 완료 ‘취소함’ · 탭 숫자 = 취소할 수 있는 것(목업 model.html 2440). 바꾼 기존 시험이 의미를 잃지 않았는지.
- 조정자 결정(지적하지 않음): 04 · 05는 F-666 · F-667. ‘n개 중 m개 남음’은 계약에 칸 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고쳐짐 / 아님, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPFC1-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
