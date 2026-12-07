역할: contract
> 시험 층 규칙(CLAUDE.md 속도 규칙 6). 이 작업은 회차로 세지 않는 **병합 맞춤**이다(리뷰 통과 2095e55 뒤 main 변경 반영).
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원 지시서 docs/impl/specs/T-P2-401.md
작업: T-P2-401 main 맞춤 — T-P2-101(0003_dict) · T-P2-010 병합된 main을 브랜치에 병합하고 충돌 해결
난이도: L2
모델 · effort: Opus 5.5(claude-opus-5-5) · medium   회차: 병합 맞춤(회차 아님)
worktree: 기존 t-p2-401(브랜치 Jake0415/t-p2-401, HEAD 2095e55). `git fetch origin && git merge origin/main`(rebase 금지 — 리뷰한 커밋 보존).

## 충돌(조정자 시험 병합에서 확인 — 7파일)
packages/db/drizzle.config.ts · migrations/meta/_journal.json · src/schema.ts · src/scripts/seed.ts · test/integration/db-roles.integration.ts · packages/domain/src/index.ts · packages/rules/src/index.ts
## 맞출 것
1. journal: 0003_dict(idx 3) 뒤에 0004_catalog_types_model을 **idx 4**로. 0004_snapshot.json의 `prevId` = 0003_snapshot.json의 `id`. 0004 스냅샷 내용에 dict 스키마 표가 들어가도록 `npm run db:generate`가 ‘No schema changes’가 될 때까지 맞춤(새 마이그레이션 파일 생기면 안 됨).
2. drizzle.config.ts schemaFilter = 둘 다(dict + catalog · types · model). schema.ts export 둘 다.
3. roles: ownerPreflight 등 스키마 목록에 dict 포함(0002 · 0003 · 0004 권한 원칙 그대로 — 약화 금지). db-roles.integration.ts 기대 문자열에 dict · catalog · types · model 모두.
4. seed.ts: 두 쪽 시드(공통표준 판 적재 + 401 시드) 모두 유지, 순서는 dict 먼저.
5. domain · rules index.ts: export 둘 다.
## 자체 검사
`powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed` 뒤 `npm run db:migrate` · `npm run db:seed` 성공 · `npm run db:generate` 차이 없음 · `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/rules packages/db packages/api-client` · `npm run test:integration`. 명령별 통과 · 실패 · 건너뜀. 병합 커밋 하나(+ 필요한 고침 커밋).
