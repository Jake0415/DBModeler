역할: collab
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-403b.md, 수정 1 지시서 docs/impl/specs/T-P2-403b-fix1.md(처음 리뷰 원문)
작업: T-P2-403b 수정 2 — worktree t-p2-403b(브랜치 Jake0415/t-p2-403b, 마지막 9c823e7)에서 이어서. 아래 재리뷰 1(sol medium, 범위 8abba2c...9c823e7)의 **‘안 고침’ 높음 + 새 지적(R1-, 이번 수정이 만든 회귀 · 치명)**을 고친다.
모델 · effort: claude-opus-5-5 · medium
## 조정자 판정
- 막는 실패: 아래 원문의 ‘안 고침’ · ‘안 고침(일부)’ 항목과 R1- 항목 전부. ‘고침’ 항목은 손대지 않는다.
- 각 항목마다 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
- 지적이 사양(목업 · 지시서 · 아키텍처)과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
- 수정은 5회까지(속도 규칙) — 이번이 2회째. 다음 재리뷰는 이번에 고친 항목만 본다.
## 검사(수정 회차 — 실패했던 시험 + 고친 범위만)
- npm run typecheck(F-397 환경 오류는 구분해 적음) · npm run lint · 바뀐 경로의 VITEST_MAX_FORKS=2 npx vitest run <경로> · npm run test:integration(collab · model-imports 관련 파일)
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 2 · opus medium · 지적 ID’.
보고: 지적 ID마다 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 재리뷰 1 원문
치명 0 · 높음 4 · 중간 0 · 낮음 0

- **TP2403b-01 고침** — 커밋 응답이 끊기면 쓰기 문을 닫은 채 DB를 확인하고, 저장 행이 있으면 문서에 반영하고 확인할 수 없으면 문서를 무효화한다. 동시 재시도 회귀는 아래에 기록했다. [run.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/batch/run.ts:137)
- **TP2403b-02 고침** — 대기 중인 B가 시간 초과돼도 A가 끝날 때까지 C가 기다린다. A의 쓰기 문을 기다리던 편집이 풀리는지 확인하는 시험이 추가됐다. [doc-ctl.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/doc-ctl.ts:684)
- **TP2403b-03 고침** — 대상 문서와 같은 시스템의 다른 영역 작업본에서 논리명·물리명을 다시 검사한다. 다른 영역의 충돌은 시스템 잠금 아래 확인하며, 통합 시험은 409와 저장 0건을 단언한다. [import-excel.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/batch/kinds/import-excel.ts:107)
- **TP2403b-04 안 고침 · 높음** — 작업본을 순번 N에서 읽은 뒤 편집 이력을 읽기 전에 동료가 N+1을 저장하면, 상한 없는 이력 조회가 삭제 집합을 줄인다. 미리보기 순번도 N이면 집합 비교를 건너뛰고 나머지 취소가 성공할 수 있다. UX 26 §8-1에 맞게 문서와 편집 이력을 같은 순번으로 제한해야 한다. [model-imports.service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/api/src/model-imports/model-imports.service.ts:457)
- **TP2403b-05 고침** — 가져오기 밖에서 추가한 살아 있는 속성이 있으면 부모 엔터티를 보존한다. 미리보기와 실행이 같은 삭제 집합 계산을 사용한다. [model-imports.service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/api/src/model-imports/model-imports.service.ts:588)
- **TP2403b-06 고침** — 되살릴 엔터티의 기존 속성 ID를 감시 집합에 포함한다. 추가 시험은 감시 집합을 직접 확인한다. [import-excel.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/batch/kinds/import-excel.ts:75)
- **TP2403b-07 안 고침 · 높음** — 같은 재시도가 최초 상태를 읽은 직후 원래 RPC가 커밋하면, 재시도는 복구 분기를 건너뛰고 행 잠금 뒤 이전 `If-Match`로 409를 받는다. 작업 지시서 할 일 7에 맞게 잠금 후 최신 상태에서도 적용·취소의 완료 결과를 확인해야 한다. [model-imports.service.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/api/src/model-imports/model-imports.service.ts:176)
- **TP2403b-08 안 고침 · 높음** — 소켓이 닫혀도 처리기를 추적하지만, 두 번째 대기 기한을 넘기면 커밋·롤백·문서 반영의 완료 확인 없이 종료 정리를 시작한다. 작업 지시서 할 일 2에 맞게 취소 후 처리기의 종료를 확인한 뒤 문서와 풀을 정리해야 한다. [server.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/server.ts:479)
- **TP2403b-R1-01 높음** — 새 빠른 재응답 경로는 최초 요청이 DB 커밋을 끝내고 아직 문서에 반영하기 전에도, 순번 차이만 보고 정상 문서를 무효화해 접속자를 끊을 수 있다. 아키텍처 §13.1의 반영 순서에 맞게 활성 묶음이 쓰기 문을 놓은 뒤 순번을 다시 확인해야 한다. [run.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-403b/apps/collab/src/batch/run.ts:67)

`8abba2c...9c823e7`을 정적으로 검토했다. 시험 코드는 읽었으며 실행하지 않았다.