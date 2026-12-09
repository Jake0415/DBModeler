역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F09-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F09.md, 결정 D-070 §3 · D-084, 목업 docs/ux/mockups/model.html 2270 · 2499 ~ 2505 · 2636 ~ 2653 · 2817 ~ 2820 · 3330 ~ 3356(목업 = 사양)
작업: T-P2-G6F09 수정 1 — 같은 worktree · 브랜치(t-p2-g6f09 · Jake0415/t-p2-g6f09, 마지막 c10320ed)에서 이어서. **먼저 `git merge --no-edit main`**(G6F20 계약 — ModelImportUndoResult.edited[].entityId가 main에 있음. 충돌이면 멈추고 묻는다).
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지 — 무인 세션이라 승인되지 않는다), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — 트리가 관계 rid를 안 보내 같은 끝점 관계가 여럿이면 첫 관계에 삭제 · 식별 전환(ModelObjTree.tsx 65 · treeCmd.ts 105) | **고친다** — rid 전달, 사라졌거나 모호하면 실행 중단. 시험: 같은 끝점 관계 둘 → 메뉴 · Delete 대상이 두 번째 |
| 02(높음) — 예시 화면에서 [회수] · 복구 사본 [버리기]가 실제로 실행됨(ModelPage.tsx 1283 · WithdrawDialog 59 · RecoverBand 192) | **고친다** — 예시(demo) 판정을 회수 · 복구 사본 삭제에도. 시험: 예시에서 approvalsWithdraw 호출 없음 · 사본 그대로 |
| 03(높음) — 가져오기 취소 창이 속성만 고친 엔터티를 ‘가져온 그대로 · 지움’으로 표시(ImportUndo.tsx 199 · 서버 model-imports.service.ts 479 ~ 489 · 609 ~ 620) | **고친다** — 서버 판정과 같은 기준으로(그 엔터티의 속성이 고쳐졌으면 엔터티는 남음). 미리보기 응답에 이미 있는 값으로 판정하고, 엔터티 묶음이 필요하면 main의 계약 edited[].entityId를 쓴다(BE 값 채우기는 T-P2-G6F23 진행 중 — 값이 없을 때도 깨지지 않게). 시험: 속성만 고친 엔터티 → 지움 목록에 없음 |
| 04(높음) — 지운 항목 패널이 열린 채 트리 명령이 #rp 없이 조용히 끝남 · 현재 보기에 없는 관계 편집 때 전체 보기 전환 빠짐(useModelG.tsx 281) | **고친다** — 가리는 패널을 닫고, 관계가 현재 보기에 없으면 전체 보기로 바꾼 뒤 실행(목업 3331 · 3351 ~ 3356). 시험 둘 |
| 05(높음) — 접힌 첫 띠가 span에 싸여 .cv-banner.min > .banner > .grow가 안 맞음(BannerBox.tsx 51 · model.css 109 ~ 111) | **고친다** — DOM을 목업 2636 ~ 2653 구조로(선택자가 맞게). 시험: 접힌 띠 DOM 구조 단언(목업과 같은 자식 관계) |
| 06(중간) — 편집 가능한 영역이 없어 조회 영역으로 갈 때도 ‘편집할 수 있는 첫 업무 영역’ 안내(ModelPage.tsx 175) | **함께 고친다** — 조회 전용으로 간 경우 맞는 문구, 시험은 도착 영역 id · 읽기 전용 직접 단언 |

## 범위
- 처음 작업과 같은 파일(+ RecoverBand · WithdrawDialog 해당 줄). packages/* · apps/api · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-tree-g6f09.test.ts`(+ 바꾼 시험 파일 각각 한 줄 명령)
- RED → GREEN 증거(지적마다). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
