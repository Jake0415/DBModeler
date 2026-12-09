치명 1 · 높음 3 · 중간 3 · 낮음 0

`outcome: failed` · 검토 범위 `9dff09ba..e6e141ec`

**[TPG6F16-01] 치명 · [dict-usage.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/dict/dict-usage.ts:158)**  
문제 — 열람 판정은 현재 제출 사본으로 하지만, 집계는 영역·버전·상태만 맞춰 판정 투영을 읽습니다. 같은 버전을 재제출하면 새 사본을 볼 수 있는 계정에 이전 사본의 사용 건수가 `use`·`usageTotal`·`impact`로 노출될 수 있습니다. 재제출 시 사본 ID는 바뀌며 이전 투영은 비동기 재구축까지 남습니다.  
근거 — 설계 §13.2, `DictSearchItem.use`·`DictDetail.usageTotal`·`ApprovalImpactItem.use`의 열람 필터.  
제안 — 열람 판정을 통과한 원본과 투영의 원본 종류·사본 해시를 함께 대조하고, 이전 투영이 남은 재제출 사례를 검증합니다.

**[TPG6F16-02] 높음 · [scan.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/worker/src/judge/scan.ts:110)**  
문제 — worker가 미리 계산한 `mark` 계획은 결재 트랜잭션이 머리를 `stale`로 바꾼 뒤에도 재구축 없이 `fresh`로 덮을 수 있습니다. `markJudgeHead`의 갱신 조건은 계획 이후의 상태 변경을 확인하지 않습니다.  
근거 — 작업 지시 10번 F-704. 끝난 사전 신청의 옛 판정이 다시 최신으로 표시될 수 있습니다.  
제안 — `mark`를 계획 당시 머리 상태가 유지된 경우에만 적용하고, 결재 커밋과 교차하는 경우를 검증합니다.

**[TPG6F16-03] 높음 · [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/approvals.service.ts:149)**  
문제 — `approveBlock`은 해당 단계의 승인 자격을 확인하지만 실행 오류는 `NOT_ACTOR`를 신청자 여부와 자기 승인 정책만으로 해석합니다. 최종 승인 권한만 있는 신청자가 자기 문서의 DA 단계에서 승인하면 상세에는 `approveBlock`이 없고 실행은 자기 승인 비허용을 이유로 403을 반환할 수 있습니다.  
근거 — 작업 지시 4번, BH-approvals-108. 상세와 실행에서 같은 자기 승인 차단 사유를 요구합니다.  
제안 — 상세와 실행이 같은 차단 사유 판정 함수를 사용하게 합니다.

**[TPG6F16-04] 높음 · [doc-impact.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:101)**  
문제 — `impact.use`와 경고의 작업본 건수가 속성과 엔터티를 함께 셉니다. 엔터티에만 연결된 사전 항목도 모델 컬럼을 사용 중인 것으로 표시됩니다.  
근거 — 결재 계약 `ApprovalImpactItem.use`·`warn`은 해당 건수를 모델 컬럼 수로 정의합니다.  
제안 — 영향 응답의 컬럼 집계에 속성 행만 포함합니다.

**[TPG6F16-05] 중간 · [doc-impact.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/approvals/doc-impact.ts:95)**  
문제 — 상세에 `docImpact`를 연결하면서 변경 항목마다 모델 버전 열람 판정과 역참조 조회를 반복합니다. 단어·도메인은 의존 항목 조회도 추가됩니다.  
근거 — 작업 지시 5번의 상세 영향 조회와 검토 범위의 항목별 질의 점검.  
제안 — 열람 가능 버전을 응답당 한 번 구하고 항목별 역참조와 의존 항목을 묶어 조회합니다.

**[TPG6F16-06] 중간 · [dict.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/src/dict/dict.service.ts:35)**  
문제 — `forbidHitOf`는 접두 검색에서도 금칙어를 반환할 수 있습니다. 기존 SQL은 접두 검색에서 금칙어 일치와 우선순위를 적용하지 않아, 같은 행에 금칙어 안내가 표시되면서 정렬에는 반영되지 않을 수 있습니다.  
근거 — 사전 계약 `DictSearchItem.forbidHit`, BH-dictionary-025.  
제안 — `forbidHit`을 검색 SQL의 금칙어 일치 판정에서 가져옵니다.

**[TPG6F16-07] 중간 · [approvals-g6f16.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f16/apps/api/test/integration/approvals-g6f16.test.ts:433)**  
문제 — F-704 시험은 실제 worker 훑기·구축으로 회수 후 재판정까지 확인합니다. 항목 반려 직후의 머리 상태와 전이 롤백 시 머리 상태 복원은 검증하지 않습니다.  
근거 — 작업 지시 10번과 F-704의 트랜잭션 검토 범위.  
제안 — 부분 반려 직후 `stale`과 전이 실패 시 상태 복원을 각각 단언합니다.

파일 읽기와 `git diff`로 검토했습니다. `git diff --check`는 통과했고, 의견 오류 코드 집합은 계약 조각과 OpenAPI가 일치했습니다. 기존 통합 시험 두 파일의 변경은 계약 칸 추가에 대응하며 단언을 약화하거나 건너뛰지 않았습니다. 테스트와 생성 명령은 실행하지 않아 실행 결과와 생성 경위는 확인하지 못했습니다.