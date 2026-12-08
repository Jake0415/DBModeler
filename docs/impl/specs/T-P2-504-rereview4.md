역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504-fix4.md, 이전 리뷰 docs/impl/reviews/T-P2-504-rereview3.md, 결정 docs/impl/decisions/D-060-p2-504-rereview3-r3-01-reject.md
작업: T-P2-504 재리뷰 4 — 범위 `43417dd...5b0a0fa`(worktree t-p2-504, 브랜치 Jake0415/t-p2-504). 수정 4가 재리뷰 3의 높음 4건(TP2504-01 · 03 · 05 · R2-01)을 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · high
## 범위 제한(속도 규칙 1)
- 이전 지적 4건이 고쳐졌는지 + 고친 부분(rules.ts staleInputs · excludedAll, flow.ts livePicks · putChanged · afterApply, StandardizePage.tsx stalePicks · picksNow · 자동 재미리보기, shell/Toast.tsx flash.more · sticky)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 결정(지적하지 않음): R3-01 기각(D-060 — 칸 확인은 확인한 값 서명 기준). 08 → F-608, 09 ~ 11 → F-604 ~ 606, F-610. 적용 창의 공통 ‘예외로 유지’ 사유는 창 입력이라 미리보기 대조에서 뺌(의도). [외 n건 보기] 전체 목록 토스트는 목업에 없는 가장 작은 표시(UX 작은 불일치 → followups).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504-R4-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
