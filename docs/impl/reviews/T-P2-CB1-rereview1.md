치명 1 · 높음 0 · 중간 0 · 낮음 0

- **TPCB1-01 — 아님.** 사용자 행이 있으면 결재 상세와 같은 규칙으로 신청자·결재선·이력·역할·범위를 판정한다. 열람 가능한 문서가 없을 때 `doc` 생략과 결재 상세 404를 확인하는 시험이 추가됐다. 사용자 행이 없을 때는 아래 차이가 남는다.
- **TPCB1-02 — 고쳐짐.** 최종 `applied`가 0이면 `checkpointId`는 `null`이다. `before_bulk` 행이 실제로 남아 있는 경우를 시험에서 단언한다.
- **TPCB1-03 — 고쳐짐.** 스텁이 `change_batches.request_key`와 감사 결과를 저장한다. 공용 멱등 기록이 있는 재요청과 그 기록을 지운 뒤의 재요청 모두에서 시점 ID가 같고 RPC·갱신·시점 행 수가 그대로인지 단언한다.
- **TPCB1-04 — 고쳐짐.** 판 2의 `W-UNREG` 행에서 `cand = null`을 확인하고, 판 3 전체 재구축 뒤 DB의 `attr_idx.cand`가 `모를말`인지 단언한다.

**[TPCB1-R1-01] 치명 · [context.ts:139](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-cb1/apps/api/src/std-align/context.ts:139)**  
문제 — 인증을 지난 요청에서 사용자 행이 삭제되면 `openTermDocs`는 요청 시작 시점의 `actor`로 판정해 신청 문서 ID를 반환할 수 있다.  
근거 — 설계 §13.2는 참조와 직접 주소에 같은 열람 판정을 요구한다. `approvals.service.ts:375`는 현재 사용자 행이 없으면 요청을 거부한다.  
제안 — 현재 사용자 행이 없으면 `doc`을 생략하고 이 분기를 회귀 시험으로 확인한다.

**outcome `failed`**. `bfb1868...18031c2`를 정적으로 검토했다. `git diff --check`는 통과했다. 통합 시험은 실행하지 않았다.