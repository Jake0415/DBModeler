역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-407f-fix3.md, 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview3.md, **결정 docs/impl/decisions/D-056-p2-407f-identity-change-cache.md**
작업: T-P2-407f 수정 4 — worktree t-p2-407f(마지막 f28909f)에서 이어서. 막는 실패 TP2407f-R3-01 · R3-02 · 01(남은 부분)을 D-056 방식으로 고친다.
모델 · effort: claude-opus-5-5 · high (수정 4)
## 조정자 원인 점검 · 판정(D-056)
- 원인: ‘세션 다시 확인’과 ‘계정 바뀜’을 구분하지 않음. 화면별 캐시 처리를 더 하지 않는다.
1. **계정 정체 바뀜 한 곳에서 처리**(SessionGate 또는 useMe): /auth/me 응답의 정체(user id + 역할 · 조회 범위 서명)를 직전 값과 비교한다. **바뀌었을 때만** queryClient 캐시를 비우고(me 제외 — `qc.removeQueries({ predicate: q => q.queryKey[0] !== <me 키> })` 등) 세션 epoch를 올린다. 같은 정체면 아무것도 지우지 않는다 — DDL 같은 경로 권한 재확인(DdlPage 251줄)이 영역 재조회를 취소하지 않아야 한다(R2-01 재발 금지 시험).
   - 경로 이동 없는 /auth/me 재조회도 이 비교를 거친다(R3-01). 비교 결과가 나오기 전 열린 메뉴는 목록을 가리고, epoch가 오르면 다시 조회한다.
2. **R3-02**: 시스템 홈(SystemPage 583줄)은 캐시가 비워졌으므로 새 계정 목록 응답을 기다려 기본 시스템을 고른다. 기다리는 동안 이전 이름이 한 번도 그려지지 않음을 시험(MutationObserver).
3. **01 남은 부분**: ImportExcelPage의 `decided`를 `?system` · `?area`가 바뀔 때 초기화한다. A 판정 → B 조회 중 → A로 돌아옴에서 A 재조회 중에는 열지 않음을 시험.
4. R3-03 끝 공백 제거(system-page.test.ts 528).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · `git diff --check`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/system-page.test.ts apps/web/test/import-excel-page.test.ts apps/web/test/ddl-page.test.ts apps/web/test/session*` (있는 파일만) + 바꾼 파일이 쓰이는 시험
- 커밋 메시지에 ‘수정 4 · opus high · TP2407f-R3-01 · R3-02 · 01 · D-056’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
