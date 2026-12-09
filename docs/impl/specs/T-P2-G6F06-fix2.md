역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F06-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F06-fix1.md, 권한 docs/ux/29-rbac-r2.md 60(R-18)
작업: T-P2-G6F06 수정 2 — 같은 worktree · 브랜치(t-p2-g6f06 · Jake0415/t-p2-g6f06, 마지막 3d7259df)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정 — 4건 모두 고친다
| 지적 | 고치는 방향 |
|---|---|
| R1-02(치명) — 체크 해제 뒤 계획 조회가 500 · 네트워크로 실패하면 막힘이 풀리고 옛 armed(옛 seq · alsoRemove)가 남아 해제한 항목이 지워질 수 있음 | 계획 조회가 실패하면 **armed를 비우고 실행을 막은 채** 이유 알림(‘다시 세지 못했습니다 — 다시 고르거나 다시 시도하세요’ 꼴, 다시 시도 동작). 실행은 늘 ‘지금 선택 = 계획의 선택’일 때만. 시험: 해제 → 계획 500 → [취소 확인] 실행 0회 · 다시 시도 성공 → 새 계획으로 실행 |
| R1-04(높음) — 결재 중으로 바뀐 뒤 버전 목록 조회 실패(null)면 isFetched라 옛 행 · 칩이 다시 보임 | 열람 가능이 **확인된** 때만 캐시 행 · 칩 표시. 조회 실패면 숨긴 채 오류 + 다시 시도. 시험: 상태 전환 뒤 버전 조회 실패 → 행 0 · 칩 0 |
| R1-08(높음) — 담당 범위 전체인 모델러는 첫 시스템만 봄 · 조회 전용 사용자의 볼 수 있는 첫 영역을 건너뜀 | 시스템 후보는 공통 inScope(전체 범위 포함) 판정으로, 영역 선택은 **model.edit 권한 + 편집 상태**면 편집 가능 우선, 아니면 볼 수 있는 첫 영역(R-18). 시험: 전체 범위 모델러 · 첫 시스템 영역 없음 → 둘째 시스템 / 조회 전용 사용자 → 볼 수 있는 첫 영역 |
| R1-09(높음 · 회귀) — 앞 시스템에서 영역을 찾았어도 다음 시스템 목록 조회 500이면 404 | 찾은 후보가 있으면 뒤 시스템 조회 실패는 무시하고 그 후보로. 후보가 없는데 조회 실패가 있었으면 404가 아니라 오류 + 다시 시도. 시험 2건 |

## 범위
- apps/web/src/pages/standardize · import-excel + 그 시험만.

## 검사(G1)
- `npm run typecheck`(범위 밖 시험 고정값 오류는 수만 적음) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/standardize apps/web/test/import-excel`
- RED → GREEN 증거(4건 각각). E2E는 돌리지 않는다. 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
