치명 1 · 높음 1 · 중간 2 · 낮음 0

[TP2602m-01] 치명 · [packages/rules/src/snapshot-hash.ts:74](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/rules/src/snapshot-hash.ts:74)  
문제: `submissionOf`가 참조 사본의 `ref`를 다시 만들면서 `ver`를 버립니다. 원본 확정본 판 번호가 제출본에 저장되지 않아 다음 작업 버전에서도 복원할 수 없습니다.  
근거: T-P2-602m 할 일 4·6, D-050, `docFromBase`의 직전 확정본 복원 경로. 기존 해시 시험은 `canonicalize(toSnapshot(...))`만 검사합니다.  
제안: 제출본에 값이 있는 `ref.ver`를 보존하고, 판 번호가 없는 기존 확정본의 해시와 판 번호가 있는 제출본의 다음 버전 복원을 함께 시험합니다.

[TP2602m-02] 높음 · [packages/model-doc/src/mark-values.ts:30](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/model-doc/src/mark-values.ts:30)  
문제: `ixValue`와 `uksValue`는 배열인지 확인하기 전에 `length === 0`을 검사합니다. `{ length: 0 }` 같은 잘못된 값이 들어오면 `setEntityKeys`가 예외를 던지는 대신 기존 키를 지웁니다.  
근거: 쓰기 함수는 잘못된 입력을 받으면 문서를 그대로 두고 예외를 던져야 합니다. `validate.ts`는 같은 값을 형식 오류로 봅니다.  
제안: 배열 형식을 먼저 검사하고, 잘못된 입력으로 기존 `ix`와 `uks`가 지워지지 않는지 시험합니다.

[TP2602m-03] 중간 · [packages/model-doc/src/std-marks.ts:63](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/model-doc/src/std-marks.ts:63)  
문제: 관계 패널에서 선택한 관계 하나를 넘겨 `xg`를 지우면 같은 묶음의 다른 관계에는 배타 표시가 남습니다. 현재 시험은 호출자가 두 관계를 모두 넘기는 경우만 다룹니다.  
근거: F-498과 BH-model-313의 목업은 선택한 관계와 같은 `xg`를 가진 관계를 모두 해제합니다.  
제안: 선택한 관계를 기준으로 묶음 전체를 한 트랜잭션에서 해제하는 경로를 마련하고, 관계 하나에서 해제를 시작하는 경우를 시험합니다.

[TP2602m-04] 중간 · [packages/model-doc/src/std-marks.ts:95](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-602m/packages/model-doc/src/std-marks.ts:95)  
문제: `toDdlExtra`는 일반 객체를 ID 사전으로 사용해 객체 프로토타입의 특수 속성명과 겹치는 ID의 표시를 누락할 수 있습니다. 문서 구조 검사는 이런 ID도 허용합니다.  
근거: T-P2-602m 할 일 8과 `DdlExtra`는 스냅샷 항목의 표시를 해당 ID로 조회할 수 있어야 합니다.  
제안: 자체 키만 사용하는 사전으로 변환하고, 구조 검사를 통과한 특수 속성명의 ID도 결과에 보존되는지 확인합니다.

결과 `failed`. `e5b74a4...96779fa`를 정적 검토했고 `git diff --check`는 통과했습니다. 테스트는 실행하지 않았습니다.