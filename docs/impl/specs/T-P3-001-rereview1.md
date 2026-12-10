역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-001-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-001-fix1.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-092-p3-start.md(덧붙임 2)
작업: T-P3-001 재리뷰 1 — `git diff c8aee24b..0974f4d5`(수정 1 커밋만). worktree t-p3-001.
모델 · effort: gpt-6.2-sol · medium (재리뷰 1)
## 범위(속도 규칙 1 — 이 범위만)
- TP3001-01: 5개 operation(modelVersionsSetWork · modelVersionsStartNext · modelCheckpointRestore · stdAlignPreview · stdAlignApply)의 409 스키마가 SESSION_ACTOR_MISMATCH 본문(missing · mismatch)을 받는지, 기존 409 본문도 여전히 받는지(oneOf 판별 겹침 없음), 다른 조각에 같은 빠짐이 남았는지.
- TP3001-02: C14 예외가 CLI 서버 문서(DEFAULT_INPUT) 분기 한 곳뿐이고 문맥 · 시험 문서로 끌 수 없는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖의 새 지적은 ‘followup 후보’로 한 줄씩.
- 참고(지적 아님): apps/api `*-contract.test.ts` 4개가 조각 ↔ 앱 문서 대조로 실패하는 것은 T-P3-002(BE)와 함께 병합해 맞춘다(D-092 덧붙임 4).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3001-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 01 · 02 각각 ‘고쳐짐 / 남음’. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded.
