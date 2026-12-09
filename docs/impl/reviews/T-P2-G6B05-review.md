치명 0 · 높음 14 · 중간 0 · 낮음 0

`outcome: failed` · `ab034c9...b99f0ae` 읽기 전용 리뷰. 배정된 66개 ID 모두 시험 제목에 있습니다. 변경 파일은 `e2e/behaviors/model-g6b05.spec.ts` 한 개이며, `git diff --check`는 통과했습니다. Playwright는 실행하지 않았습니다.

[TPG6B05-01] 높음 · e2e/behaviors/model-g6b05.spec.ts:703  
문제 — BH-model-362는 권한 회수 후 버튼이 활성 상태라고 단언합니다.  
근거 — `g6b-ledger.md:15`는 흐리게 표시하고, 누르면 권한 안내 토스트를 띄우도록 결정했습니다.  
제안 — `aria-disabled`와 흐림 표시, 클릭 후 안내 토스트를 함께 확인합니다.

[TPG6B05-02] 높음 · e2e/behaviors/model-g6b05.spec.ts:199  
문제 — BH-model-310은 FK 짝과 토스트를 확인하지만, 새 FK의 타입과 도메인이 실제로 바뀌었는지 확인하지 않습니다.  
근거·제안 — `behaviors/model.json:4356`. 부모 키와 타입·도메인이 다른 컬럼을 골라 변경 후 두 값이 부모 키와 일치하는지 확인합니다.

[TPG6B05-03] 높음 · e2e/behaviors/model-g6b05.spec.ts:290  
문제 — BH-model-321은 `운영 DB`라는 단어와 버튼의 최종 활성만 확인합니다. 영향 내역을 빼거나 버튼을 즉시 활성화해도 통과합니다.  
근거·제안 — `behaviors/model.json:4511`. 운영 DB 행이 바뀌지 않는다는 안내와 시험 데이터의 FK 삭제 영향, 버튼의 초기 비활성 및 이후 활성화를 확인합니다.

[TPG6B05-04] 높음 · e2e/behaviors/model-g6b05.spec.ts:316  
문제 — BH-model-323은 일반 컬럼 삭제만 확인합니다. 그사이 PK·FK가 된 컬럼도 삭제하는 회귀를 잡지 못합니다.  
근거·제안 — `behaviors/model.json:4540`, `model.html:977`. 토스트 액션을 누르기 전에 남겨 둔 컬럼을 PK나 FK로 바꾸고, 실행 후에도 그 컬럼이 남는지 확인합니다.

[TPG6B05-05] 높음 · e2e/behaviors/model-g6b05.spec.ts:457  
문제 — BH-model-327은 창 닫힘과 토스트를 확인하고 바로 실행 취소합니다. 예외 상태와 준수율 갱신이 빠져도 통과합니다.  
근거·제안 — `behaviors/model.json:4595`. 실행 취소 전에 해당 속성의 예외 상태와 미준수 건수 변화를 확인합니다.

[TPG6B05-06] 높음 · e2e/behaviors/model-g6b05.spec.ts:387  
문제 — BH-model-332는 고정된 숫자로 재검사 토스트를 띄워도 통과합니다.  
근거·제안 — `behaviors/model.json:4652`, `model.html:1471`. 검증 패널을 연 뒤 새 막음이 생기도록 모델을 바꾸고, [다시 검사] 후 항목과 집계가 갱신되는지 확인합니다.

[TPG6B05-07] 높음 · e2e/behaviors/model-g6b05.spec.ts:401  
문제 — BH-model-343은 첫 엔터티 선택과 패널 유지까지만 확인합니다. 속성 행 선택과 캔버스 중앙 이동이 빠져도 통과합니다.  
근거·제안 — `behaviors/model.json:4767`, `model.html:1472`. 현재 보기에 없는 엔터티의 속성 항목을 눌러 전체 보기 전환, 해당 속성 선택, 중앙 이동을 확인합니다.

[TPG6B05-08] 높음 · e2e/behaviors/model-g6b05.spec.ts:571  
문제 — BH-model-351의 태그가 붙은 시험은 빈 목록만 검사합니다. 연결 문서를 만든 별도 시험도 링크 개수만 세므로 다른 문서에 연결되거나 단계가 빠져도 통과합니다.  
근거·제안 — `behaviors/model.json:4878`. 연결 용어를 만드는 시험에 BH-model-351 태그를 붙이고 해당 속성 이름, 정확한 `doc` 값, 결재 단계를 확인합니다.

[TPG6B05-09] 높음 · e2e/behaviors/model-g6b05.spec.ts:753  
문제 — BH-model-357은 생성 문서의 참조자·사유·제출 시점 모델 사본을 읽지 않습니다. BH-model-358은 중복 안내만 확인해 새 문서가 함께 생성되어도 통과합니다.  
근거·제안 — `behaviors/model.json:4965`, `model.html:1520`. 문서를 조회해 세 값을 확인하고, 두 번째 요청 뒤 동일 영역·버전의 신청 문서가 한 건인지 확인합니다.

[TPG6B05-10] 높음 · e2e/behaviors/model-g6b05.spec.ts:839  
문제 — BH-model-367은 응답 전체에서 사유 문자열을 찾으므로 회수 이력에 사유가 없거나 문서가 회수 상태로 바뀌지 않아도 통과합니다.  
근거·제안 — `behaviors/model.json:5108`, `model.html:1532`. 문서의 회수 상태와 회수 이력 항목의 사유를 각각 확인합니다.

[TPG6B05-11] 높음 · e2e/behaviors/model-g6b05.spec.ts:887  
문제 — BH-model-369·370은 표의 열림·닫힘과 포커스를 확인하지만, 사전 패널 접힘과 복원을 확인하지 않습니다. 안내 띠와 확대 막대가 계속 보여도 통과합니다.  
근거·제안 — `behaviors/model.json:5136`, `model.html:1585`. 사전 패널을 열어 둔 상태에서 표를 열어 각 요소가 숨는지 확인하고, 닫은 뒤 사전 패널 상태가 복원되는지 확인합니다.

[TPG6B05-12] 높음 · e2e/behaviors/model-g6b05.spec.ts:924  
문제 — BH-model-372는 칩의 눌림 상태와 임의 숫자를 허용하는 개수 문구만 확인합니다. 실제 행이 걸러지지 않거나 표시 한도가 초기화되지 않아도 통과합니다.  
근거·제안 — `behaviors/model.json:5179`, `model.html:1598`. 조건에 맞는 행과 맞지 않는 행을 준비해 표시 결과를 비교하고, 300행을 넘겨 표시한 뒤 칩을 바꾸면 한도가 300으로 돌아오는지 확인합니다.

[TPG6B05-13] 높음 · e2e/behaviors/model-g6b05.spec.ts:958  
문제 — BH-model-377은 실제 논리명 변경을 확인하지 않습니다. BH-model-383도 토스트와 첫 행의 선택 해제만 확인해 필수 값이 적용되지 않아도 통과합니다.  
근거·제안 — `behaviors/model.json:5250`, `:5335`, `model.html:1603`. 변경된 논리명과 표준 상태, 숨긴 행의 기존 값을 확인하고, 일괄 적용 대상 9개 행의 필수 값과 선택 해제를 확인합니다.

[TPG6B05-14] 높음 · e2e/behaviors/model-g6b05.spec.ts:1000  
문제 — BH-model-382 시험과 추적 행은 `비대상 사유를 입력해야 합니다`를 기대하지만 목업은 `비대상 사유를 입력하세요`를 표시합니다.  
근거·제안 — `behaviors/model.json:5321`, `model.html:1613`. 목업 기준으로 추적 문장과 시험 기대 문구를 맞춥니다.