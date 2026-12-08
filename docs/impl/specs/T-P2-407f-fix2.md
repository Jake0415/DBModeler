역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-407f-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview1.md, 결정 D-054
작업: T-P2-407f 수정 2 — worktree t-p2-407f(마지막 b4f48ab)에서 이어서. 막는 실패 4건.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 모두 채택
- **TP2407f-01(남은 부분)**: ImportExcelPage에서 `?system=` · `?area=`가 함께 오면 두 조회의 판정을 모두 마친 뒤 화면을 연다.
  - 어느 쪽이든 범위 밖(403 FORBIDDEN_SCOPE)이면 공통 403을 먼저 보인다.
  - 영역 일반 오류(500)가 시스템 쪽 범위 밖 403을 가리지 않게 한다.
- **R1-01(치명)**: 시스템 바꾸기 메뉴는 현재 세션 · 조회 범위에서 확인된 목록만 보여야 한다.
  - 계정이나 범위가 바뀐 뒤 이전 목록 캐시가 보이지 않게 한다. 방법은 둘 중 하나다:
    - 캐시 키에 세션 사용자(또는 세션 id)를 넣는다.
    - 세션이 바뀌면 캐시를 비운다.
  - useCatalog를 바꾸면 다른 화면에도 영향이 있으니 같은 방식으로 맞춘다.
  - 시험: 이전 캐시가 남은 상태에서 다른 계정으로 바꿔도 이전 이름이 보이지 않음.
- **R1-02**: 첫 조회 중 ↓로 메뉴를 열었다가 목록이 도착하면 첫 항목으로 초점을 옮긴다. ↓ · ↑ · Home · End가 동작해야 한다. aria-haspopup은 팝업의 실제 역할과 맞게 선언한다. 캐시가 빈 상태의 키보드 경로를 시험한다.
- **R1-03**: 현재 시스템 강조와 aria-current는 화면이 실제로 연 시스템을 따른다. 기본 시스템 홈, `?area=`로 연 모델 · DDL · 산출물도 포함한다. 화면이 확정한 시스템 코드를 트리에 넘기고, 기본 시스템 · 영역 주소에서도 단언한다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(고친 범위만)
- npm run typecheck · `npx tsc -p apps/web --noEmit` · npm run lint
- ModelTree · useCatalog를 바꾸므로 `VITEST_MAX_FORKS=2 npx vitest run apps/web`
- 커밋 메시지에 ‘수정 2 · opus medium · TP2407f-01 · R1-01 ~ 03’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 수 · RED→GREEN → worker_done.
