치명 0 · 높음 0 · 중간 1 · 낮음 0

**[TPG6F30-01] 중간 · apps/web/test/model-grid-page.test.ts:365**  
문제: `cleanup()`이 예외를 던지거나 `runOnlyPendingTimersAsync()`가 거부되면 `vi.useRealTimers()`에 도달하지 않아 후속 시험에 가짜 시계가 남을 수 있다.  
근거: `finally` 안에서 화면 정리와 대기 타이머 실행이 모두 성공해야 실제 시계로 복귀한다.  
제안: 정리 작업을 내부 `try`로 감싸고 그 `finally`에서 `vi.useRealTimers()`를 호출한다.

- `[TPG6F26-05]`는 요청이 정확히 6회이고 가상 시간을 18초 더 진행해도 6회임을 단언한다. 포커스 뒤 요청이 7회 이상으로 늘고 서버 판정 `예외`가 표시되는 단언도 유지됐다. 시간을 100ms씩 `act`로 진행해 각 구간의 React 업데이트를 반영한다.
- `[BH-login-010]`은 문구, `aria-invalid`, `aria-describedby`, 포커스, 비움을 한 `waitFor`에서 확인한다. 전송 ID `tadm` 단언도 유지됐다.
- `96ee2a6f`까지 변경된 파일은 시험 2개뿐이다. 읽기 전용으로 검토했으며 부하 재현이나 시험 실행은 수행하지 않았다.

**outcome** `succeeded`