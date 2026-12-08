치명 0 · 높음 1 · 중간 1 · 낮음 0

- **TP2707f-01 고쳐짐.** `keepBack`은 되살린 엔터티와 삭제 묶음(`grp`)이 같은 관계만 검토한다. 양 끝과 FK 속성을 확인하고, 다른 살아 있는 관계가 같은 자식 FK 속성을 쓰면 기존 관계를 지운 채 둔다. [import-build.ts:239](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/import-build.ts:239)
- **TP2707f-02 고쳐짐.** 기존 ID를 재사용한 관계가 `watch`에 들어간다. 기준 순번 이후 해당 관계만 바뀌면 collab이 관계 ID를 담은 `409 plan_changed`를 반환하는 통합 시험이 추가됐다. [import-excel.ts:83](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/src/batch/kinds/import-excel.ts:83) · [batch.import.test.ts:372](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/test/integration/batch.import.test.ts:372)
- **TP2707f-03 고쳐짐.** 부모·자식·FK 짝이 같은 살아 있는 관계를 먼저 찾아 건너뛴다. 기존 관계의 `imp`를 유지하고 새 묶음의 취소 대상에도 넣지 않는다. [import-build.ts:188](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/import-build.ts:188)
- **TP2707f-04 고쳐짐.** 두 취소 요청 모두 DB의 `created_ids`와 현재 살아 있는 항목을 교차해 삭제 대상을 계산한다. 두 번째 취소는 되살린 관계의 삭제 표시와 DB 상태까지 확인한다. [batch.import.test.ts:329](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/test/integration/batch.import.test.ts:329)

**[TP2707f-R1-01] 높음 · [import-excel.ts:86](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/apps/collab/src/batch/kinds/import-excel.ts:86)**  
문제 — 이번 수정으로 `keepBack`이 파일 밖 자식의 FK 속성도 되살린다. 그 속성만 기준 순번 이후에 편집되면 감시 집합에 ID가 없어 `409 plan_changed` 없이 적용된다.  
근거 — 아키텍처 §13.1의 동료 편집 보호. `keepBack`은 해당 속성의 `del`을 걷고, `item_changes`는 속성 편집을 속성 ID로 기록한다. [import-build.ts:256](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/import-build.ts:256) · [items.ts:39](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/src/items.ts:39)  
제안 — 함께 되살리는 기존 FK 속성 ID도 `attr`로 감시하고, 그 속성만 편집됐을 때 409를 반환하는 시험을 추가한다.

**[TP2707f-R1-02] 중간 · followup · [import-revive-rel-707f.test.ts:181](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/packages/model-doc/test/import-revive-rel-707f.test.ts:181)**  
문제 — 음성 시험에서 반대쪽 엔터티 삭제와 `grp` 불일치가 동시에 성립한다. 한쪽 조건이 빠져도 시험이 통과하며, 다른 관계의 FK 선점도 직접 검증하지 않는다.  
근거 — 엑셀 목업 `keepBack`은 FK 속성이 이미 쓰인 관계를 지운 상태로 돌린다. [import-excel.html:549](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-707f/docs/ux/mockups/import-excel.html:549)  
제안 — 반대쪽 삭제, `grp` 불일치, FK 선점을 각각 독립된 사례로 검증한다.

**outcome `failed`** · 막는 지적 1건. `5a01297...9822f28`을 정적으로 검토했으며 시험은 실행하지 않았다. 지정 경로의 리뷰 원문과 수정 지시서는 작업 트리에서 확인할 수 없어 대화에 제공된 지시를 기준으로 판정했다.