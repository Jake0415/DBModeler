# T-P2-302a 수정 1 — outbox 주제 intake.read 빼기(의존성만 남김)

역할: 계약 · 모델 Opus 5.5 medium · worktree t-p2-302a · 도구 작업(속도 규칙 2 — 수정 2회까지)

## 막는 실패(조정자 G4, main 병합 시험 — 병합은 push 전에 되돌림)
- `packages/db/test/schema-appr.test.ts:28` [ARCH-13.4] `OUTBOX_TOPICS_DB`(['appr.notify','dict.applied'])가 domain `OUTBOX_TOPICS`(intake.read 포함)와 다름.
  DB 쪽은 `outbox.events.topic` CHECK 제약(0005_appr_outbox.sql:110)이라 값을 늘리려면 마이그레이션이 필요하다.

## 조정자 결정
- 302a는 **의존성만**: `packages/domain/src/approval.ts` OUTBOX_TOPICS · `packages/domain/test/approval.test.ts` · `apps/worker/src/jobs/outbox.ts` topics를 **main 상태로 되돌린다**(새 커밋, 이력 고쳐 쓰기 없음).
- `intake.read` 주제 추가(domain · db OUTBOX_TOPICS_DB · CHECK 제약 · worker topics)는 마이그레이션을 쓰는 **T-P2-301의 0008**에 함께 넣는다(301 재리뷰 뒤 조정자가 따로 지시).
- package.json · tsconfig · package-lock.json은 그대로.

## 검사(G1)
- `npm run typecheck` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/db apps/worker` — 통과 · 실패 · 건너뜀 수
보고: worker_done(커밋 해시 · 명령별 결과).
