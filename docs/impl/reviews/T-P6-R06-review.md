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

## 재리뷰 2 (gpt-6.2-sol · medium, 0efa964a...8417499f) — 막는 지적 남음

치명 0 · 높음 3 · 중간 0 · 낮음 0

- **[TP6R06-RR2-01] 높음 · [importOnce.ts:33](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/standardize/importOnce.ts:33)** · 같은 가져오기 링크를 연 두 탭이 모두 요약을 표시할 수 있습니다. 두 탭이 각각 미소비 상태를 읽은 뒤 같은 ID를 기록하면, 두 탭의 재조회가 모두 성공합니다. 이번 수정에서 Web Locks가 제거되면서 잠금을 지원하는 환경에서도 이 경로가 열렸습니다. 탭 간에 한 곳만 표시 권한을 얻도록 확인과 소비를 직렬화하고, 두 실행 문맥이 동시에 진입하는 시험을 추가하세요. [목업 F-017](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/docs/ux/mockups/standardize.html:113) · [HTML Standard §12.1](https://html.spec.whatwg.org/multipage/webstorage.html#introduction-15)
- **[TP6R06-RR2-02] 높음 · [importOnce.ts:35](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/standardize/importOnce.ts:35)** · 쓰기가 성공하고 직후 재조회가 실패하면 첫 탭은 중립 문구를 표시하고, 다음 탭은 남아 있는 소비 기록 때문에 역시 중립 문구를 표시합니다. 읽기에 실패한 상태에서도 쓰기를 시도해 기존 소비 목록까지 덮을 수 있습니다. 읽기 실패 시 기록을 변경하지 않고, 소비가 확정된 경우에는 그 결과로 표시 권한을 결정하세요. 쓰기 성공 직후 확인 읽기만 실패한 뒤 같은 링크를 다시 여는 경우를 시험하세요. [수정 2 지시서](/D:/project/DBModeler/docs/impl/specs/T-P6-R06-fix2.md)
- **[TP6R06-RR2-03] 높음 · [usePhysSync.ts:105](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model/phys/usePhysSync.ts:105)** · 10초에 편집 보류가 풀리고 늦은 HTTP 응답은 클라이언트에서 버립니다. 그러나 서버에서 이미 받은 요청은 계속 실행할 수 있습니다. 보류 해제 뒤 논리 편집이 먼저 저장되고 초기 요청이 뒤늦게 기준을 만들면, 서버는 그 편집까지 물리 기준에 포함하고 공동 편집 문서에 반영합니다. 초기 요청이 화면을 열었을 때의 저장 순번을 기준으로 처리되도록 서버에서 검증하거나, 같은 기한을 서버 쓰기에도 적용하세요. 시험에서는 응답 지연뿐 아니라 보류 해제 뒤 편집이 저장되고 서버의 기준 생성이 실행되는 순서도 확인하세요. [API의 RPC 호출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/src/model-versions/model-edit.service.ts:118) · [서버 스냅샷 생성](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/collab/src/edit/reflect.ts:18) · [모델 목업](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/docs/ux/mockups/model.html:2924)

`useLayoutEffect`로 옮긴 뒤에는 커밋 전에 폐기된 렌더가 요약을 소비하지 않습니다. 저장소가 없거나 쓰기가 거부된 경우의 중립 문구는 목업 123줄과 일치합니다.

`0efa964a...8417499f`의 `git diff --check`를 통과했습니다. 변경된 Vitest 3개 파일은 스레드 모드에서 121건 통과, 실패·건너뜀 0건이었습니다. 기본 워커는 환경 권한 오류(`EPERM`)로 시작하지 못했습니다. 전체 Vitest와 E2E는 실행하지 않았습니다.
- 조정자 판정: RR2-01 · 02 · 03 모두 이번 수정 회귀(높음) → **수정 3**(Codex gpt-6.3-astra high). 방향을 D-183으로 좁힘(Web Locks 직렬화 · 없는 환경 최선 노력 · 기한 뒤 보류 유지 + 다시 불러오기). 수정 3 뒤 원인 점검.

## 수정 3 뒤 원인 점검(조정자, 2026-12-17 17:12)
- 사양 · 계약 · 크기 충돌 아님. 원인은 **목업에 없는 탭 간 ‘정확히 한 번’ 보장을 회차마다 다른 방식으로 시도**(표지 → 잠금 제거 → 잠금 복귀)해 매번 새 경계 사례가 생김. D-183으로 범위를 고정(Web Locks 직렬화 · 없는 환경 최선 노력 · 기한 뒤 보류 유지) — 수정 3(Codex Astra high, 75ca3b29 · bd9fd267)은 그 범위대로. 계속 진행(재리뷰 3 Astra).
- 작업자 보고: RPC 전송 실패(네트워크) 때는 서버 기준 생성 여부가 불확실(model-edit.service.ts 161 ~ 170, 서버 변경 없음) — 재리뷰에서 판정.

## 재리뷰 3 (2026-12-17 17:30, gpt-6.3-astra high) — 높음 1(수정 3 회귀)
- 치명 0 · 높음 1 · 중간 0 · 낮음 0. RR2-01 · RR2-02 해결, RR2-03 부분 해결.
- [TP6R06-RR3-01] 높음 — usePhysSync.ts:134 기한 초과 뒤 [다시 불러오기]가 실패해도(`{ ok: false }`가 `if (result)` 통과) 보류가 풀림. 503 전송 실패는 서버 처리 결과가 불확실 → 늦은 기준에 편집이 섞일 수 있음. 이번 수정이 만든 회귀 → 막는 실패.
- 검증: 바뀐 vitest 3파일 125 통과 · 1 실패(SSE — 단독 재실행 23/23 통과, 불안정).
- 판정: 수정 4(Codex Astra high, task_9a5358181eb9) — 재시도 실패 시 보류 유지 · 성공 때만 해제. 지시서 specs/T-P6-R06-fix4.md.

## 재리뷰 4 (2026-12-17 17:45, gpt-6.3-astra high) — 통과
- 치명 0 · 높음 0 · 중간 0 · 낮음 0. TP6R06-RR3-01 해결(기한 뒤 재시도 500 · 503 · 전송 오류 · 재기한 초과면 보류 유지 · 성공 때만 해제). 바뀐 vitest 24 통과.
- 판정: 병합.
