역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 작업 지시서 docs/impl/specs/T-P2-406c.md, 수정 2 지시서 docs/impl/specs/T-P2-406c-fix2.md(재리뷰 1 원문)
작업: T-P2-406c 수정 3 — worktree t-p2-406c(브랜치 Jake0415/t-p2-406c, 마지막 05be26c)에서 이어서. 아래 재리뷰 2(sol medium, 범위 6eec666...05be26c)의 ‘안 고침(일부)’ 높음 TP2406c-R1-01 하나만 고친다.
모델 · effort: claude-opus-5-5 · high (수정 3 — 새 작업자)
## 조정자 판정
- 막는 실패: TP2406c-R1-01(쓰기 멈춤 중 확정한 속성 입력 유실). 같은 영역 경로는 고쳐졌고, **시스템 전체 보기에서 멈춤이 유지된 채 다른 영역을 열 때**(영역 이동 · 보기 종료 경로) 대기열이 작업을 완료 처리하고 fallback이 조회 전용 가드에서 돌아가 입력이 사라지는 경로가 남았다. 영역 이동 시 입력 보존 경로(TP2406R2-01)에도 멈춤 상태를 처리해, 멈춤이 풀린 뒤 guard · 지문을 다시 검사해 반영하거나 반영할 수 없으면 사용자에게 알리고 입력을 잃지 않게 한다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. ‘고침’ 판정 항목(02 · 03 · 04 · 08)은 손대지 않는다.
- 지적이 사양(목업 · 지시서 · 아키텍처)과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- 수정은 5회까지(속도 규칙) — 이번이 3회째. 다음 재리뷰는 이번에 고친 항목만 본다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck(F-397 환경 오류는 구분해 적음) · npm run lint · 바뀐 경로의 VITEST_MAX_FORKS=2 npx vitest run <경로>
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 3 · opus high · TP2406c-R1-01’.
- 파일은 Write/Edit 도구로 쓰고, 셸 명령은 cd · heredoc 없이 한 줄로(작업자 확인 요청으로 멈추지 않게).
보고: 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 재리뷰 2 원문
치명 0 · 높음 1 · 중간 0 · 낮음 0

- **TP2406c-02 고침.** FK 짝 변경 시 손자 FK 미리보기와 적용에 같은 부모 키의 타입·길이·소수점·도메인을 사용합니다. 부모 키가 바뀌면 미리보기도 다시 계산합니다. [relEdits.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/relEdits.ts:190)
- **TP2406c-03 고침.** 기존 속성의 필수 여부, PK 승격 시 순번, 새 속성 생성 시 부모 키 설명의 변경을 확정 전에 감지합니다. [relOps.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/relOps.ts:427)
- **TP2406c-04 고침.** 중복 해소 확정 중에도 시스템 전체 조회 전용 가드가 유지됩니다. [relStore.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/relations/relStore.ts:70)
- **TP2406c-08 고침.** 관계 종류 메뉴 항목에 초점이 있어도 Alt+1/2/3이 문서 단축키 리스너까지 전달됩니다. [RelTool.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/toolbar/RelTool.tsx:68)
- **TP2406c-R1-01 안 고침(일부) · 높음.** 같은 영역에서 쓰기 멈춤을 해제하면 확정한 입력이 반영됩니다. 시스템 전체 보기에서 멈춤이 유지된 채 다른 영역을 열면, 종료 시 대기열이 작업을 완료 처리하고 `fallback`은 조회 전용 가드에서 반환해 입력이 유실됩니다. TP2406R2-01의 영역 이동 시 입력 보존 경로에도 멈춤 상태를 처리해야 합니다. [SystemView.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/system/SystemView.tsx:102) · [attrQueue.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/attrQueue.ts:63) · [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-406c/apps/web/src/pages/model/ModelPage.tsx:640)

`6eec666...05be26c`의 `git diff --check`는 통과했습니다. 시험 3개 파일은 소스만 검토했고 실행하지 않았습니다.