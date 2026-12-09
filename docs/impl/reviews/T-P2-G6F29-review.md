치명 0 · 높음 3 · 중간 2 · 낮음 0

**TPG6F29-01 · 높음 · [compliance.ts:80](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f29/packages/rules/src/compliance.ts:80)**  
문제: 모델 화면·산출물·결재 기록 모두 `entityTerms`를 전달하지 않아, 연결한 엔터티 용어의 물리명과 테이블명이 달라도 준수로 집계됩니다.  
근거: MD-54는 물리명 불일치를 미준수 사유로 명시합니다. worker는 `rows.ts:55`에서 실제 사전 약어와 비교합니다.  
제안: 실제 호출 경로에서 worker와 같은 용어 비교 결과를 사용하고, 물리명이 불일치하는 사례를 통합 시험으로 확인합니다.

**TPG6F29-02 · 높음 · [CompBar.tsx:29](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f29/apps/web/src/pages/model/CompBar.tsx:29)**  
문제: 사본 화면은 문서 표시만 읽고 산출물은 사본 본문 `extra`까지 병합합니다. `extra`에만 엔터티 `term`과 속성 `s: 'ok'`가 있는 사본은 산출물에서 100%, 모델 화면에서 0%가 됩니다.  
근거: D-074의 화면 간 준수율 일치 기준. `fromSnapshot`은 본문 `extra`를 별도로 보관하며 같은 모델 화면의 `AttrGrid`는 `snapshotExtraOf`로 읽습니다.  
제안: 준수율 막대에도 사본 본문 `extra`를 전달하고 worker와 같은 우선순위로 병합합니다.

**TPG6F29-03 · 높음 · [outputs.service.ts:288](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f29/apps/api/src/outputs/outputs.service.ts:288)**  
문제: 결재 기록은 `stdJudgeMap(run.rows)`를 쓰고 화면과 산출물은 저장된 `s`를 씁니다. `model-versions.test.ts:94`의 신청 모델은 자동 비대상 속성 2개가 있어 결재 기록은 0%·미준수 1이고, 같은 사본의 산출물은 0%·미준수 3입니다.  
근거: MD-55의 평가 대상 기준과 D-074의 판정 단일화. `std-judge.ts:146`은 문서 표시가 없어도 자동 비대상을 판정합니다.  
제안: 결재 재검사는 유지하면서, 표시용 준수율에 같은 기준본의 속성 판정을 사용하고 세 경로의 분모와 미준수 수를 대조합니다.

**TPG6F29-04 · 중간 · [CompBar.tsx:35](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f29/apps/web/src/pages/model/CompBar.tsx:35)**  
문제: 용어 미지정 엔터티만 위반한 모델은 `미준수 1`을 표시하지만, 클릭하면 `미준수 항목이 없습니다`가 나옵니다.  
근거: MD-54로 엔터티 위반이 집계에 들어갔고, `firstBad`는 BH-model-065의 기존 속성 조건만 검사합니다.  
제안: 엔터티만 위반한 경우에도 해당 엔터티로 이동하도록 판정 결과를 연결합니다.

**TPG6F29-05 · 중간 · [outputs-unit.test.ts:109](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f29/apps/api/test/outputs/outputs-unit.test.ts:109)**  
문제: 병합을 설명하는 단언의 `MODEL`에는 본문 `extra`만 있어 덮어쓰기 우선순위를 검증하지 못합니다. `?snap=` 통합 시험도 응답 상태와 오류 코드만 비교합니다.  
근거: 작업 지시서의 확정본·사본 병합 검증과 시험 계획 §1 T2·T4. 현재 이중 병합은 같은 문서 표시를 다시 적용하므로 값 변경은 확인되지 않았습니다.  
제안: 같은 ID에 상충하는 표시를 넣고 문서 표시가 이기는 값과 본문에만 있는 값이 보존되는지 확인합니다.

**outcome `failed`** · `43d017ae` 정적 검토. `git diff --check` 통과. PERMS·가드·서비스 권한 재검사와 rules의 속성 계산식·분모 로직은 변경되지 않았습니다. 통합 기대값 20%·미준수 4와 0%·미준수 1은 각 fixture에 근거하며 기존 단언을 약화하지 않았습니다. 지정 E2E의 50%·미준수 2 기대는 이 커밋에 남아 있습니다. 시험은 실행하지 않았습니다.