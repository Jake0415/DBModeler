역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c.md, 목업 docs/ux/mockups/model.html 326 · 342 부근(편집 시작 확인 · 완료 확인 창 — 목업 = 사양)
작업: T-P2-G6F12c 수정 1 — 같은 worktree · 브랜치(t-p2-g6f12c · Jake0415/t-p2-g6f12c, 마지막 303609b9)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F12C-01(높음) — 완료 확인 창이 작성 상태 리비전 · 엔터티 개수만 비교해, 창을 연 뒤 속성 · 관계를 고쳐도(개수 같음) 옛 확인으로 `PUT done`(ModelPage.tsx 1434) | **고친다** — 목업처럼 창을 열 때의 모델 리비전(문서 저장 리비전)을 잡아 두고 [확인] 때 최신 저장 리비전과 비교, 다르면 보내지 않고 목업의 안내(다시 확인)로. 시험: 창을 연 뒤 속성만 고침 → PUT 0회 |
| TPG6F12C-02(높음) — 다른 탭에서 완료로 표시해도 이 탭의 편집 가드는 남은 `workRec`으로 판단 → 편집 시작 확인 없이 고쳐짐(ModelPage.tsx 410) | **고친다(화면만)** — 편집 가드가 판단하기 전에 최신 작성 상태를 다시 읽는다: 창(탭)에 포커스가 돌아올 때 · 보이게 될 때 영역 조회를 무효화하고, ‘작업 중’으로 알던 상태에서 첫 편집을 할 때 한 번 서버 값을 확인한 뒤(진행 중 확인은 한 번만 — 편집마다 부르지 않음) 완료면 목업의 편집 시작 확인을 띄운다. 공동 편집 통로로 알리는 것은 하지 않는다(F-716 — 서버 몫). 시험: 서버가 done으로 바뀐 상태 → 포커스 복귀 · 첫 편집 → 편집 시작 확인 |
| TPG6F12C-03(높음) — 버튼 판정에 `locked: false`를 넘겨 `stale-tab` · `revoked` · `next` · `area-gone` 세션 잠금에서 #work-done이 남음(ModelPage.tsx 1200) | **고친다** — 실제 세션 잠금을 버튼 판정에 넘겨 잠금이면 버튼 없음. 시험: 잠금 이벤트(control.lock) 뒤 버튼 사라짐 |
| TPG6F12C-04(높음) — 공동 편집 첫 저장 때 서버가 ‘작업 중’ · 시작일을 기록하지 않음(apps/collab store.ts 148) | **이 작업의 막는 실패로 세지 않는다** — 이미 F-716 ②(collab workTouch, P3)로 올린 서버 몫이고 리뷰 지시서에 ‘조정자가 아는 것’으로 적었다. 화면은 지금처럼 PUT doing을 대신 보내지 않는다 |
| TPG6F12C-05 · 06(중간) — 계정 바뀐 뒤 늦은 PUT 결과 · 중복 클릭 시험 | 넘김(followups) |

## 범위
- apps/web의 pages/model/(ModelPage.tsx · ModelHead.tsx · workRules.ts) + 시험. 끌기 · 미리보기 · 분해 · 시스템 홈은 건드리지 않는다. packages/* · apps/api · apps/collab · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model- apps/web/test/work-rules.test.ts`
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(지적 3건 각각). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
