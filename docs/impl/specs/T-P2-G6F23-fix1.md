역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
작업: T-P2-G6F23 수정 1(G4 실패) — 같은 worktree · 브랜치(t-p2-g6f23 · Jake0415/t-p2-g6f23, 마지막 6937dc2f)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정 — main G4 실패(병합 뒤)
- `apps/api/test/openapi.test.ts` 4건 실패: 새 경로 `GET /api/v1/areas/{areaId}/modeler-candidates areasListModelerCandidates`(x-perm area.info)가 시험의 경로 목록 · x-perm 표 · operation 수(73 → 74)에 없다. **시험의 기대 목록 · 수를 새 경로에 맞춰 고친다**(제품 코드는 건드리지 않음). 같은 종류로 경로 수를 세는 다른 시험이 있으면 함께.
## 검사(G1)
- `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/openapi.test.ts apps/api/test/catalog` — 실패 → 통과 증거.
보고 → `worker_done`: 고친 파일 · 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
