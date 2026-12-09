역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F28-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F28.md, docs/impl/03-test-plan.md 47줄(G6 Playwright 기준), scripts/ci-e2e-lib.mjs 212 부근(futureMsFixme)
작업: T-P2-G6F28 수정 1 — 같은 worktree · 브랜치(t-p2-g6f28 · Jake0415/t-p2-g6f28, 마지막 55b730d8)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1 · 도구 작업 — 수정 2회까지)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다(단 판정이 building에 멈추면 F-781대로 `-Reset -Seed -TestAccounts`) · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다. E2E에서 DB 직접 insert 금지.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — MD-07 · R-19 · R-20 test.fixme가 P2 G6에서 건너뜀으로 셈. 뒤 단계 fixme 예외(ci-e2e-lib.mjs futureMsFixme)는 MS 행에만 | **고친다(범위 예외 scripts/ci-e2e-lib.mjs + 그 시험)** — 예외를 ‘제목의 행 태그가 모두 추적표에 배정된 행이고 배정 단계가 모두 지금 단계보다 뒤’인 **모든 종류의 행**으로 넓힌다(MS만 → 배정된 모든 행). 관문 기준을 낮추는 것이 아니라, 추적표가 뒤 단계로 배정한 행을 같은 규칙으로 다루는 것. 단위 시험: MD(뒤 단계) fixme = 허용 · P2 행 fixme = 불허 · 미배정 행 = 불허 · 섞임(뒤 + 지금) = 불허. 함수 이름이 MS만을 뜻하면 이름 · 주석도 고친다 |
| 02(높음) — MD-36 `#rows tr`에 가상화 여백 · 다음 페이지 감시 행이 들어가 빈 감시 행에서 바로 끝남(req-g6b16-a 35) | **고친다** — 스크롤이 필요한 결과를 준비하고, 마지막 페이지가 다 온 뒤 마지막 `tr[data-id]`의 id와 건수 표시를 비교. 빈 문자열 비교로 통과하지 않게 id가 비어 있지 않음을 단언 |
| 03(높음) — submitBasket이 빈 중복 사유 칸을 한 번만 보고 버튼 활성을 기다려, 늦게 뜬 #dup-why가 버튼을 막으면 시간 초과(support.ts 129) | **고친다** — 첫 클릭 전에도 ‘중복 사유 칸 보임(→ 채움)’과 ‘제출 가능’을 함께 poll. 클릭 뒤에는 POST가 시작되면 응답을 기다리고, POST 없이 새 확인 상태가 뜰 때만 다시 누른다. 같은 함수를 쓰는 model-g6b03 · s03 · s18은 파일을 건드리지 말고(G6F27 범위) 한 번씩 돌려 영향만 보고 |
| 04(중간) — R-18이 ‘앞에 편집 불가 영역’ 전제를 확인하지 않아 무조건 첫 영역 고르는 구현도 통과(req-g6b16-c 690) | **함께 고친다**(준비 한 단계) — 편집 불가 영역을 목록 앞에 두는 준비(API로)와 그 전제 단언을 더한다 |

## 범위
- 지난번 범위 + scripts/ci-e2e-lib.mjs(+ 그 단위 시험). apps/* · packages/* · 목업 금지.

## 검사
- `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <ci-e2e-lib 시험 파일>`
- Playwright(여유 메모리 6GB 이상): `npx playwright test e2e/behaviors/req-g6b16-a.spec.ts -g "MD-36" --workers=1` · `npx playwright test e2e/behaviors/req-g6b16-c.spec.ts -g "R-18" --workers=1` · submitBasket을 쓰는 approvals-g6b11 127 1번 + model-g6b03 · s03 · s18 각 1번.
- RED → GREEN 증거(01 단위 · 02 · 03). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 줄 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
