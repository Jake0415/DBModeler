# T-P6-R01 수정 1 — outputs-p3 문서 번호 단언(리뷰 1 높음 1)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6) — 기대값은 목업 판정에 맞게 바꾸고, 단언을 지우거나 건너뜀 · fixme로 돌리지 않는다.
> 환경 주의: **E2E는 파일 하나씩 --workers=1, 시작 직전 여유 메모리 5GB 이상일 때만** — 미만이면 몇 분 간격으로 최대 30분 기다리고 안 되면 못 돌린 파일을 보고. 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선.

역할: QA 시험(e2e). worktree t-p3-101, 브랜치 Jake0415/t-p6-r01 그대로(760d3464 위에 이어서 — checkout -B · -Reset 하지 않는다). 모델 claude-opus-5-5 · medium · **수정 1**. 리뷰 전문: D:/project/DBModeler/docs/impl/reviews/T-P6-R01-review.md.

## 고칠 것(막는 실패 1건)
- **[TP6R01-01] 높음** e2e/behaviors/outputs-p3.spec.ts:182 — 문서 번호를 선택 사항으로 둬 버전 목록을 받기 전이나 문서 번호 표시가 빠져도 통과한다. tmod는 v2 확정 신청자라 문서 번호를 볼 수 있다. → 목업 outputs.html:126 · D-094 §6대로, 열람 가능한 계정에서는 v2 확정 신청 응답의 docId까지 포함한 문구를 기다려 단언(정확한 문구). 시험을 돌려 GREEN 확인(그 파일만).
- 중간 02 · 03(std-align-api.ts 도우미)은 고치지 않는다(followups). outputs-p3 280 · 323 실패는 제품 작업 T-P6-R05(D-181)가 처리 — 그대로 둔다.

## 범위
e2e/behaviors/outputs-p3.spec.ts만. 제품 · 목업 · docs 금지.

## 제출(G1)
npm run typecheck · npm run lint · `npx playwright test e2e/behaviors/outputs-p3.spec.ts --workers=1`(통과 · 실패 · 건너뜀 수 — 280 · 323 실패 2건은 예상). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 1. 끝나면 worker_done.
