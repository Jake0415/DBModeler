역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-602s-fix1.md, 결정 docs/impl/decisions/D-057-p2-602s-review-scope.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-602s-review.md
작업: T-P2-602s 재리뷰 1 — 범위 `09532f6...d7e87d4`(worktree t-p2-602s, 수정 1 — 계약 담당이 packages/rules · model-doc · domain과 602s의 apps/api · apps/worker를 함께 고침, D-057). **속도 규칙 1: TP2602s-01 ~ 05가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 01 req 연결 = 사전 신청(type dict) 문서 + 같은 이름 · 종류 추가 항목일 때만, API · worker가 문서 items를 같은 규칙으로 읽는지. 잘못된 연결 → 신청 422 · 승인 재검사 409.
- 02 ex = exReason.trim() 있을 때만. 03 ok = 같은 이름의 살아 있는 term(문서 term이 있으면 그 id)일 때만, API · worker 같은 규칙.
- 04 전역 고유 검사: 속성 id가 두 엔터티 이상이면 그 id 칸을 extra에서 빼고 이름으로 판정 — 표시가 다른 엔터티로 새지 않는지, 이 처리로 표준 차단이 풀리는 경로(표시 없는 속성이 통과)는 없는지.
- 05 JUDGE_RULES_VER=2 · 판 1 fresh 투영 재구축 DB 단언.
- 회귀: 표시 없는 기존 문서의 판정 · 정규화 해시 · ddl 결과가 바뀌지 않는지(ddl.ts가 같은 DdlExtra를 쓰므로).
- 조정자 결정(지적하지 않음): D-057 쓰기 범위 예외. F-397(worktree에서 @neodb/*가 main dist로 풀려 typecheck 2건) — 병합 뒤 G4에서 확인. stdJudgeMap.attrs 속성 id 키 문제는 602a부터 있던 것으로 F-594.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602s-R1-). 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
