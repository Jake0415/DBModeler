# T-P3-021 리뷰 (24732e49 · Sol medium)

치명 0 · 높음 0 · 중간 4 · 낮음 0

- **[TP3021-01] 중간 · [s08-ddl-gate-b.spec.ts:463](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-021/e2e/scenarios/s08-ddl-gate-b.spec.ts:463)**  
  문제 — 종료 명령이 실패해도 `stopImportWorker`가 오류를 삼키고 호출부가 핸들을 비워, 살아 있는 worker를 종료 정리에서 다시 끌 수 없습니다. 근거 — F-512의 worker 정리 요건. Playwright는 앞 훅이 실패해도 다음 복원 훅을 실행합니다. 제안 — 종료 확인 뒤 핸들을 비우고, 종료 실패는 기록하면서 복원은 실행하세요.
- **[TP3021-02] 중간 · [s08-ddl-gate-b.spec.ts:444](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-021/e2e/scenarios/s08-ddl-gate-b.spec.ts:444)**  
  문제 — 목업에 없는 툴팁을 관찰로 바꾼 근거와 새로고침 뒤 SQL 복구 단언은 있습니다. 다만 재조회가 실제로 실패했는지 확인하지 않아, 요청이 발생하지 않아도 관찰 시험이 통과할 수 있습니다. 근거 — F-514와 T-P3-021의 흐름 단언 유지 요건. 제안 — 대상 재조회 요청의 실패를 단언하고 툴팁 문구는 관찰로 남기세요.
- **[TP3021-03] 중간 · [dictionary-g6b08.spec.ts:651](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-021/e2e/behaviors/dictionary-g6b08.spec.ts:651)**  
  문제 — GET 응답 뒤 JSON을 읽고 양수 `usageTotal`을 확인한 시점이 60초를 넘겨도 성공합니다. 근거 — F-822의 전체 경과 상한. 제안 — 양수 사용처를 확인한 시점에도 마감 시간을 검사하세요.
- **[TP3021-04] 중간 · [dict-search-perf.spec.ts:353](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-021/e2e/perf/dict-search-perf.spec.ts:353)**  
  문제 — 첫 `settle()` 뒤에 시계를 시작하지만 그 전에 들어온 자동 이어 받기 응답도 완주에 포함됩니다. 근거 — F-824의 전체 경과 판정. 제안 — 첫 목록 요청 전에 측정을 시작해 완주 판정과 측정 구간을 맞추세요. DOM 상한 48행은 성능 사양의 약 40행, 실측 41행과 조정자 채택 기록에 부합합니다.

**결과 `succeeded`** · `24732e49` 정적 검토. 변경은 지정 범위의 7개 파일이며 DB 직접 삽입 추가는 없습니다. F-403의 잠금 내 시드 복원, F-404의 두 신호 미도착 시 시험 실패, F-405의 접두 근거, F-513의 호출별 실패 기록, F-605의 완료 버튼 진입, F-818의 Oracle 한정을 확인했습니다. F-522는 동기화 판정, 복구 사본 보관·비교, 자동 시점·서버 저장 실패를 다루는 기존 단위·통합 시험을 확인했습니다. Playwright는 실행하지 않았습니다.

### 조정자 판정
- 통과. 중간 4 → F-888 ~ F-891. F-824 DOM 기준 48 채택(23 §6 #3 약 40 · 실측 41 + 20%). F-522 Q-S1 서버 판정 → F-872.
