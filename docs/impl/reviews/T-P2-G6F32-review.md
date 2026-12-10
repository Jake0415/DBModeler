치명 0 · 높음 0 · 중간 2 · 낮음 0

**[TPG6F32-01] 중간 · [scripts/trace-test.mjs:115](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f32/scripts/trace-test.mjs:115)**  
문제: `VITEST_MAX_WORKERS=8`이 설정된 환경에서는 실제 동시 상한이 8이어도 `meta.json`에 기본값 3이 기록된다.  
근거: Vitest 5.1.2는 설정을 읽은 뒤 `VITEST_MAX_WORKERS`를 적용한다. 작업 지시서 항목 2는 실행에 적용된 값을 기록하도록 요구한다.  
제안: 단위 러너와 메타데이터에 같은 환경 변수 우선순위를 적용하고, 두 변수가 함께 설정된 경우를 검증한다.

**[TPG6F32-02] 중간 · [scripts/test/scan-images.test.ts:212](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f32/scripts/test/scan-images.test.ts:212)**  
문제: 자식 프로세스 25회와 단독 7.1초는 기존 5초 초과를 설명한다. 공통 20초를 넘어 60초가 필요한 근거는 확인되지 않았다.  
근거: 작업 지시서 항목 4는 공통 설정으로 해결되는지 확인하도록 요구한다. 이 변경은 기존 단언을 유지하지만, 해당 시험의 20~60초 실행 지연은 허용한다.  
제안: 단위 시험을 병렬 실행할 때 이 사례의 소요 시간을 확인하고, 20초를 넘긴다면 관측값을 근거로 예외를 정한다.

기본 경로에서 G1은 동시 2, G4와 `trace:test`는 동시 3이며 공통 제한은 20초다. 통합 설정과 러너 종료 코드·실패·건너뜀 판정은 유지된다. `vitestLimits`는 기존 판정에 영향을 주지 않는다.

결과 `succeeded` · `732e1545`까지 정적 검토. 시험은 실행하지 않았다.