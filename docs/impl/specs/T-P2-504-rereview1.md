역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504-fix1.md, 이전 리뷰 docs/impl/reviews/T-P2-504-review.md
작업: T-P2-504 재리뷰 1 — 범위 `a10b639...f4a6ba3`(worktree t-p2-504, 브랜치 Jake0415/t-p2-504). 수정 1이 높음 01 ~ 07을 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · medium
## 범위 제한(속도 규칙 1)
- 이전 지적 7건이 고쳐졌는지 + 고친 부분(flow.ts · rules.ts · port.ts · StandardizePage.tsx · StdTable.tsx · StdDialogs.tsx)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 결정(지적하지 않음): 08 [실행 취소] → F-608(적용 창 문구 포함). 09 · 10 · 11 → F-604 ~ 606. wait_term docId를 결재함 읽기로 찾는 방식 → F-610(계약 StdAlignRow.doc). 503b는 main 병합 중이라 이 브랜치의 목록 E2E 건너뜀 1은 수용.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504-R1-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
