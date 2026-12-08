치명 1 · 높음 5 · 중간 2 · 낮음 0

**결과 `failed`** · T-P2-503b `16fdaaf..e56dd96` 정적 리뷰

[TP2503b-01] 치명 · [std-align.service.ts:85](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:85)  
문제: 목록은 영역 열람 권한과 버전 존재만 확인합니다. 결재 중인 버전의 제출본을 볼 권한이 없는 계정에도 해당 버전의 엔터티·속성 이름, 물리명, 판정 결과가 반환됩니다.  
근거: 백엔드 설계 §13.2와 `standardize.html` 144~145줄은 결재 중 버전의 열람을 신청자와 결재선으로 제한합니다.  
제안: 투영과 가져오기 요약을 읽기 전에 기존 결재 문서 열람 판정을 적용하고, 숨겨야 하는 버전은 `404 NOT_FOUND`로 처리합니다.

[TP2503b-02] 높음 · [std-align.service.ts:178](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:178)  
문제: 결과 불명 직후 커밋 행이 아직 보이지 않으면 409가 반환되고 공용 인터셉터가 키를 해제합니다. 이후 첫 요청이 커밋되면 같은 본문으로 재시도해도 변경된 원본을 먼저 비교해 `changeBatchId: null`을 반환할 수 있습니다. 다른 본문도 첫 요청의 지문과 비교할 수 없습니다.  
근거: §503b 4항과 적용 계약은 같은 키·같은 본문에 같은 결과를, 같은 키·다른 본문에 `409 CONFLICT_DUPLICATE`를 요구합니다. 커밋 확인은 현재 RPC 호출 뒤에만 실행됩니다.  
제안: 결과 불명 상태에서도 요청 지문을 유지하고, 재시도 시 원본 재계산보다 먼저 기존 커밋과 지문을 확인합니다. 지연 커밋 뒤 같은 본문과 다른 본문을 각각 검증합니다.

[TP2503b-03] 높음 · [std-align-calc.ts:259](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:259)  
문제: 아직 연결하지 않은 속성도 투영에서 `T-WAIT`, `s: req`로 들어올 수 있어 `wait_term`이 목록에서 빠집니다. 엔터티는 반대로 신청 문서가 이미 연결됐어도 `wait_term`이 노출됩니다.  
근거: §503b 2항, 목업 `standardize.html` 253~254줄, `rules.alignActions`는 신청 연결 여부로 가능한 처리를 구분합니다. 투영의 `s`만으로는 그 여부를 구분할 수 없습니다.  
제안: 실제 연결 여부를 목록 계산에 전달하고, 연결 전후의 속성과 엔터티를 각각 검증합니다.

[TP2503b-04] 높음 · [std-align.service.ts:163](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:163)  
문제: `wait_term` 계산은 요청에 들어온 `docId`가 비어 있는지만 확인합니다. 해당 용어의 진행 중 신청인지 검증하지 않아 미리보기와 적용에서 잘못된 문서 연결을 계산할 수 있습니다.  
근거: D-055 ⑧과 `StdAlignPick` 계약은 `approvalsCreate`가 반환한 진행 중 용어 신청 문서를 연결하도록 정합니다.  
제안: 미리보기와 적용의 공통 계산에서 문서 단계, 용어 종류, 해당 신청 항목을 확인하고 맞지 않으면 `skip: no_doc`으로 처리합니다.

[TP2503b-05] 높음 · [std-align.service.ts:120](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.service.ts:120)  
문제: 같은 엔터티 안에서 속성을 `item_id`로 정렬하므로 모델의 속성 순서와 목록·페이지 순서가 달라집니다.  
근거: §503b 2항과 목록 계약은 엔터티 이름, 엔터티 행 우선, 속성 순서를 요구합니다. 모델 스냅샷의 속성 순서는 `ord`가 우선입니다.  
제안: 투영에서 원본 속성 순서를 읽을 수 있게 하고 페이지를 나누기 전에 적용합니다. ID 순서와 속성 순서가 다른 데이터로 검증합니다.

[TP2503b-06] 높음 · [std-align-calc.ts:89](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align-calc.ts:89)  
문제: 사전에 없는 용어의 제안은 `domainId`를 항상 `null`로 반환합니다. 분류어나 영역 관례로 도메인을 정할 수 있는 행도 제안이 비어 있습니다.  
근거: §503b 2항, `StdAlignProposal` 계약, `standardize.html` 136~141줄의 U-14가 도메인 추정을 요구합니다.  
제안: 분류어와 영역 관례에서 추정한 도메인을 현재 사전의 ID로 연결합니다.

[TP2503b-07] 중간 · [std-align.controller.ts:41](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/src/std-align/std-align.controller.ts:41)  
문제: 생성 OpenAPI에서 다섯 operation의 성공 응답 예시가 모두 빠졌습니다. 계약 시험도 예시를 비교하지 않습니다.  
근거: §503b 1·7항과 `std-align.openapi.json`의 200·202 응답 예시를 생성물과 대조했습니다.  
제안: 조각의 성공 응답 예시를 내보내고 계약 시험에서 비교합니다.

[TP2503b-08] 중간 · [std-align.test.ts:297](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-503b/apps/api/test/integration/std-align.test.ts:297)  
문제: 적용 성공 시험은 호출 횟수와 응답 재사용을 확인하지만 멱등 DB 행의 지문·완료 상태·저장 응답을 확인하지 않습니다. 적용 후 판정 수치도 숫자 타입만 확인합니다.  
근거: §503b 4항과 시험 계획 §1 T4는 멱등 재응답과 적용 후 원본 재판정 결과 확인을 요구합니다. 재구축 시험에는 투영 상태와 감사 행 단언이 있습니다.  
제안: 가짜 포트의 성공 응답 뒤 멱등 DB 행을 조회하고, 판정 수치는 준비한 원본에서 기대하는 값과 비교합니다.

다섯 operation의 `x-perm`·`x-errors`, 9계정 시험표의 영역 권한 기대값, `alignWatch` 전체 키 검사와 문서 순번 변경 시 필드별 재검토는 정적으로 확인했습니다. 명시적 시험 건너뛰기는 발견하지 않았습니다. 단위·통합 시험과 `api:check`는 실행하지 않았고, 커밋 범위에서 RED 실행 증거는 확인할 수 없었습니다.