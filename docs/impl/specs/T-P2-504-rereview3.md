역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504-fix3.md, 이전 리뷰 docs/impl/reviews/T-P2-504-rereview2.md
작업: T-P2-504 재리뷰 3 — 범위 `bc190d8...43417dd`(worktree t-p2-504, 브랜치 Jake0415/t-p2-504). 수정 3이 재리뷰 2의 높음 5건(TP2504-01 · 03 · 05 · 06 · R2-01)을 불변식 함수로 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · high
## 범위 제한(속도 규칙 1)
- 이전 지적 5건이 고쳐졌는지 + 고친 부분(flow.ts · rules.ts · StandardizePage.tsx · StdDialogs.tsx — 불변식 함수 buildPicks · stalePicks · seedReview · excludedOf · putChanged · confirmRow · useForcedRO · verifyRelease · ApplySet · syncGone)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 결정(지적하지 않음): 08 → F-608, 09 ~ 11 → F-604 ~ 606, wait_term docId → F-610. 적용 창 재검토 표의 칸 표시(‘확인함’ · ‘새로 바뀜’)는 UX 작은 불일치(followups). apps/web session.ts checkpoint_restore 타입 오류는 main 병합분(406r G4 맞춤에서 고침).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504-R3-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
