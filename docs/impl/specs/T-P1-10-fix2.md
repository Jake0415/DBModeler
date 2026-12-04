역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 수정 1 지시서 docs/impl/specs/T-P1-10-fix1.md, 재리뷰 1 지시서 docs/impl/specs/T-P1-10-rereview1.md
작업: T-P1-10 수정 2 — 재리뷰 1 치명 TP110-01(안 됨) · 함께 고칠 중간 TP110-03(안 됨)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
이어받기: worktree t-p1-10(브랜치 Jake0415/t-p1-10) · 직전 SHA aa9ac48. 서버 · DB는 이 worktree 것만.
권한 영향: 없음(감사 조회 범위 R-15 그대로 — 화면 캐시 문제).
추적 ID: TP110-01 · TP110-03 · R-15 · BH-audit-003 · L-7

지적:
1. **TP110-01 치명(안 됨)** — apps/web/src/pages/audit/AuditPage.tsx:108. 이어 받기(다음 페이지) 요청이 진행 중일 때 화면을 떠나면 `gcTime: 0`이 캐시를 지우지 못한다(진행 중 질의는 관찰자가 없어도 끝날 때까지 남음). 같은 Me 키로 돌아오면 첫 렌더에 이전 계정 행이 그려질 수 있다. 기존 재진입 시험은 요청이 끝난 상태만 본다.
   - 요구: 화면을 떠날 때 진행 중인 감사 질의를 취소하고 캐시를 지운다(예: 언마운트 때 `queryClient.cancelQueries` + `removeQueries` — 감사 키만). 또는 재진입 첫 렌더가 이전 캐시를 쓰지 않음을 다른 방식으로 보장. 다른 화면 캐시는 건드리지 않는다.
   - 시험(먼저 RED): 다음 페이지 요청이 끝나지 않은 채 화면을 떠남 → 다른 탭 로그인 흉내(쿠키만 바뀌고 Me 그대로) → 돌아옴 → 첫 렌더 · 그 뒤 어느 프레임에도 이전 계정 행 0. 첫 요청 진행 중에 떠나는 경우도 같은 시험.
2. **TP110-03 중간(안 됨, 함께 고침)** — AuditPage.tsx:116. 실패 뒤 감시 행 재요청은 막았지만 TanStack Query 기본 연결 복구 재조회(`refetchOnReconnect`)가 남아, 연결이 돌아오면 [다시 시도] 전에 목록 요청이 나간다.
   - 요구: 오류가 보이는 동안 자동 재요청 0 — 연결 복구 · 창 포커스 · 재시도(retry) 모두. [다시 시도]로만 다시 받는다. 오류가 없을 때 연결 복구 재조회를 둘지는 목업 · L-7 기준으로 정하고 이유를 보고(목업에 없으면 끄는 쪽).
   - 시험: 첫 요청 실패 · 다음 페이지 실패 각각 → `onlineManager.setOnline(false → true)` · 포커스 이벤트 → 요청 수 그대로.

완료 기준:
- TDD: RED(실패 이유 발췌) → GREEN. AuditPage.tsx 줄 커버리지 80% 이상(지금 100% 유지 목표)
- `npm run lint` 0 · `npm run build` 0 · `npm test` 실패 0 · 건너뜀 0 · `npm run ci` 0
- 실제 서버 확인(Playwright 두 탭): 탭 A 감사 화면에서 다음 페이지 요청을 느리게 만든 채(경로 가로채기 지연) 홈으로 → 탭 B 다른 계정 로그인 → 탭 A 뒤로 → 이전 계정 행 0. 연결 끊기 → 실패 → 연결 복구 → 요청 0. 발췌를 보고에.
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-10 --gate G1 --round 수정2 --model "claude-opus-5-5 · medium"` → 커밋
금지: 목업 · packages/* · apps/api · 범위 밖 파일 · main 병합/push · worktree에서 `npm run db:up`
보고: 완료 보고 형식(_common.md §3) + TDD 증거 + 지적별 처리(파일:줄 · 시험 제목) + 실제 서버 발췌.
