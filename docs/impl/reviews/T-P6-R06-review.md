# T-P6-R06 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, main...16a776fd)

치명 0 · 높음 3 · 중간 2 · 낮음 0

[TP6R06-01] 높음 · [StandardizePage.tsx:268](apps/web/src/pages/standardize/StandardizePage.tsx:268) · **요약을 표시하지 않은 방문도 가져오기를 소비합니다.** 맞는 `imp`가 있어도 `from=import`가 없으면 배너를 그리지 않지만, 목록 응답에 요약이 있으면 소비 표시를 남깁니다. 이후 정상 완료 링크를 열면 중립 문구부터 나옵니다. F-017에 따라 `from=import`이고 열람 가능한 배너에 짝이 맞는 요약을 표시할 때만 소비하도록 바꾸고, 일반 방문 후 완료 링크를 여는 순서를 시험하세요. [목업 118~123줄](docs/ux/mockups/standardize.html:118)

[TP6R06-02] 높음 · [StandardizePage.tsx:247](apps/web/src/pages/standardize/StandardizePage.tsx:247) · **두 탭이 첫 응답 전에 같은 링크를 열면 둘 다 요약을 표시합니다.** 각 탭이 렌더링 시점의 미소비 판정을 `ref`에 고정하므로, 먼저 응답한 탭의 소비 기록이 두 번째 탭의 표시 결정에 반영되지 않습니다. F-017의 한 번 표시를 보장하도록, 짝이 확인된 요약의 표시 권한을 탭 간에 한 곳에서만 획득하게 하고 두 탭의 응답 순서를 제어하는 시험을 추가하세요. [목업 118~123줄](docs/ux/mockups/standardize.html:118)

[TP6R06-03] 높음 · [usePhysSync.ts:111](apps/web/src/pages/model/phys/usePhysSync.ts:111) · **기준 생성 요청보다 첫 논리 편집 저장이 앞서면 그 변경이 물리 기준에 섞입니다.** 화면은 기준 생성 RPC를 기다리는 동안 편집할 수 있고, RPC는 실행 시점의 서버 문서로 기준을 만듭니다. `expectHash: null`은 기존 기준 유무만 확인합니다. s18은 편집 전에 기준이 생길 때까지 기다리므로 이 순서를 검증하지 않습니다. 화면을 열 때의 저장본으로 기준을 확정하도록 쓰기 순서를 보장하고, 기준 응답을 지연해도 첫 논리 편집이 반영 대기로 남는지 시험하세요. [목업 2924줄](docs/ux/mockups/model.html:2924) · [02-flows §5.6.1](docs/ux/02-flows.md:387) · [서버 기준 생성](apps/collab/src/edit/reflect.ts:17) · [s18 대기](e2e/scenarios/s18-first-standardize.spec.ts:375)

[TP6R06-04] 중간 · [importOnce.ts:35](apps/web/src/pages/standardize/importOnce.ts:35) · **이후 50건을 소비하면 이전 링크가 요약을 다시 표시합니다.** 오래된 소비 기록을 배열에서 제거해 해당 링크가 `importId`를 다시 전송합니다. 이전 링크를 다시 열어도 F-017이 유지되도록 소비 기록의 보존 방식을 조정하세요. [목업 118~123줄](docs/ux/mockups/standardize.html:118)

[TP6R06-05] 중간 · [StandardizePage.tsx:247](apps/web/src/pages/standardize/StandardizePage.tsx:247) · **같은 가져오기 UUID도 대소문자를 바꾸면 요약을 다시 표시합니다.** API는 UUID를 소문자로 정규화하지만 소비 기록에는 원래 URL 문자열을 사용합니다. 조회와 소비 판정에 같은 정규화된 ID를 사용하세요. [API 입력 정규화](apps/api/src/std-align/std-align-input.ts:62)

서버는 가져오기 ID가 영역과 버전에 맞을 때만 요약을 반환합니다. 물리 기준 생성은 화면의 편집 가능 판정과 API의 `model.edit` 재검사를 거칩니다. 편집자가 기록 없는 작업본에서 기준을 처음 저장하면 기존 RPC가 작성 상태를 ‘작업 중’으로 기록합니다. 목업 2924줄은 기준 초기화를 뒷받침하며, §5.6.1은 초기화 자체의 작성 상태 전환을 따로 규정하지 않습니다.

`main...16a776fd`를 읽기 전용으로 검토했습니다. `pm`을 문서와 함께 넣은 준비 변경은 기존 기준이 있는 상황을 재현하며, `[null, tmod]`의 `0 → 1`은 `{ expectHash: null }` POST 정확히 한 건을 요구합니다. s16 E2E 파일은 변경이 없고, s18은 기존 단언을 유지하면서 기준 확인을 추가했습니다. 변경분에 DB 직접 `INSERT` 추가는 없습니다.

`git diff --check`를 통과했고, 변경된 Vitest 4개 파일에서 136개 시험이 통과했습니다. 전체 Vitest와 E2E는 실행하지 않았습니다. 작업자 보고의 s18 ⑨ DDL 검사 B 차단은 이번 리뷰에서 재검증하지 않았습니다.
- 조정자 판정: 높음 3 → 수정 1(opus-5-5 medium). 중간 04 · 05 → F-1774 · F-1775. s18 ⑨(엑셀 물리 타입 VARCHAR2) → F-1773 · R05.

## 재리뷰 1 (gpt-6.2-sol · medium, 16a776fd...0efa964a) — 막는 지적 남음

치명 0 · 높음 3 · 중간 0 · 낮음 0

- **[TP6R06-RR1-01] 높음 · [importOnce.ts:49](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/standardize/importOnce.ts:49)** · Web Locks가 없는 환경에서 두 탭이 모두 요약을 놓칠 수 있습니다. A가 저장소 표지를 남기면 B는 즉시 표시를 포기합니다. A가 60ms 대기 중 화면을 떠나면 화면 갱신은 취소되지만 요약은 소비됩니다. 표시하려는 화면이 여전히 유효할 때만 소비하고, 선점이 취소되면 대기 중인 탭이 다시 시도할 수 있게 하세요.
- **[TP6R06-RR1-02] 높음 · [importOnce.ts:43](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/standardize/importOnce.ts:43)** · Web Locks와 저장소를 모두 사용할 수 없으면 두 탭 모두 표시 권한을 얻습니다. 저장소를 비활성화한 상태에서 같은 ID로 동시에 호출해 두 요청 모두 `true`를 반환하는 것을 확인했습니다. 공유 상태에 소비를 기록할 수 있을 때만 표시 권한을 부여하도록 하고, 저장소 접근과 기록이 실패하는 경우를 시험에 포함하세요.
- **[TP6R06-RR1-03] 높음 · [usePhysSync.ts:122](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/phys/usePhysSync.ts:122)** · 초기 물리 기준 HTTP 요청이 응답도 오류도 반환하지 않으면 `finally`가 실행되지 않아 모델 편집이 계속 막힙니다. 성공·실패 응답을 받은 경우에는 보류가 풀립니다. 초기 요청에 취소 가능한 기한을 두고, 기한을 넘긴 요청의 늦은 처리가 보류 해제 후 편집을 기준에 섞지 않도록 완료 처리를 확인하세요.

`16a776fd...0efa964a` 재리뷰에서 TP6R06-01의 일반 방문 제외, 열람 가능 조건, 응답의 영역·버전 매칭을 확인했습니다. `model-collab-page`는 준비만 바뀌었고 기존 단언은 그대로입니다. 요약 단언 3개도 기대값과 비교 방식이 유지됐습니다.

`git diff --check`는 통과했습니다. 변경된 Vitest 4개 파일의 첫 실행은 140건 통과·1건 실패였고, 실패한 SSE 시험이 포함된 파일은 단독 재실행에서 22건 모두 통과했습니다. 전체 Vitest와 E2E는 실행하지 않았습니다.
- 조정자 판정: RR1-01 · 02 · 03 모두 이번 수정이 만든 회귀(높음) → **수정 2**(opus-5-5 medium). 탭 간 표시 권한은 더 단순한 설계 허용(from=import 표지를 소비한 탭만 표시 등).
