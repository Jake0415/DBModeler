# T-P6-404 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, 7d8cd819..26a78746)

치명 0 · 높음 2 · 중간 4 · 낮음 0

T-P6-404 리뷰 1 · `26a78746`

**[TP6404-01] 높음 · [collab/session.ts:424](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:424) · 해소 창이 송신 제한 복구까지 멈춥니다.** 창을 열기 전에 보낸 편집에 `rate-limited`가 돌아오면, 새 연결이 준비돼도 `deferred`가 `rateHeld` 재전송을 막습니다. `rateHeld`가 남는 동안 편집기가 조회 전용으로 유지되어 창을 닫을 때까지 편집할 수 없습니다. F-1770과 F-517 판정은 해소 창이 열린 동안 다른 편집을 허용합니다. 이미 보낸 편집의 재시도와 창을 연 뒤 생긴 편집을 구분해, 재접속 후 앞선 편집만 복구하고 새 편집은 창이 닫힐 때까지 보류해야 합니다. [F-517 판정 §6](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/35-mockup-corrections-p6.md:43)

**[TP6404-02] 높음 · [collab/session.ts:438](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:438) · 보류한 편집을 합치면서 정상 편집까지 저장에 실패할 수 있습니다.** 창을 닫으면 보류한 모든 편집을 크기 확인 없이 갱신 한 건으로 보냅니다. 각각은 서버 상한 이하여도 합친 갱신이 기본 1 MiB를 넘으면 서버가 전체를 거부하고 세션이 종료됩니다. 창을 닫으면 보류 편집을 저장한다는 BH-model-036을 충족하려면, 개별 편집과 관계·FK 확정의 원자성을 유지하면서 서버가 수용할 수 있는 단위로 순서대로 보내야 합니다. [BH-model-036](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/impl/trace/behaviors/model.json:507) · [서버 크기 검사](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/src/server.ts:574)

**[TP6404-03] 중간 · [collabPort.ts:306](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collabPort.ts:306) · 메모리 포트의 이전 ACK가 보류 중 편집까지 저장합니다.** `ackDelay`가 있는 편집 직후 창을 열고 다시 편집하면 기존 타이머가 살아 있습니다. 타이머가 실행되면 `land()`가 최신 문서 전체를 저장 기준본으로 복사하고 미저장 건수를 0으로 만듭니다. ACK가 예약될 때의 갱신만 확인하고, 창을 연 뒤의 편집은 닫힐 때까지 미확인으로 유지해야 합니다.

**[TP6404-04] 중간 · [AreaHead.tsx:52](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/ddl/AreaHead.tsx:52) · 표준 맞추기와 용어 자동분석의 범위 밖 문구가 공통 목업과 다릅니다.** 빈 `scope`와 버튼 구성은 일치하지만, 두 화면은 각각 화면 이름을 `what`으로 넘깁니다. 공통 목업은 이 경로에서 ‘이 화면’을 표시합니다. DDL과 산출물의 전용 문구를 유지하면서 두 화면의 영역 거부에는 공통 문구를 적용해야 합니다. 모델의 범위 밖 영역 주소는 기존 첫 영역 안내로 처리됩니다. [공통 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/assets/app.js:999)

**[TP6404-05] 중간 · [sessionIdentity.ts:59](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/session/sessionIdentity.ts:59) · 오류 화면에서 401이 나면 이전 계정의 `me`가 캐시에 남습니다.** `SessionGate` 경로는 401과 같은 흐름에서 다른 조회·변경 캐시를 비우고 로그인 화면에서 `me`를 정리합니다. 같은 `useMe`를 쓰는 오류 화면은 401 뒤에도 셸 없는 오류 화면에 머물러 로그인 화면의 정리가 실행되지 않습니다. 401 결과를 화면 분기에 전달하면서 만료된 `me` 데이터도 제거하고, 401 이벤트에서 조회·변경 캐시를 함께 단언해야 합니다. 현재 시험의 변경 캐시 단언은 로그인 화면의 정리만으로도 통과할 수 있습니다. [오류 화면 분기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/ErrorPage.tsx:294) · [401 단언](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/test/session-gate.test.ts:94)

**[TP6404-06] 중간 · [s07-scope-403.spec.ts:140](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/scenarios/s07-scope-403.spec.ts:140) · 보강한 E2E가 범위 밖 시스템 이름의 노출을 허용합니다.** s07은 시스템 이름을 포함한 `what`도 통과시키고, s08도 그 값을 기대값으로 받아들입니다. F-1769 목업과 D-123 ⑤에 맞춰 영역 주소에서는 `what`을 `DDL` 또는 `산출물`로 고정하고, 오류 화면에서 범위 밖 시스템 이름과 코드가 모두 빠졌는지 단언해야 합니다. [s08 기대값](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/scenarios/s08-ddl-gate-b.spec.ts:410) · [F-502 판정 §5](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/35-mockup-corrections-p6.md:34)

**검증 범위** · 지정 diff를 읽기 전용으로 검토했습니다. 빈 `scope` 링크는 고정된 내부 경로와 `URLSearchParams`를 사용하며, 열린 리다이렉트나 마크업 주입 경로는 발견하지 못했습니다. 모델의 일반 이탈과 세션 만료 경로에는 세션 종료 전 미확인 편집을 복구 사본에 담는 처리가 있습니다. 추가된 협업 시험은 정상 연결에서 보류·해제만 확인하므로 원격 변경 충돌, 재접속, 이탈, 만료는 실행으로 확인되지 않았습니다.

**환경** · 작업자 보고상 s07·s08은 세 차례 모두 보강 단언에 도달하지 못해 미검증입니다. 기존 BH-model-036 E2E도 미실행이며, 창을 연 채 별도 편집을 만드는 단계가 없습니다. 작업자는 병합이 끝난 T-P6-207 worktree DB를 `-Drop`으로 삭제했다고 보고했습니다. 이번 리뷰에서는 파일 수정, 커밋, 시험 실행을 하지 않았습니다.
### 조정자 판정(2026-12-18)
- 높음 01 · 02 → **수정 1**(T-P6-404-fix1.md, opus-5-5 medium). 03(중간)은 같은 원인(저장 미룸 구조)이라 수정 1에 함께. 구조를 지시서에 정함: 창 연 뒤 새 편집만 원래 갱신 단위로 보류 · 닫을 때 하나씩 순서대로 기존 송신 길 · rateHeld/unsent/inflight 복구는 미룸과 무관.
- 04 → F-1861, 05 → F-1862, 06 → F-1863. s07 · s08 · BH-model-036 E2E는 수정 1에서 실행.

## 재리뷰 1 (gpt-6.2-sol · medium, 26a78746..282e7f92)

치명 2 · 높음 2 · 중간 0 · 낮음 0

**[TP6404-RR1-01] 치명 · `session.ts:453`**  
창을 열기 전 `unsent`가 2건 이상이면, 그 송신의 `afterSent`가 같은 Yjs 정리 단계에서 보류 갱신을 이어 보냅니다. 바깥 `Y.applyUpdate`가 반환되기 전까지 `nextK`가 `unsent` 건수로 남아, 보류 갱신 1건의 ACK가 여러 건을 차감합니다. 마지막 갱신이 서버에 닿기 전에 끊기면 미저장이 0으로 표시될 수 있고, 이때 화면을 떠나면 복구 사본에서도 빠집니다. 수정 방향은 ACK 차감 건수를 프레임마다 확정하고, 보류 갱신마다 1건만 차감하는 것입니다. [송신 건수 설정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:453) · [복구 사본 생성 조건](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:864)

**[TP6404-RR1-02] 치명 · `session.ts:684`**  
창을 열기 전 송신한 편집의 `rate-limited` 응답이 창 안에서 새 편집을 한 뒤 도착하면, `pre`에서 만든 재시도 갱신이 `state.held`에도 들어갑니다. 재시도 ACK 전에 세션이 만료되거나 이탈하면 `keepSource()`가 그 값을 우선 반환합니다. 복구 사본은 반환된 갱신으로 비교 대상을 고르므로, 별도 항목에 한 창 안 편집은 복구 비교에서 빠집니다. 수정 방향은 재전송 범위에는 `pre`를 쓰고, 복구 사본에는 UI 문서와 서버 확인본의 차이 전체를 쓰는 것입니다. [빈도 제한 처리](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:684) · [복구 비교 대상 계산](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/recover/keep.ts:144) · [수정 지시서](<D:/project/DBModeler/docs/impl/specs/T-P6-404-fix1.md>)

**[TP6404-RR1-03] 높음 · `session.ts:474`**  
보류 갱신을 `waitList`에 남겨 두는 방식은 아직 전송을 시작하지 않은 항목의 순서와 크기를 보존합니다. 이미 소켓에 넘겼지만 서버에 닿지 않은 항목은 다음 연결의 `SyncStep2`에서 합쳐집니다. 예를 들어 각각 600 KiB인 갱신 두 건이 서버에 닿기 전에 끊기면, 재접속 응답이 기본 1 MiB 상한을 넘어 `update-too-large`로 거부됩니다. 수정 방향은 미확인 보류 갱신의 원래 단위를 재접속까지 유지하고, 서버에서 확인된 범위를 제외한 뒤 순서대로 재전송하는 것입니다. [보류 갱신 전송](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:474) · [서버 크기 제한](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/collab/src/server.ts:574) · [BH-model-036](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/impl/trace/behaviors/model.json:507)

**[TP6404-RR1-04] 높음 · `session.ts:457`**  
창을 열기 전 오프라인에서 삭제한 항목을 다른 사용자가 먼저 서버에서 삭제하면, 재접속 뒤 그 삭제를 적용해도 Yjs가 `update` 이벤트를 내지 않습니다. 이 경로는 `unsent`를 비운 뒤 `afterSent`를 기다리므로, 창을 닫아도 연결이 정상인 상태에서 보류 목록이 멈출 수 있습니다. 수정 방향은 보낼 변경이 없는 경우에도 앞선 편집의 확인 상태를 정리하고 보류 목록 처리를 재개하는 것입니다. [오프라인 편집 전송](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:450) · [BH-model-036](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/impl/trace/behaviors/model.json:507)

**기존 지적과 시험 보강.** TP6404-01은 창을 열기 전 편집과 이후 편집을 분리했으나 위 복구 경로가 남았습니다. TP6404-02는 정상 연결에서 갱신별 전송을 확인했고 재접속 시 크기 문제가 남았습니다. TP6404-03은 메모리 포트가 예약 시점의 갱신과 건수만 ACK 처리하도록 수정됐습니다. `collabFake`와 단위 시험은 합산 상한 초과, 개별 프레임 상한 준수, 순서, 최종 저장을 단언합니다. BH-model-036 E2E는 창이 열린 동안 서버본이 이동 상태를 유지하고, 확정 후 되돌리기와 관계·FK가 저장되는지 확인합니다. 끊김 단위 시험은 첫 보류 갱신을 보내기 전에 연결을 닫는 경우를 다룹니다. [단위 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/test/model-collab-units.test.ts:198) · [BH-model-036 E2E](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/e2e/behaviors/model-p3cov.spec.ts:391)

`26a78746..282e7f92`를 읽기 전용으로 검토했습니다. 시험은 실행하지 않았습니다. s07·s08 22건과 BH-model-036 1건 통과는 작업자 보고입니다.
### 조정자 판정(2026-12-18)
- 치명 2(RR1-01 ACK 차감 · RR1-02 복구 사본) → 막는 실패. RR1-03(TP6404-02 부분 해결 — 재접속 step2 합침) · RR1-04(수정 1의 afterSent 연쇄가 만든 멈춤 — 회귀) → 막는 실패 → **수정 2**(지시서 T-P6-404-fix2.md — 설계 하위 에이전트가 지금 코드에서 잡은 구조: 송신 장부 · pump · rewire · 복구 사본 = ui와 확인본 차이 전체).

## 재리뷰 2 (gpt-6.2-sol · medium, 282e7f92..4d8c09a5) · 2026-12-18

치명 1 · 높음 0 · 중간 0 · 낮음 0

**[TP6404-RR2-01] 치명 · [session.ts:498](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/model/collab/session.ts:498)**

보류 편집을 재전송할 때 Yjs `update` 이벤트가 없으면 `settle()`이 그 편집을 확인된 것으로 처리합니다. 선행 변경이 없어 Yjs가 편집을 내부에 보류할 때도 같은 경로를 탑니다. 다른 사용자의 미커밋 설명을 덮어쓴 뒤 두 변경의 ACK 전에 서버를 재시작하는 경우를 재현했습니다. `282e7f92`에서는 내 설명이 서버에 저장됐고, `4d8c09a5`에서는 서버에 원래 설명이 남았는데도 화면은 미저장 0과 저장 완료를 표시했고 `keepSource()`는 `null`을 반환했습니다. 이 경우 창을 닫은 뒤 보류 편집을 저장해야 한다는 BH-model-036을 어깁니다. [BH-model-036](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/impl/trace/behaviors/model.json:507)

`settle()`은 서버가 이미 가진 것으로 확인된 갱신에만 적용해야 합니다. 선행 변경이 빠진 갱신은 송신 장부와 복구 사본에 남기고, 필요한 선행 변경을 확보한 뒤 크기 상한을 지키며 재전송해야 합니다.

**이전 지적**

- **RR1-01 고침** · 마지막 보류 프레임의 ACK가 빠지면 미저장 1과 복구 사본이 남습니다.
- **RR1-02 고침** · 재시도 전 `keepSource()`와 `state.held`에 창 전 편집과 보류 편집이 모두 남습니다. 새 연결의 서버 갱신은 첫 2단계 ACK에서 `base`에 반영합니다.
- **RR1-03 고침** · 재접속 시 미확인 보류 편집을 원래 단위로 다시 보내며, 지정 시험에서 크기 상한을 넘지 않습니다.
- **RR1-04 고침** · 서버에 이미 반영된 같은 삭제를 정리하고 뒤따르는 보류 편집을 전송합니다.

**구조 차이 판정** · `pump()` 종료 후 표시는 호출 경로에서 갱신합니다. rate 재시도 뒤 루프를 계속 도는 경로는 대기 중 창을 닫는 별도 시험에서 프레임 순서와 저장 완료를 확인했습니다. `extra`까지 펼치는 순회는 장부 안쪽의 보류 프레임도 검사합니다. `retry()`의 `disconnect()` → `rewire()` 순서에서는 추가 회귀를 확인하지 못했습니다.

**검증** · 지정 회귀 시험은 `282e7f92`에서 4건 모두 예상대로 실패했고, `4d8c09a5`에서는 `model-collab-units.test.ts` 85건이 모두 통과했습니다. 새 회귀는 파일 변경 없이 별도 메모리 시험으로 두 커밋에서 비교했습니다. `session.ts` 커버리지 줄 100%·분기 89.3%는 작업자 보고 수치입니다. 독립 측정은 임시 잠금 파일 생성 권한 오류로 막혔습니다. E2E는 실행하지 않았으며, 코드 검토에서 이번 변경이 BH-model-017 승인 토스트 실패로 이어지는 경로는 확인하지 못했습니다.

### 조정자 판정
- RR1-01 ~ 04 고침. RR2-01 치명(이번 수정이 만든 회귀 — 의존 갱신이 빠져 Yjs가 보류한 편집을 settle이 확인 처리) → 수정 3(Codex gpt-6.3-astra high, D-153). BH-model-017 E2E 실패는 F-1855(기존).

### 원인 점검(수정 3 뒤 — 조정자, 2026-12-18)
- 사양 · 계약 · 의견 충돌 아님. 원인은 크기 · 복잡도: session.ts 송신 장부가 Yjs 보류(pendingStructs) · 재연결 · 크기 상한 · 창 보류를 한꺼번에 다뤄 회차마다 새 경계(재리뷰 2는 수정 2가 만든 회귀)가 나옴. 수정 2부터 지시서에 구조를 정했고 수정 3은 불변식으로 정함 — 계속(제품 작업 5회까지). 재리뷰 3은 Astra 6.3 high(D-166).

## 재리뷰 3(Astra 6.3 high, 2026-12-18) — 8d9ad6d5

치명 0 · 높음 2 · 중간 0 · 낮음 0

**[TP6404-RR3-01] 높음 · `apps/web/src/pages/model/collab/session.ts:154`**

- 문제 — `nextPre()`가 선행 변경을 Yjs 구조 하나씩 분리하면서 엔터티 생성의 원자성이 깨집니다. B가 새 엔터티를 만들고 A가 설명을 편집한 뒤 ACK 전에 서버를 재시작하면 첫 복원 프레임에 `id`가 없어 `missing-id`로 거부됩니다.
- 근거 — 수정 3 불변식 ③, `apps/collab/src/doc-ctl.ts:503~514`. 메모리 서버에 `validateUpdate()` 검증을 적용해 거부와 미저장 1을 재현했습니다.
- 고칠 방향 — 선행 변경을 서버 구조 검증을 통과하는 완전한 단위로 구성하고, 보류 편집과 분리해 전송합니다.

**[TP6404-RR3-02] 높음 · `apps/web/src/pages/model/collab/session.ts:576`**

- 문제 — 분할한 선행 프레임이 `rate-limited`로 거부되면 860행의 재시도 경로가 `pre` 전체 차이를 다시 합칩니다. 각각 540,000바이트인 선행 값 두 개로 재현한 결과 재시도 프레임이 1,080,044바이트가 되어 `update-too-large`로 거부됐습니다.
- 근거 — 수정 3 불변식 ③, TP6404-02, `apps/collab/src/server.ts:574~579`.
- 고칠 방향 — 전송 제한 뒤에도 선행 변경을 새 연결의 상태 벡터 기준으로 다시 분할하고, 각 프레임의 1 MiB 상한을 유지합니다.

**이전 지적 TP6404-RR2-01 — 고침.** 지정한 B의 미커밋 설명 → A의 덮어쓰기 → ACK 전 서버 재시작 → 재연결 → 창 닫기 순서에서 A의 값이 영구 저장되고 ACK 전까지 미저장과 복구 사본이 유지됐습니다.

**검증** — `8d9ad6d5`의 `model-collab-units.test.ts` 88건 전부 통과(종료 코드 0). 추가 메모리 시험은 원래 재현 1건 통과, 위 회귀 2건 실패입니다. 기존 RR1-01~04와 TP6404-01~03 시험은 통과했습니다. E2E는 독립 실행하지 않았으며 파일 변경은 없습니다.

### 판정(조정자)
- RR2-01 고침. RR3-01 · 02는 수정 3이 만든 회귀(높음) → 막는 실패 → 수정 4(Astra 6.3 high, docs/impl/specs/T-P6-404-fix4.md). 구조: 선행 프레임 단위 = 서버가 이미 검증한 원래 송신 단위(구조 하나로 자르지 않음), 재시도도 같은 함수 · 상한 유지.

- 수정 4 중 사양 변경(조정자, 작업자 질문 msg_327af97944b0): RR2-01 시험(:408)의 '경계 없는 1.08 MB 선행 변경 분할 저장' 기대를 '보관 · 복구 사본 · 저장 실패 안내'로 바꿈. 경계 있는 원래 두 프레임은 저장 유지. F-1887.

## 재리뷰 4(Astra 6.3 high, 2026-12-18) — 3445c65c · e6668e76

치명 0 · 높음 3 · 중간 0 · 낮음 0

**[TP6404-RR4-01] 높음 · `apps/web/src/pages/model/collab/session.ts:570`**

- 문제 — B의 첫 설명 변경을 A가 첫 동기화로 받고, 두 번째 설명 변경을 개별 프레임으로 받은 뒤 A가 설명을 덮어씁니다. ACK 전 서버를 재시작하면 두 번째 프레임의 선행 변경이 없다는 이유로 복원을 중단합니다. 서버에는 원래 설명이 남고 미저장 1건으로 멈춥니다.
- 근거 — 수정 4 구조의 경계 없는 선행 변경 복원 규칙, 수정 3 불변식 ③. 전체 변경은 1 MiB 이하입니다.
- 고칠 방향 — 개별 프레임에 필요한 첫 동기화 변경을 먼저 복원할 수 있도록 처리합니다. 현재는 583행의 차이 복원 경로에 도달하지 못합니다.

**[TP6404-RR4-02] 높음 · `apps/web/src/pages/model/collab/session.ts:567~570`**

- 문제 — B가 설명을 변경하고 A가 보류 편집으로 덮어쓴 뒤 B가 다시 덮어씁니다. ACK 전 서버를 재시작하면 `restorePre()`가 A의 편집을 참조하는 B의 마지막 프레임까지 선행 변경으로 처리합니다. B의 첫 변경만 복원되고 A의 편집은 미저장 1건으로 멈춥니다.
- 근거 — 수정 3 불변식 ③, BH-model-036. 보류 편집 이후에 발생한 원격 변경이 보류 편집의 전송을 막습니다.
- 고칠 방향 — 현재 보류 편집에 필요한 선행 프레임까지만 복원하고, 그 편집을 참조하는 후속 프레임은 의존 순서에 맞춰 처리합니다.

**[TP6404-RR4-03] 높음 · `apps/web/src/pages/model/collab/session.ts:642·999`**

- 문제 — B가 엔터티를 생성하고 A가 해소 창에서 다른 엔터티를 편집합니다. ACK 전 서버를 재시작하고 창을 연 채 재접속한 뒤 창을 닫으면 다른 엔터티의 편집은 저장됩니다. 이후 A가 B의 엔터티 설명을 편집하면 새 `wire`에 해당 엔터티가 없어 저장에 실패합니다. 화면에는 엔터티가 남지만 서버에는 없습니다.
- 근거 — 수정 4의 `rewire()` 변경, 수정 3 불변식 ③. 새 연결에서 선행 변경이 복원되지 않은 채 일반 편집 경로가 `emit()`을 직접 호출합니다.
- 고칠 방향 — 새 `wire`에서 누락된 선행 변경을 일반 편집 전송 시에도 복원할 수 있도록 유지합니다.

**이전 지적** — TP6404-RR3-01 고침 · TP6404-RR3-02 고침. RR1-01~04 · TP6404-01~03 · RR2-01의 기존 재현 시험도 통과했습니다.

**검증** — `e6668e76`의 협업 단위 시험 95건 통과, 실패 0건, 건너뜀 0건. 지정한 엔터티 생성 재현은 검증 거부 0건과 최종 저장을 확인했고, 540,000바이트 두 프레임의 재시도는 각각 1 MiB 이하로 저장됐습니다.

별도 메모리 시험에 `validateUpdate()`를 적용해 위 회귀 3건을 비교했습니다. `8d9ad6d5`에서는 3건 모두 통과했고 `e6668e76`에서는 3건 모두 실패했습니다. E2E는 실행하지 않았으며 파일 변경은 없습니다.

### 판정(조정자)
- RR3-01 · 02 고침. RR4-01 ~ 03은 수정 4가 만든 회귀(높음) → 막는 실패 → 수정 5(마지막, Astra 6.3 high). 원인 점검: 원래 송신 단위 장부가 원격 프레임 순서 · 창 경계 · 재연결과 얽혀 경계 사례가 계속 생김 → D-191로 단순화(선행 복원 = pre 기준 차이 한 프레임, 넘으면 보관 + 안내 · 모든 새 wire 송신이 같은 복원을 거침).
