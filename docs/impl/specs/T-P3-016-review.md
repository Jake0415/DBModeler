역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-016.md, docs/arch/01-backend-architecture-v1.md §13(고정 · 판정 세대), followups F-571 · F-570 · F-565 · F-566 · F-746 · F-421 · F-658 · F-762 · F-613 · F-623 · F-563 · F-564 · F-806 · F-521
작업: T-P3-016 리뷰 — `git diff main...Jake0415/t-p3-016`(끝 커밋 5a677346). worktree t-p3-016. apps/api · apps/worker 서버 후속 정리 + 통합 시험.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **제품 결함 고침 5건이 맞는지 · 회귀가 없는지**:
  - F-571 scan.ts applyScanPlan: markIfUnchanged(…, 'stale')가 계획 때 본 상태 · updated_at과 같을 때만 쓰는지, 경합 때 fresh 결과를 덮지 않는지.
  - F-570 install.ts: schedule 옵션 singletonKey(pg-boss 12에서 실제로 먹는 칸인지).
  - F-565 recordFreeze 만료: 이어받기일 때 DB 만료 유지, 아니면 at+TTL — 다른 키 · 만료된 키 경계.
  - F-746 commitSubmit 시스템 행 FOR SHARE 재읽기: 잠금 순서(교착) · 트랜잭션 안인지.
  - F-421 영역째 취소: restore 묶음 + undone_by + 감사 changeBatchId — 응답 계약(nullable uuid) 그대로, 멱등 재응답 경로.
- **권한**: 바꾼 서비스 경로의 가드 + 실행 직전 재검사(commitSubmit model.submit · 가져오기 취소 recheckActor)가 그대로인지. 권한표 변경 없음.
- **시험 보강 8건**이 단언을 약하게 하지 않고 결함을 실제로 잡는지(결함 주입 RED 주장 확인). F-623 · F-563은 RED 불가 주장이 타당한지. F-521은 지금 동작 고정만(정책 미정) — 동작을 바꾸지 않았는지.
- 쓰기 범위: packages/db/test/integration/judge.integration.ts · apps/collab 시험 파일 수정이 D-092 12 예외(시험 파일만)에 드는지 — 제품 코드는 apps/api · apps/worker만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3016-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
