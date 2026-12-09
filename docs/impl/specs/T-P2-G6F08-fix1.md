역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08.md, 목업 docs/ux/mockups/model.html 821 ~ 824 · 1056 ~ 1078 · 1542 · 1618 ~ 1620 · 1681 ~ 1699(목업 = 사양)
작업: T-P2-G6F08 수정 1 — 같은 worktree · 브랜치(t-p2-g6f08 · Jake0415/t-p2-g6f08, 마지막 140d94f8)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — PK 용어 변경과 자식 FK 전파가 따로 기록돼 실행 취소 한 번에 자식만 돌아감(ModelPage.tsx 981 · 990) | **고친다** — 부모 · 자식 갱신을 한 트랜잭션(실행 취소 한 단위)으로. 시험: 실행 취소 한 번 → 부모 · 자식 둘 다 복원 |
| 02(높음) — 소수 자릿수 · 도메인만 바뀌면 전파 안 됨, null이 undefined로 바뀌어 지움이 자식에 안 감(985 ~ 995) | **고친다** — 상속 칸 전체 비교 · 지움(null)도 전파. 시험: scale만 · domain만 · domain 지움 |
| 03(높음) — PK 전파가 참조 사본(ref)을 건너뛰지 않아 collab이 ref-modified로 거부(AttrTab.tsx 48 ~ 59) | **고친다** — 참조 사본은 전파 · 재귀 대상에서 뺀다(목업 821 ~ 824). 시험: 참조 자식 있음 → 그 엔터티에 쓰기 없음 |
| 04(높음) — 도메인 조회 중 다른 편집으로 바뀐 문서를 조회 전 목록으로 씀(AttrTab.tsx 190 ~ 206) | **고친다** — 응답 뒤 최신 문서에서 대상 · 편집 가능 상태 · FK 전파 대상을 다시 계산(바뀌었으면 쓰지 않고 안내 또는 최신 기준으로). 시험: 조회 중 FK 짝 해제 → 그 자식에 쓰기 없음 |
| 05(높음) — 서버 판정이 있는 행은 일괄 s=na 저장 뒤에도 표에 이전 상태 · [비대상] 필터에 안 나옴(AttrGrid.tsx 57 ~ 81 · gridModel.ts 14) | **고친다** — 로컬 변경 뒤 판정 갱신 전까지 문서 상태 우선 표시 · 필터도 같은 값. 시험: 판정 있는 행 일괄 비대상 → 표시 · 필터 결과 |
| 06(중간) — docView 동등성 시험이 term · uks · xDiff 값 없이 시작 | **함께 고친다**(시험만) — 세 칸에 값 넣고 뷰 생성 뒤에도 바꿔 liveItems와 같은지 |

## 범위
- 수정 1 범위는 처음 작업과 같다(apps/web/src/pages/model 및 시험 · 조정자 허용 파일). packages/* · apps/api · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model` (+ 바꾼 시험 파일)
- RED → GREEN 증거(지적마다). 여유 메모리 6GB 이상이면 보강 E2E 167 · 262 · 372 · 382 행만 `-g`로 `--workers=1` 1번. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
