역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F20-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F20.md, 결정 docs/impl/decisions/D-063-p2-604f-confirmed-snap-docid.md
작업: T-P2-G6F20 수정 1 — 같은 worktree · 브랜치(t-p2-g6f20 · Jake0415/t-p2-g6f20, 마지막 01ae2853)에서 이어서. main을 다시 받지 않는다(9번은 이미 main에 병합됨 — 그대로 둔다).
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/contract.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 모두 설명 · 조각 문장(모양은 그대로)
| 지적 | 판정 |
|---|---|
| 01(높음) — 후보 API 설명이 없는 영역 · 범위 밖 영역을 404로 적음. 기존 영역 API는 담당 범위 계정에 둘 다 403 FORBIDDEN_SCOPE, area.info Admin 전체 범위 예외 누락(catalog.openapi.json 857) | **고친다** — areasGet(639) · PERMS adminAll · lookupDenyCode와 같은 403 · 404 조건과 Admin 예외를 그대로 적는다. 대조 시험이 x-errors · 설명을 보면 같이 |
| 02(높음) — 버전 docId 설명이 ‘열람 가능한 문서 중 최신’이라 적었지만 main은 확정 완료 문서를 열람권과 무관하게 돌려줌(model-versions.openapi.json 1759 · apps/api visible-doc.ts 55 · D-063) | **고친다** — 설명을 **지금 반환 규칙**(D-063) 그대로 적고, ‘호출자 열람 필터는 F-741 BE 후속 — 그 전까지 FE는 approvalsGet 확인을 유지’라고 적는다. 지시서 5번의 ‘볼 수 있을 때만’ 문구는 이 판정으로 대신한다 |
| 03(중간) — std-align doc 설명 끝 문장이 모든 doc을 pick.docId로 보내는 것처럼 읽힘(2228) | **함께 고친다** — pick.docId 안내는 wait_term에만, 이미 연결된 행의 doc은 표시용 |
| 04(중간) — was 설명이 목업 589 엔터티 설명 변경까지 표현하는 듯 읽힘(1971) | **함께 고친다** — 지원 범위(엔터티명 · 테이블명 · 속성 칸)를 적고, 엔터티 설명 전 값은 지원하지 않음을 적는다(후속은 조정자가 followups에) |

## 검사(G1)
- `npm run api:export && npm run api:generate`(생성물 다시 만들기) · `npm run typecheck` · `npm run lint` · `npm run api:check`
- `VITEST_MAX_FORKS=2 npx vitest run packages/api-client` + 바꾼 대조 사본의 apps/api 시험. **packages/api-client/test/real-contract.test.ts(생성물 글자 일치)가 통과하는지 꼭 확인.** 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
