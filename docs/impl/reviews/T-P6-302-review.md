# T-P6-302 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 8f8af162..793723c3)

치명 0 · 높음 3 · 중간 2 · 낮음 0

T-P6-302 리뷰 1 · `Jake0415/t-p6-302` · `793723c3` · 지정 diff 14파일

- **[TP6302-01] 높음 · `packages/model-doc/src/validate.ts:43` · F-1195 값 지문이 일부 Yjs 값을 구분하지 못하고 예외를 던진다.** `stable()`의 `JSON.stringify`는 `NaN`과 `null`을 같은 문자열로 만들고 `bigint`에서 예외를 던진다. 이미 손상된 `sec`·`codeId`에 다른 손상 값이 들어와도 같은 값으로 판정될 수 있고, 지문 계산 예외는 정형 검증 결과를 반환하기 전에 발생한다. Yjs 값의 타입을 구분하는 지문을 사용하고, 값 변환 실패도 검증 오류로 처리해야 한다. 근거는 지시서 §할 것 2항의 새 값 검증 요구다.

- **[TP6302-02] 높음 · `apps/collab/src/batch/kinds/restore.ts:61` · F-1672 취소로 삭제하는 보기가 동료 편집 검사에서 빠진다.** 삭제 후보의 ID를 `watch`에 넣지 않아 취소 기준 순번 이후 동료가 보기 이름이나 배치를 고쳐도 삭제할 수 있다. 엔터티가 전부 없어지고 작성한 메모만 남은 보기 역시 삭제되어 화면에서 메모에 접근할 수 없게 된다. 가져오기 묶음이 실제로 만든 보기 ID를 근거로 대상을 좁히고, 삭제 대상 보기를 `watch`에 포함하며, 살아 있는 메모가 있는 보기는 보존해야 한다. 근거는 [백엔드 아키텍처 §13.1의 가져오기 취소와 동료 편집 보호](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/arch/01-backend-architecture-v1.md:317)다.

- **[TP6302-03] 높음 · `apps/collab/src/batch/kinds/checkpoint-restore.ts:173` · G1 파일별 줄 커버리지 기준 미달.** 작업자 보고의 `restore.ts` 61.7%, `checkpoint-restore.ts` 66.1%는 두 파일 모두 80% 미만이다. 신규 시험이 처리기 `build`를 호출하고 주요 분기를 단언하는 것은 확인했다. 이 커밋의 줄별 커버리지 원본은 확인할 수 없어 변경 줄 전체가 실행됐다는 주장은 미검증이다. 두 파일의 줄 커버리지 80%를 충족한 실행 결과를 제출해야 한다. 근거는 [작업 지시서 G1](/D:/project/DBModeler/docs/impl/specs/T-P6-302.md:22)과 [시험 계획 §2](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/impl/03-test-plan.md:42)다.

- **[TP6302-04] 중간 · `apps/collab/src/server.ts:623` · F-1143 과부하 시 재접속이 원본 읽기 대기열에 다시 부하를 준다.** 기본 동시 2건, 대기 5초, 대기열 100건이며, 입장한 요청은 FIFO로 처리된다. 대기열 초과·만료는 `4500 load-failed`로 닫힌다. 웹 클라이언트는 온라인 전환 때 재접속 지연을 초기화하므로, 접속에 성공한 뒤 미확인 갱신이 다시 거절되면 여러 클라이언트가 첫 지연에 맞춰 인증·동기화·원본 읽기를 반복할 수 있다. 과부하 재시도 간격을 분산시키고, 접속 종료로 처리가 불필요해진 요청은 대기열에서 제거하는 방향이 맞다. 대기열의 개수 상한은 확인했으며 실제 메모리 사용량은 미측정이다.

- **[TP6302-05] 중간 · `packages/model-doc/src/atomic.ts:51` · F-1247 편집 이력이 긴 문서는 매 쓰기마다 전체 상태 벡터를 읽는다.** 본문 전체 복사는 줄었지만 `freshClientId`는 매번 원본의 전체 상태 벡터를 인코딩하고 다시 디코딩한다. 새 clientID를 쓰기마다 배정하므로 누적 편집 이력에 따라 이 비용이 커진다. clientID 충돌 검사를 위해 매번 상태 벡터를 직렬화하는 비용을 줄이고, 편집 이력이 누적된 문서의 p95와 상주 사본 메모리를 함께 확인해야 한다.

**추가 확인**

- **F-1247** 일반 로컬·원격 트랜잭션은 `update`로 사본에 전달된다. 진행 중이거나 정리 중인 트랜잭션은 전체 사본 경로를 사용하고, 콜백이 던지면 원본에 적용하기 전에 사본을 버린다. 문서 교체는 객체별 캐시로 분리된다. 이벤트 누락이나 GC·삭제 이력이 겹치는 경우의 동등성은 제출된 증거로 확정하기 어렵다. `128.3 → 0.4ms`는 같은 성능 스펙에서 보고된 300엔터티 속성 편집 수치다. 스펙 변경이 없음을 확인했으며, 전후 실행 로그가 없어 부하·메모리 조건의 동등성은 미확인이다.
- **F-1195 · F-1711 · F-1729** 되돌리기 예외는 서버가 대상 버전의 DB에서 읽은 시점 값에 묶이며, 요청 본문이 예외 값을 지정하는 경로는 발견하지 못했다. 빈 지정은 모양과 길이를 확인한 뒤 지운다. 삭제 상태의 새 참조 사본은 `COLLAB_CHECK_NEW_REFS`의 내용 대조에 포함되고 D-175의 시스템 판정은 그대로다. `std` 허용값 `ok`·`comb`·`unreg`는 API `StdMark`와 일치한다.
- **이동 통합 시험 2건** `p5-103.move.test.ts:156`, `:277`은 `detail`의 정확 일치를 요구한다. `ba18017c`가 두 경로의 응답에 `retry: 'same_key'`를 추가했고, 기준 `8f8af162`와 현재 로컬 `main` 모두 그 커밋을 포함한다. 두 단언과 API 경로를 대조한 결과, 보고된 실패는 이번 diff 이전부터 존재한 기대값 불일치다. `main`에서 시험을 재실행하지는 않았다.
- **실행 보고** 작업자는 가용 메모리 2.6GB에서 성능 시험, 1.1GB에서 `p5-412` 통합 시험을 각각 실행했다고 보고했다. 두 실행은 지시서의 메모리 기준을 충족한 검증으로 인정할 수 없다. 기존 worktree 이름으로 `-Reset -Seed`한 경위와 빈 heredoc 1회는 자진 보고에 근거한다. 이번 리뷰는 파일과 Git 기록만 읽었으며 시험을 실행하지 않았다.
### 조정자 판정(2026-12-18)
- TP6302-01 · 02 · 03 높음 수용 → **수정 1**(T-P6-302-fix1.md, opus-5-5 medium). 03은 G1 바꾼 파일 커버리지 80% 규칙 — 측정 결과 제출(또는 시험 보강).
- 04 → F-1851, 05 → F-1852.
- 이동 통합 2건(p5-103.move.test.ts:156 · 277)은 T-P6-205(ba18017c)가 남긴 옛 기대값 — main에도 있는 기존 실패. apps/collab 범위라 수정 1에서 함께 고침(회차 셈 아님).
- 작업자 자진 보고: 메모리 기준 미만 실행 2번(perf 2.6GB · p5-412 1.1GB) — 그 결과는 인정하지 않음, 수정 1에서 기준 이상으로 다시. worktree-env 이름 · 빈 heredoc 1번 — 기록.

## 재리뷰 1 (gpt-6.2-sol · medium, 793723c3..34f21585)

치명 0 · 높음 1 · 중간 0 · 낮음 0

**[TP6302-RR1-01] 높음 · [validate.ts:65](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/model-doc/src/validate.ts:65) · TP6302-01 미해결**

`Y.XmlHook`은 `Y.Map`을 상속하므로 내용이 같은 `Y.Map`과 지문이 같습니다. `Y.Map`과 `Y.Array`의 `toJSON()`도 내부 공유 타입을 일반 값으로 변환해 중첩된 타입 차이를 없앱니다. 그래서 이미 손상된 `sec`나 `codeId`의 공유 타입이 바뀌어도 검증이 기존 손상으로 처리할 수 있습니다. 수정 지시서 §1은 Yjs에 저장 가능한 값의 타입을 구분하도록 요구합니다. 공유 타입별 태그를 부여하고 원본 자식을 재귀적으로 순회해 지문을 만들며, 최상위와 중첩 타입의 교체를 각각 회귀 시험으로 고정해야 합니다. [수정 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-302-fix1.md)

- **TP6302-02 해결.** 원래 가져오기 묶음의 `item_changes`에 기록된 보기만 삭제 후보로 삼고, 살아 있는 메모가 있는 보기는 유지합니다. 단위 시험은 이 조건과 `watch(view)` 등록을 확인합니다. 새 `batch.import` 통합 시험은 오래된 순번에서 `409 plan_changed`와 보기·엔터티 보존을 확인하고, 최신 순번으로 재요청하면 같은 `grp`로 삭제되는지 확인합니다. 옛 구현에서는 보기를 감시하지 않아 첫 409 단언이 실패하는 경로입니다. [취소 구현](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/src/batch/kinds/restore.ts:84) · [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/test/integration/batch.import.test.ts:176)
- **TP6302-03 해결, 작업자 보고 기준.** 줄 커버리지는 `restore.ts` 100%, `checkpoint-restore.ts` 96.5%, `validate.ts` 99.5%로 세 파일 모두 G1 기준 80%를 넘었습니다.
- **이동 응답 단언 유지.** 두 시험 모두 응답 상태 `409`와 `detail` 전체를 `toEqual`로 비교합니다. `retry: 'same_key'` 추가는 `ba18017c`의 응답 유실 계약과 일치합니다. [첫 번째 단언](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/test/integration/p5-103.move.test.ts:157) · [두 번째 단언](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/collab/test/integration/p5-103.move.test.ts:279)

작업자는 빈 heredoc 1회에 쓰기가 없었으며, 새 `batch.import` 사례의 옛 코드 RED를 단위 RED로 대신했다고 보고했습니다. `793723c3..34f21585`의 변경분을 읽기 전용으로 검토했으며, 시험은 실행하지 않았습니다.
### 조정자 판정(2026-12-18)
- TP6302-02 · 03 해결, p5-103.move 기대값(ba18017c 계약 · toEqual 유지) 확인.
- RR1-01(TP6302-01 미해결 — Y.XmlHook↔Y.Map 같은 지문, toJSON이 중첩 공유 타입을 일반 값으로 바꿈) → **수정 2**(T-P6-302-fix2.md, opus-5-5 medium). 원인이 '종류 구분'을 지시서가 구조로 정하지 않은 데 있어, 수정 2 지시서에 구조(하위 클래스 먼저 태그 · 원본 자식 재귀 · toJSON 금지)를 정했다.

## 재리뷰 2 (gpt-6.2-sol · medium, 34f21585..fd341a1e)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6302-RR1-01 해결.** 커밋 `fd341a1e`는 `toJSON()` 없이 원본 자식을 재귀 순회하고, 하위 클래스부터 구분해 공유 타입별 태그를 붙입니다. `XmlHook`의 이름과 `XmlElement`의 이름·속성도 지문에 포함합니다. 알 수 없는 공유 타입은 지문 생성 실패로 처리되어 새 손상으로 판정됩니다. [validate.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/model-doc/src/validate.ts:80)

추가된 시험 4건은 실제 `validateUpdate` 경로에서 이미 손상된 `sec`·`codeId`의 최상위 및 중첩 타입 교체가 `format` 오류로 거절되고, 동일한 타입과 내용은 허용되는지 단언합니다. 작업자 보고에 따르면 기존 구현에서 3건이 실패했고, XML 요소·프래그먼트 사례는 기존에도 통과했습니다. 지정된 diff를 정적으로 검토했으며 시험은 실행하지 않았습니다. [write-check-p6-302.test.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/model-doc/test/write-check-p6-302.test.ts:116)
### 조정자 판정(2026-12-18)
- RR1-01 해결 → **통과, main 병합**. 구조를 지시서에 정한 수정 2가 한 번에 해결(402 수정 3과 같은 결과).
