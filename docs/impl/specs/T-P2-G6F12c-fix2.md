역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12c-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-fix1.md, 목업 docs/ux/mockups/model.html 326 · 342 · 412 부근(workAsk · 완료 확인 창 · 저장 — 목업 = 사양)
작업: T-P2-G6F12c 수정 2 — 같은 worktree · 브랜치(t-p2-g6f12c · Jake0415/t-p2-g6f12c, 마지막 877b23e9)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 이미 있는 worktree · 브랜치에서 이어서 한다. 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 4건 모두 고친다(높음)
| 지적 | 고치는 방향(조정자 추천 — 더 단순한 길이 있으면 그 길로 하고 보고) |
|---|---|
| R1-01 — 삭제만 있는 공동 편집(예: 방금 추가한 속성 실행 취소)은 Yjs 상태 벡터가 그대로라 완료 확인 창의 리비전 검사를 통과(workRules.ts 116) | 리비전을 상태 벡터 대신 **문서 변경 횟수**(Y 문서 `update` 이벤트마다 늘어나는 이 화면의 세는 값 — 내 편집 · 남의 편집 · 삭제 모두 포함)로. 창을 열 때 값 ≠ [확인] 때 값이면 PUT 없이 안내. 시험: 창 연 뒤 삭제만(control.remote로 속성 삭제) → PUT 0회 |
| R1-02(회귀) — 포커스 GET 응답(rev2)이 그보다 먼저 반영된 PUT 결과(rev3)를 workKey 효과 경로에서 덮음(ModelPage.tsx 378 · 404) | 작성 상태를 화면에 반영하는 길을 **한 함수**로 모으고 그 안에서 rev 비교(더 오래된 rev는 버림). 두 경로가 모두 그 함수를 부르게. 시험: GET 지연 → 그 사이 PUT 결과 반영 → GET 도착 → 배지 · 상태는 PUT 결과 그대로 |
| R1-03(회귀) — 포커스 복귀 확인 중 Enter로 확정한 입력이 가드에 막혀 사라짐(ModelPage.tsx 458 · 883) | 확인 중에 들어온 편집은 **버리지 않고 보류**: 확인 결과가 ‘작업 중’이면 그대로 적용(안내 없음), ‘작업 완료’면 목업 workAsk 확인 창 → [편집 시작]이면 보류한 편집 적용 · [취소]면 버림. 목업에 없는 안내 문구(‘작성 상태를 확인했습니다 — 하려던 편집을 다시 하세요’)는 **없앤다**. 시험: 확인 중 이름 입력 + Enter → 작업 중 응답 → 이름 저장됨 · 완료 응답 → 확인 창 → 편집 시작 → 저장됨 |
| R1-04(회귀) — 포커스 재조회가 네트워크 오류 · 403으로 실패하면 영역 쿼리 오류가 상위로 가 편집 화면이 내려감 · 접근 제한 화면으로 이동(ModelPage.tsx 111 · 398 · AreaHead.tsx 38) | 배경 재확인은 **페이지 쿼리를 무효화하지 말고** 따로 읽는다(queryClient.fetchQuery 등 — 실패는 이 함수 안에서 삼킴). 실패하면 화면 · 편집 세션은 그대로, 보류한 편집은 지금 알던 상태 기준으로 처리(작업 중이면 적용). 권한이 정말 바뀐 경우는 기존 경로(쓰기 403 · 세션 재확인 — D-056)가 처리한다. 시험: 재확인 GET 실패(네트워크 · 403) → 편집기 그대로 · 다음 편집 저장 |

## 범위
- apps/web의 pages/model/(ModelPage.tsx · workRules.ts — 필요하면 collab/ 안의 문서 변경 세기만) + 시험. 끌기 · 미리보기 · 분해 · 시스템 홈 · AreaHead는 고치지 않는다(오류가 거기까지 안 가게 하는 쪽으로). packages/* · apps/api · apps/collab · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model- apps/web/test/work-rules.test.ts`
- 바꾼 파일 줄 커버리지 80% · RED → GREEN 증거(4건 각각). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
