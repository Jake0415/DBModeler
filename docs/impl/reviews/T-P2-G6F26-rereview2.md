치명 0 · 높음 0 · 중간 1 · 낮음 0

T-P2-G6F26 재리뷰 2 · `69f3693c` · outcome `succeeded` · 참고 1건

- **[TPG6F26-R2-01] R1-01 고쳐짐.** 목록 API는 엔터티·속성 행 모두 `listRowOf`를 거쳐 32자 소문자 16진수 `sig`만 반환합니다. 이전 JSON 형식은 필드가 생략되며, 투영의 `sig`를 반환하는 다른 API 경로는 확인되지 않았습니다. 회귀 시험은 실제 저장 경로를 거친 응답에서 문서 ID와 `sig` 필드가 모두 빠지는지 검사합니다. [응답 변환](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/api/src/std-align/std-align-calc.ts:364) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/api/test/integration/std-align.test.ts:321)
- **[TPG6F26-R2-02] R1-02 고쳐짐.** 목록 판정과 이름 즉시 판정 모두 엔터티 ID → 속성 ID로 저장하며, 상태 표시와 필터가 같은 두 단계 조회를 사용합니다. 기존 문자열 키 충돌을 재현하는 시험은 행별 상태와 필터 결과를 확인합니다. [판정 저장 및 조회](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/gridModel.ts:16) · [단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/test/model-g6f08-units.test.ts:424)
- **[TPG6F26-R2-03] 중간 · 참고.** `sig`가 없는 행의 신선도 추적은 여전히 속성 ID만 사용합니다. 두 엔터티가 같은 속성 ID를 쓸 때 둘째 행의 상태만 편집해도, 저장 확인 전 첫 행의 서버 판정이 일시적으로 빠져 상태 표시와 필터가 바뀔 수 있습니다. 부모 커밋에도 같은 경로가 있습니다. D-086 덧붙임 3의 행 구분을 신선도 추적에도 적용하면 이 간섭을 막을 수 있습니다. [신선도 추적](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/gridModel.ts:165) · [판정 선택](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f26/apps/web/src/pages/model/grid/gridModel.ts:187)

정적 재리뷰와 `git diff --check`를 완료했습니다. 테스트는 실행하지 않았습니다.