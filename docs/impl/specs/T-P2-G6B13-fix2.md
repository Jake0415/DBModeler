역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6B13.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B13 행 — ‘BH-dict-grid-080 · 084’ 결정 행), 목업 docs/ux/mockups/dict-grid.html 905 ~ 920 · assets/app.js 3725 ~ 3740(목업 = 사양).
작업: T-P2-G6B13 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b13, 마지막 ca12fa5)에서 이어서. **도구 작업이라 이번이 마지막 회차**(속도 규칙 2).
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
## 먼저
- `git merge --no-edit main`으로 main을 받는다(직접 등록 화면 수정 G6F04가 들어와 있다). 충돌이 나면 멈추고 조정자에게 묻는다.
## 조정자 판정 — 시험 2건을 목업에 맞게 고친다(화면은 고치지 않는다)
- 080 `[BH-dict-grid-080]`(e2e/behaviors/dict-grid-g6b13.spec.ts 908줄 부근): [실행 취소]는 지우기 직전 상태 전체를 되살린다(목업 `S = JSON.parse(keep)`) — 탭도 지울 때의 탭으로 돌아간다. ‘실행 취소 뒤 다른 탭에 머문다’는 기대를 지우고, **지울 때 보던 탭으로 돌아오고 그 탭의 작성 행 값이 지우기 전과 같다**를 단언한다(행 수 + 셀 값 한두 개). 다른 탭의 행도 되살아났는지 탭을 옮겨 한 번 확인한다.
- 084 `[BH-dict-grid-084]`(971줄 부근): 동작이 붙은 알림은 12초 남아(app.js `ms || (act ? 12000 : 2600)`) `#toasts` 안에 [바구니 열기]가 2개일 수 있다. **이번 반영 알림 글을 가진 알림 하나로 좁혀**(`#toasts .toast` 를 반영 문구로 `filter({ hasText })`) 그 안의 [바구니 열기]를 단언 · 클릭한다. `.first()` · `.last()` · `nth()`로 넘기지 않는다(어느 알림인지 글로 고른다).
- 그 밖의 시험은 건드리지 않는다. 기대를 약하게 만들지 않는다(단언 삭제 · skip · fixme 금지 — 장부에 이미 fixme로 정한 행은 그대로).
## 검사(G1)
- `npm run typecheck` · `npm run lint`
- `npx playwright test e2e/behaviors/dict-grid-g6b13.spec.ts` — 파일 전체. 통과 · 실패 · 건너뜀 수를 적는다. 002 뒷부분(사전 화면 `#bk-newform`)이 아직 실패면 그대로 두고 ‘G6F03 병합 뒤 확인’이라고 보고한다.
- 불안정 확인: 080 · 084만 `--repeat-each=3`.
쓰기 범위: e2e/behaviors/dict-grid-g6b13.spec.ts 만. 제품 코드 · 목업 · 다른 시험 파일 금지.
보고: 고친 줄 · 명령별 통과/실패/건너뜀 수 · 남은 실패 행과 원인 · 커밋 해시.
