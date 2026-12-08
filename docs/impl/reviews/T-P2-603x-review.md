치명 0 · 높음 2 · 중간 1 · 낮음 0

[TP2603x-01] 높음 · `apps/web/src/pages/model-confirm/modelCheckPort.ts:31`  
문제: `DocView`가 관계의 `noFk`를 읽지 않아 `toDdlExtra`에 FK 제외 사유가 전달되지 않습니다. 부모 PK와 양쪽 물리명이 있는 관계에 FK 짝이 없으면, 제외 사유를 저장해도 화면이 `fkMiss`를 막음으로 표시합니다. 검토 커밋의 서버도 스냅샷에서 `extra`를 구성하지 않아 같은 제외 사유를 놓칩니다.  
근거: T-P2-603x 할 일 1, T-P2-602s 할 일 1, `docView.ts:62`, `snapshot.ts:123`, `ddl.ts:188`, `model-versions.service.ts:346`, `outputs/basis.ts:79`.  
제안: 화면 검증에 `noFk`가 보존되는 `liveItems`를 사용하고, 서버 입력 변환도 조정자에게 연계하세요. FK 제외 관계가 양쪽에서 `fkMiss`를 만들지 않는지 확인하세요.

[TP2603x-02] 높음 · `apps/web/src/pages/model-confirm/useConfirmCtl.ts:89`  
문제: 서버 422를 한 번 받으면 이후 편집으로 화면 검증을 다시 계산해도 이전 `serverItems`가 결과를 덮습니다. 사용자가 오류를 고치면 머리 배지에 예전 막음 수가 남고, 새 막음 항목도 수동으로 ‘다시 검사’를 누를 때까지 패널에 반영되지 않습니다.  
근거: T-P2-603x 할 일 2~4. 422 항목은 `ConfirmPanel.tsx:92`에서 저장되고 문서 변경 후에도 계속 우선합니다.  
제안: 422 결과를 제출한 문서 리비전에 연결하고, 현재 리비전이 바뀌면 최신 화면 검증을 표시하세요.

[TP2603x-03] 중간 · `apps/web/test/model-confirm-wire.test.ts:111`  
문제: 동료 편집 후 배지가 사라지고 PN-38이 열리는지, 422 응답의 메시지가 패널에 표시되는지는 각각 단언합니다. 최초 검증 패널에서는 ‘사원’과 건수 `2`만 확인해 `entDef` 또는 `noPk`가 다른 항목으로 바뀌어도 시험이 통과할 수 있습니다.  
근거: T-P2-603x 시험 절은 `entDef`와 `noPk` 두 항목의 표시를 요구합니다.  
제안: 사원의 ‘정의가 비어 있음’과 ‘PK 지정 필요’ 행을 각각 단언하세요.

`outcome: failed` · `b38d9dc...44eab9a` 정적 검토 및 `git diff --check` 완료. 테스트 미실행.