역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-407f-fix4.md, 결정 docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview4.md
작업: T-P2-407f 수정 5(마지막 회차) — worktree t-p2-407f(마지막 fc8d11a)에서 이어서. 막는 실패 R4-01 · R4-02 두 건만 고친다. 둘 다 D-056의 **정체 epoch**를 한 군데 더 쓰는 작은 변경이다.
모델 · effort: claude-opus-5-5 · high (수정 5)
## 조정자 판정
1. **R4-01(치명)**: 계정 전환 전에 시작한 저장(SystemTab.tsx 311줄 부근 등 공유 시스템 목록 캐시에 결과를 넣는 변경의 onSuccess)이 캐시 초기화 뒤 완료되면 새 계정 캐시에 이전 계정 결과가 들어간다. **변경을 시작할 때의 정체 epoch를 잡아 두고, 완료 때 현재 epoch와 같을 때만 공유 캐시에 반영**한다(다르면 버리고 무효화만). 공유 시스템 목록 캐시에 쓰는 곳을 모두 같은 도우미로 바꾼다(grep `setQueryData` 시스템 목록 키). 시험: 저장 시작 → 정체 바뀜 → 저장 완료 → 시스템 홈에 이전 이름이 한 번도 안 그려짐.
2. **R4-02(높음)**: ImportExcelPage 판정 키에 정체 epoch를 넣어, 같은 주소에서 계정이 바뀌면 판정을 초기화하고 새 계정의 ?system · ?area 조회가 끝날 때까지 열지 않는다. 시험: 같은 주소 + 정체 바뀜 + 시스템 목록이 ?area보다 먼저 도착 → 열리지 않고 403 먼저.
- 고친 곳 밖으로 넓히지 않는다. RED → GREEN.
- **이번이 마지막 수정 회차다.** 재리뷰 5 뒤 남은 지적은 조정자가 결정한다(CLAUDE.md 회차 규칙).
## 검사(수정 회차)
- npm run typecheck · npm run lint · `git diff --check`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/system-page.test.ts apps/web/test/import-excel-page.test.ts apps/web/test/ddl-page.test.ts apps/web/test/session-gate.test.ts` + SystemTab 시험 파일
- 커밋 메시지에 ‘수정 5 · opus high · TP2407f-R4-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
