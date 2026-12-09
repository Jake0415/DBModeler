역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F07-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F07.md, 목업 system.html 141 · 194 ~ 198 · 248 · ddl.html 86 · 138 · app.js 253 ~ 261 · 286 ~ 289 · 983 ~ 984(목업 = 사양)
작업: T-P2-G6F07 수정 1 — 같은 worktree · 브랜치(t-p2-g6f07 · Jake0415/t-p2-g6f07, 마지막 4ec43cbc)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| TPG6F07-01(높음) — 사용자 확인(authGetMe) 실패를 ‘같은 사용자’로 보고 쓰기를 보냄 · 영역 정보 수정은 창 열 때만 확인 | **고친다** — 확인 실패면 쓰기를 보내지 않고 창 · 입력을 그대로 둔 채 이유 알림(다시 누르면 다시 확인). 영역 정보 수정 · [지정]도 **저장 직전**에 확인. 시험: 확인 실패 → POST/PATCH 0회 · 입력 남음 · 다시 눌러 성공 |
| TPG6F07-02(높음) — 확인 대기 중 [취소]해도 생성 · 성공 뒤 후보 조회 대기 중 [만들기] 다시 켜져 두 번째 POST | **고친다** — 창을 닫거나 취소하면 진행 중 확인 결과는 버림. 생성 잠금(버튼 aria-disabled · 멱등 키)은 성공 뒤 이동(또는 창 닫힘)까지 유지. 시험: 확인 지연 중 취소 → POST 0회 · 성공 뒤 연속 클릭 → POST 1회 |
| TPG6F07-03(높음) — 모델러 경로 담당 후보에 기한 만료 외주 모델러가 보일 수 있음(참조자 API에 until 없음 · 500명 상한) | **계약 공백 — 이번엔 고치지 않는다**(F-737: 서버가 편집 가능 판정한 담당 후보 API, 다음 계약 · BE 작업). 대신 저장이 서버에서 거부되면(403 · 409 · 422) 창을 닫지 않고 서버 이유를 알림으로 — 이미 그렇다면 시험 1건만 |
| TPG6F07-04(높음) — 결재 문서를 볼 수 없는 계정에도 이전 확정본 선택지에 문서 번호 · snap= 노출 | **고친다** — 이전 확정본 선택지의 문서 번호는 DDL 응답(또는 같은 열람 판정)이 번호를 준 경우만. 번호를 못 보면 ‘vN 확정본’(목업 138의 문서 없는 꼴 — 지금 ‘결재 문서 기록 없음’과 같은 처리)으로 ver= 선택, 같은 버전이 snap: · ver: 두 항목으로 나오지 않게. 시험: 볼 수 없는 계정 → 번호 없음 · 이동 주소 ver= · 항목 1개 |
| TPG6F07-05(높음) — /ddl?system=B가 첫 시스템 A의 영역을 엶 | **고친다** — 주소의 system(없으면 지금 시스템 판정)을 먼저 해석하고 그 시스템 안에서 기본 영역을 고른다. 그 시스템에 열 영역이 없으면 빈 상태(다른 시스템으로 가지 않음). 시험: 두 시스템 · ?system=B → B의 영역 |
| 06 · 07 · 08(중간) · 09 · 10(낮음) | 넘김(followups F-738) — 고치지 않는다 |

## 범위
- 처음 작업과 같은 쓰기 범위(apps/web pages/system · ddl · settings + 그 시험). packages/* · apps/api · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/system- apps/web/test/ddl- apps/web/test/settings-`
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(01 · 02 · 04 · 05 각각, 03은 시험 1건).
- E2E: 여유 메모리 6GB 이상이면 보강 파일(처음 지시서대로 가져와 커밋하지 않음) system-g6b12 `-g "012|014|026|027"` · ddl-ms-g6b15 `-g "026|027"`만 `--workers=1`. 아니면 돌리지 않고 보고. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
