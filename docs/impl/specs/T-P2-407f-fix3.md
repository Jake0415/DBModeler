역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-407f-fix2.md, 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview2.md · T-P2-407f-rereview1.md, 결정 D-054
작업: T-P2-407f 수정 3 — worktree t-p2-407f(마지막 0d5ff93)에서 이어서. **새 작업자 · effort high**(회차 규칙 — 수정 3부터).
모델 · effort: claude-opus-5-5 · high (수정 3)
## 조정자 원인 점검
- 두 회차 모두 ‘공유 캐시를 언제 지우느냐’로 풀려고 했다. 그래서 세션 확인 중 · viewScope만 바뀐 경우처럼 캐시 무효화가 늦는 틈이 계속 남는다.
- 사양 · 계약 · 크기 · 환경 · 의견 충돌 문제가 아니다. **방식의 문제**다. 그래서 방식을 바꾼다.
## 막는 실패 2건
- **R1-01(치명)**: **시스템 바꾸기 메뉴는 공유 캐시를 그리지 않는다.**
  - 메뉴를 열 때마다 그 순간의 세션으로 목록을 새로 받는다. 그 응답이 오기 전에는 ‘불러오는 중’만 보인다.
  - 예: 메뉴 전용 조회, 또는 `fetchQuery`/`refetch` 결과를 기다려 그 값만 표시.
  - 세션 확인 중(SessionGate가 확인 중)이면 메뉴를 열 수 없게(흐리게) 하거나 목록 요청을 보류한다.
  - 수정 2에서 넣은 useMe의 캐시 지우기 규칙은 이 방식으로 필요 없어지면 되돌린다. R2-01(진행 중 영역 조회 취소)도 함께 없앤다.
  - 시험 3가지에서 이전 계정 이름이 한 번도 그려지지 않음을 단언한다.
    - 이전 캐시가 남은 상태로 계정 전환
    - viewScope만 바뀜
    - 세션 확인 중 메뉴 열기
- **TP2407f-01(남은 부분)**: ImportExcelPage는 주소에 지정된 두 값(?system · ?area)의 조회가 **진행 중이면**(isLoading이 아니라 isFetching) 화면을 열지 않는다. 캐시된 값을 다시 조회하는 중이어도 마찬가지다.
  - 백그라운드 재조회가 뒤늦게 403을 주는 순서를 시험한다.
## 검사(고친 범위만)
- npm run typecheck · `npx tsc -p apps/web --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web`
- 커밋 메시지에 ‘수정 3 · opus high · TP2407f-R1-01 · 01’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 수 · RED→GREEN → worker_done.
