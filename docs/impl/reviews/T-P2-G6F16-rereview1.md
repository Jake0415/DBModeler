치명 0 · 높음 1 · 중간 1 · 낮음 0

`outcome: failed` · T-P2-G6F16 재리뷰 1 · `ef280a5b`

- **01 고쳐짐.** `use`, `usageTotal`, `usages`, `impact`에 모두 원본 검사가 걸립니다. 최신 버전의 투영이 맞지 않아도 이전 버전으로 대체하지 않습니다. 정상 투영의 집계 방식은 유지되며, collab 저장 뒤 작업본 투영은 `src_kind = 'work'`로 판정하므로 해시 없이도 집계됩니다. [dict-usage.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/dict/dict-usage.ts:87)
- **02 고쳐짐.** 계획 당시 `state`와 마이크로초를 보존한 `updated_at` 문자열이 모두 같을 때만 `mark`합니다. 결재와 같은 순서인 버전 `FOR SHARE` → 머리 `FOR UPDATE`로 잠급니다. `updated_at`은 DB에서 `NOT NULL`이며 실제 계획 조회에 포함됩니다. [scan.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/worker/src/judge/scan.ts:146) · [judge-stale.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/judge-stale.ts:49)
- **03 고쳐짐.** 상세와 실행이 같은 `approveBlockOf`를 사용합니다. 최종 승인 권한만 있는 신청자는 DA 단계에서 상세에 차단 사유가 없고 실행은 단계 권한 문구로 403을 반환합니다. `self`와 `no_final`의 문구 및 `FORBIDDEN` 매핑도 유지됩니다. [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/approvals.service.ts:598)
- **04 고쳐짐.** `impact.use`와 작업본 건수에서 엔터티 행을 제외합니다. 기존 지적의 건수는 고쳤으며, 이전 버전에만 엔터티 참조가 있을 때 경고가 사라지는 회귀가 있습니다. [doc-impact.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:104)
- **07 고쳐짐.** 항목 반려 직후 `stale`과 outbox 쓰기 실패로 롤백된 직후 `fresh`를 직접 단언합니다. [approvals-g6f16.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/test/integration/approvals-g6f16.test.ts:530)

**[TPG6F16-R1-01] 높음(회귀) · [doc-impact.ts:104](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:104)**  
최신 작업본에서 엔터티 용어 참조를 빼고 열람 가능한 이전 확정본에만 남겨 두면, 삭제 영향의 `warn`이 빈 배열이 됩니다. 수정 전에는 확정본 영향 경고가 나왔습니다. 이번 수정은 상태별 집계에서 엔터티를 빼고 `ent`도 최신 버전에서만 읽습니다. `ApprovalImpactItem.warn`의 이전 버전 영향 안내를 유지하도록, 열람 가능한 전체 버전의 엔터티 참조를 일반 사용 경고에 반영하고 이 경우를 시험에 추가하는 방향을 제안합니다. [결재 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/packages/api-client/contract/fragments/approvals.openapi.json:2810) · [이전 버전 영향 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/test/integration/dict.usage.test.ts:248)

**[TPG6F16-R1-02] 중간(참고) · [doc-impact.ts:71](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:71)**  
`ent`는 ‘아직 쓰는 곳이 있음’과 ‘이름·약어·규격이 바뀜’ 양쪽 판정에 쓰입니다. 후자의 계약은 `use`와 `deps`를 기준으로 삼습니다. 엔터티 참조만으로 규격 변경 경고가 나오는 동작은 수정 전에도 있었으므로 참고로 남깁니다. [결재 계약](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/packages/api-client/contract/fragments/approvals.openapi.json:2810)

새 단언은 네 집계값, 머리 상태, 상세·실행 문구, `use = 0`을 직접 확인합니다. `approvals-unit`은 입력 형식 변경 뒤에도 문구 기대값을 유지합니다. OpenAPI 문서에서 의견과 작성 상태 경로를 포함한 73개 operation을 확인했고, 수정 커밋의 `git diff --check`도 통과했습니다. 시험은 실행하지 않았습니다.