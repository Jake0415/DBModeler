역할: fe (계약 · BE 포함 — D-086 범위 예외)
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F26-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F26-fix1.md
작업: T-P2-G6F26 수정 2 — 같은 worktree · 브랜치(t-p2-g6f26 · Jake0415/t-p2-g6f26, 마지막 64cc4388)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-01(치명) — be12fd58 형식(JSON 원문) sig가 DB에 남아 있으면 API가 그대로 반환해 열람 불가 문서 ID 노출(apps/api/src/std-align/std-align-calc.ts 368) | **고친다** — API는 새 형식(32자 16진수)인 sig만 내보내고, 그 밖의 값은 칸을 뺀다(화면은 sig 없음 = 지문 모름으로 이미 처리하는지 확인). 통합 시험: DB에 옛 JSON sig를 **판정 저장 경로(worker 또는 judge-store 함수)로** 넣은 행 → 열람 불가 계정 응답 본문 전체에 문서 ID 없음 · sig 칸 없음. 이 시험에서만 store 함수 직접 호출은 괜찮다(E2E가 아님) |
| R1-02(높음 · 회귀) — 화면 판정 Map이 복합 키 문자열(`e1\u0001x`)과 단일 속성 id를 한 Map에 넣어, 그 문자열을 id로 쓰는 다른 속성과 충돌(gridModel.ts 17 · 45) | **고친다** — 화면 판정 조회를 늘 (엔터티 id, 속성 id) 두 단계(Map 안의 Map 등)로 하여 문자열 조합 충돌을 없앤다. 속성 id 하나뿐일 때 단일 키로 두던 호환 처리도 없앤다. 화면 단위 시험: 속성 id가 `e1\u0001x`인 별도 속성과 중복 속성 x(e1 · e2)가 함께 있을 때 각 행 판정이 섞이지 않음 |

## 범위
- apps/api/src/std-align · apps/web 표 보기 + 시험(+ 필요하면 apps/worker 시험 도우미). packages 변경은 필요할 때만(D-086 범위 안).

## 검사(G1)
- `npm run typecheck`(F-726이면 임시 tsconfig paths로 확인 · 보고) · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-g6f08-units.test.ts apps/web/test/model-grid-page.test.ts apps/api/test/std-align` + 바꾼 시험
- 통합: apps/api/test/integration/std-align.test.ts
- RED → GREEN 증거(R1-01 · R1-02). 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
