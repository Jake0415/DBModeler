역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-503b-fix2.md, 이전 리뷰 docs/impl/reviews/T-P2-503b-rereview1.md
작업: T-P2-503b 재리뷰 2 — 범위 `f1bb7dd...3b7b784`(worktree t-p2-503b, 브랜치 Jake0415/t-p2-503b). 수정 2가 재리뷰 1의 치명 1 · 높음 3(TP2503b-01 ~ 04)을 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · medium
## 범위 제한(속도 규칙 1)
- 이전 지적 4건이 고쳐졌는지 + 고친 부분(컨트롤러 @IdempotencyScope 버전 열람 · 결과 불명 fp 대조 · judgeRowOf s req/reqDoc 정리 · checkWaitDocs 엔터티 지금 이름 · 가짜 collab 감사 행)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 결정(지적하지 않음): F-597(늦은 커밋 복구 pg_notify) · F-601(미리보기 · 적용의 s req · reqDoc 없음 행 — rules alignActions가 reqDoc을 보게 하는 계약 작업) · 실제 collab 통합은 503c 뒤.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2503b-R2-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
