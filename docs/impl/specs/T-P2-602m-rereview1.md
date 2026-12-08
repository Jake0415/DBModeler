역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-602m-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-602m-review.md
작업: T-P2-602m 재리뷰 1 — 범위 `96779fa...12fc7f2`(worktree t-p2-602m, 수정 1). **속도 규칙 1: 이전 지적 TP2602m-01 · 02가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01: rules submissionOf가 ref.ver를 값이 있을 때만 남기는가. ver 없는 기존 확정본 해시가 그대로인가(골든). 제출본 → docFromBase 복원에서 ver가 살아 있는가. 602m 선택 칸 전체가 submissionOf · canonicalJson를 거쳐 남는가. rules 수정이 승인 범위(submissionOf 참조 분기 + 형) 안인가.
- 02: ixValue · uksValue가 배열 형식을 먼저 검사해 잘못된 입력이면 던지고 문서를 그대로 두는가.
- 조정자 결정(지적하지 않음): 03 · 04는 F-560 · F-561.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602m-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
