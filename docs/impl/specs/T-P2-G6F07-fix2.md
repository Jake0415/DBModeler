역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F07-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F07-fix1.md
작업: T-P2-G6F07 수정 2 — 같은 worktree · 브랜치(t-p2-g6f07 · Jake0415/t-p2-g6f07, 마지막 017a281c)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-03(높음 · 이번 수정의 회귀) — PATCH를 보낸 뒤 창을 닫으면 성공해도 useAlive 검사로 목록 갱신을 건너뜀 → 다시 열면 옛 rev로 시작 · 다음 저장 409(SystemPage.tsx 316) | **고친다** — 서버 쓰기 **성공 결과의 캐시 · 목록 반영은 창이 닫혀도 항상** 한다(창 안 표시 · 알림 · 이동만 닫힌 창이면 건너뜀). 영역 만들기 성공도 같은 원칙(목록 반영은 항상). 시험: PATCH 지연 중 창 닫음 → 성공 → 목록 캐시 새 값 · 다시 열면 새 rev |
| R1-01(높음) — POST 진행 중 · 성공 뒤 후보 조회 중 창을 닫아도 성공 경로가 알림 · 이동 | **함께 고친다**(같은 자리 — 위 원칙대로): 닫힌 창이면 목록 반영만 하고 알림 · 이동은 하지 않는다. 시험 1건 |
| R1-02(높음) — 재진입 때 캐시된 approvalsGet 200으로 번호가 먼저 보임 · 응답 읽기 예외 때 옛 성공값 남음 | 막는 실패 아님(같은 사용자가 이미 본 번호, 열람 권한이 빠지는 경우만) → followups F-738에 더함. 고치지 않는다 |
| R1-04(중간) | F-738에 더함 |

## 범위
- apps/web/src/pages/system/SystemPage.tsx + test/system-page.test.ts만.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/system- apps/web/test/ddl- apps/web/test/settings-`
- RED → GREEN 증거(새 시험 2건). E2E: 여유 메모리 6GB 이상이면 system-g6b12 `-g "012|014|026|027"`만 `--workers=1`(보강 파일 가져와 커밋하지 않음). 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
