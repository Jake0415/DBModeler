# T-P6-403 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...d4780a26) — 치명 1 · 높음 2 → 수정 1

치명 1 · 높음 2 · 중간 3 · 낮음 1

**[TP6403-01] 치명 · [send.ts:74](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/send.ts:74) · 로그아웃 후 재로그인하면 앞 계정의 전송 상태가 남습니다.** 로그인과 로그아웃은 같은 `QueryClient`의 캐시를 비웁니다. 이후 `applyIdentity`는 비교할 이전 `/auth/me`가 없으면 epoch를 올리지 않습니다. `pinsFor`는 캐시 밖에 있으므로 다음 계정의 등록 창이 앞 계정의 입력 본문과 전송 상태를 가져올 수 있고, 늦게 도착한 응답도 기존 epoch 검사를 통과합니다. T-P3-403 완료 기준 3은 계정 간 전송 상태 격리를 요구합니다. 세션 종료와 새 로그인에서 전송 상태와 늦은 응답을 함께 무효화하고, 같은 브라우저에서 다른 계정으로 재로그인하는 시험을 추가하세요.

**[TP6403-02] 높음 · [DatatypesPage.tsx:79](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/DatatypesPage.tsx:79) · 시스템별 매핑 저장 결과가 불명확하면 화면 복귀 후 재시도할 수 없습니다.** 페이지를 떠나면 매핑 초안은 사라지고, 통신 오류나 5xx로 결과를 모르는 전송은 `Pins`에 남습니다. 복귀한 `MapTab`은 `w.locked`가 참이면 초안을 만들지 않고, 초안이 없으면 저장 버튼도 비활성화합니다. F-1185와 T-P3-403 완료 기준 3에 맞춰 복귀 후 고정된 매핑 본문으로 재시도할 수 있게 하고, 화면 이동 중 실패한 저장의 재시도를 단언하세요.

**[TP6403-03] 높음 · [queries.ts:18](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/db-catalog/queries.ts:18) · 스냅샷을 바꾸면 새 후보 조회 오류를 놓칠 수 있습니다.** 대조 탭을 유지한 채 스냅샷을 바꾸면 후보 쿼리 키는 바뀌고 방문 시작 횟수는 그대로 남습니다. 이전 쿼리의 기준값이 1이면 새 쿼리의 첫 실패도 1이라 무시됩니다. 새 403에 대한 접근 거부나 404·503에 대한 재시도가 표시되지 않아 T-P5-216의 후보 오류 처리와 어긋납니다. 쿼리 인스턴스별로 기준을 잡고, 스냅샷을 전환한 뒤 첫 실패가 표시되는지 시험하세요.

**[TP6403-04] 중간 · [CompareDialog.tsx:127](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/dict-history/CompareDialog.tsx:127) · 늦게 도착한 내려받기 오류가 새 시점 칸에 붙습니다.** 시점을 바꾸면 기존 오류를 지우지만, 이전 A·B 조합으로 보낸 요청의 400이 이후 도착하면 현재 칸을 `aria-invalid`로 표시합니다. F-1681의 칸 오류를 요청 당시 선택에 연결하고, 응답 전에 시점을 바꾸는 경우를 시험하세요.

**[TP6403-05] 중간 · [CompareDialog.tsx:108](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/dict-history/CompareDialog.tsx:108) · 비교 조회가 실패하면 ‘비교하는 중’ 안내가 남습니다.** 조회가 오류로 끝나면 `settled`가 비어 있어 오류 안내와 진행 안내가 함께 표시됩니다. F-1683에 맞춰 조회가 끝날 때 진행 안내를 지우고, 성공과 실패를 모두 단언하세요.

**[TP6403-06] 중간 · [W2Rows.tsx:195](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/model/panel/W2Rows.tsx:195) · 비정상 문서 값에서 하위 엔터티 판단이 공동 편집 서버와 다릅니다.** 하위 ID 키에 `Y.Map`이 아닌 값이 있으면 화면은 해당 하위를 삭제된 것으로 빼고, `collab supersOf`는 ID를 유지해 `missing`으로 판정합니다. F-1679에 맞춰 문서의 실제 값과 삭제 표시를 서버와 같은 조건으로 확인하세요. 전략 저장은 원본 하위 목록을 유지하므로 삭제된 하위를 복원할 때 연결이 유실되는 문제는 발견하지 않았습니다.

**[TP6403-07] 낮음 · [dict-history-compare.test.ts:323](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/dict-history-compare.test.ts:323) · 내려받기 오류 시험에 `BH-dict-history-026`이 붙어 있습니다.** 이 시험은 F-1681의 칸 오류를 검증합니다. `BH-dict-history-026`의 기대값은 `?cmp=` 주소 동기화와 닫은 뒤 초점 복귀입니다. 시험 제목에는 실제로 검증하는 F-1681 식별자를 사용하세요.

F-1673의 상속 키 원문 표시와 F-1686의 표 안 재시도 버튼 한 개는 회귀 단언으로 확인했습니다. F-1720은 영역·버전·엔터티가 모두 같은 경우에만 임시 데이터를 유지하며, 시험은 속성 ID가 겹치는 엔터티 전환을 검증합니다. 권한 버튼의 숨김·흐림 규칙은 유지됩니다. 후보 조회 403 표시 회귀는 TP6403-03에 해당합니다.

F-503의 메뉴 초점 이동·복귀, F-504의 검색창 초점, F-517의 미니맵 끌기·방향키 구현을 확인했습니다. F-517의 중복 속성 토스트는 여전히 UX 결정 사항입니다. F-502는 범위 밖 오류 계약에 시스템 이름이 없어 문구 결정이 필요하고, F-1191의 정렬·감사 대상은 API 소관입니다. F-1192의 암호화 표기는 worker와 공용 규칙 소관이며, 모델 검토 결과에 개인정보 행이 없는 구성은 목업과 일치합니다.

`main...d4780a26` 변경분을 정적으로 검토했고 `git diff --check`는 통과했습니다. 단위 시험은 단언을 검토했으며 실행하지 않았습니다. E2E 실행은 조정자 검증에 남아 있습니다.
- 조정자 판정: TP6403-01 · 02 · 03 → 수정 1(+ 맡은 E2E 실행). 04 · 05 · 06 중간, 07 낮음 → F-1749 ~ F-1752.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 db6cb476) — 막는 지적 남음

치명 1 · 높음 1 · 중간 0 · 낮음 0

**[TP6403-RR1-01] 치명 · [UserMenu.tsx:71](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/shell/UserMenu.tsx:71) · TP6403-01 미해결**

문제는 로그아웃과 유휴 만료가 `QueryClient` 캐시만 비우고 각각의 안내 화면으로 이동한다는 점입니다. `endSession`은 로그인 화면 진입과 로그인 성공 때 호출됩니다. 안내 화면을 띄운 탭에서 로그인 화면을 거치지 않고 다른 탭에서 로그인한 계정의 세션으로 보호 화면에 돌아오면, `applyIdentity`에 비교할 이전 계정이 없어 epoch가 그대로 남습니다. 이전 계정의 `Pins`와 늦은 응답이 다음 계정 화면에 반영될 수 있습니다. [IdleWatch.tsx:84](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/shell/IdleWatch.tsx:84) · [sessionIdentity.ts:38](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/session/sessionIdentity.ts:38)

고칠 방향은 세션 종료가 확인된 시점에 캐시와 epoch를 함께 무효화하는 것입니다. 수정 지시서 §「고칠 일」의 시험은 같은 `QueryClient`에서 실제 로그아웃과 로그인 요청을 거쳐야 합니다. 현재 시험은 `/login`으로 직접 이동하고 `/auth/me` 모의 응답의 계정을 바꾸므로 로그아웃 처리와 로그인 성공 분기를 검증하지 못합니다. 만료와 다른 탭에서 세션이 종료되는 경우에도 이전 상태가 남지 않는지 단언하세요. [datatypes-page.test.ts:386](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/datatypes-page.test.ts:386)

**[TP6403-RR1-02] 높음 · [MapTab.tsx:132](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/MapTab.tsx:132) · TP6403-02 미해결**

서버가 첫 저장을 반영했지만 응답이 유실되면, 복귀 후 조회한 서버 값과 고정 본문이 같아집니다. 복원한 초안의 변경 건수가 0이 되어 저장 버튼이 비활성화되므로, 전송 결과를 확인할 재시도가 막힙니다. 버튼이 활성화되는 경우 `useSend`는 기존 본문과 rev를 재사용합니다. 다만 매핑 PUT은 `If-Match`만 보내므로 새 시험의 멱등 키 비교는 `null` 두 개를 비교하고도 통과합니다. [typeRules.ts:50](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/typeRules.ts:50) · [port.ts:146](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/port.ts:146) · [datatypes-page.test.ts:639](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/datatypes-page.test.ts:639)

고칠 방향은 변경 건수와 별개로 결과 미확정 요청의 재시도를 허용하는 것입니다. 첫 저장이 반영된 뒤 응답만 유실되는 경우를 시험하고, T-P3-403 완료 기준 3의 멱등 키 요구를 매핑 API 계약과 맞춰 실제 요청 헤더에 값이 있고 재시도 때 동일한지 확인하세요.

**TP6403-03 해결.** 후보 조회는 스냅샷 쿼리 키가 바뀌면 오류 횟수 기준을 다시 잡습니다. 추가 시험은 새 키의 첫 실패가 표시되고 캐시에 남은 이전 실패는 무시되는 두 경우를 확인합니다. [ImportBox.tsx:67](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/db-catalog/ImportBox.tsx:67) · [db-catalog-visit-error.test.ts:26](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/test/db-catalog-visit-error.test.ts:26)

`d4780a26...db6cb476` 차이를 정적으로 검토했고 `git diff --check`를 통과했습니다. 테스트 실행 결과는 작업자 보고를 확인했으며, 이번 재리뷰에서 직접 재실행하지 않았습니다.
- 조정자 판정: TP6403-01(치명) · 02(높음) 미해결 → **수정 2**(opus-5-5 medium). 03 해결.

## 재리뷰 2 (gpt-6.2-sol · medium, db6cb476...41b23ceb) — 막는 지적 남음

치명 1 · 높음 2 · 중간 1 · 낮음 0

**[TP6403-RR2-01] 치명 · 매핑 재시도가 다음 계정으로 이전 계정의 변경을 저장할 수 있습니다.** 재시도 GET을 기다리는 동안 계정이 바뀌면, 후속 PUT은 이전 계정의 고정 본문에 새 계정의 `X-NeoDB-Actor`를 붙입니다. 매핑 rev가 그대로이고 새 계정에 수정 권한이 있으면 서버가 저장을 받아들입니다. 현재 epoch 검사는 PUT 응답 이후에 실행됩니다. GET 직후 PUT을 보내기 전에 세션 epoch와 행위자가 요청 시작 시점과 같은지 확인하고, 계정이 바뀌었으면 재시도를 중단하세요. [MapTab.tsx:97](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/MapTab.tsx:97) · [수정 지시서 11행](/D:/project/DBModeler/docs/impl/specs/T-P6-403-fix2.md:11)

**[TP6403-RR2-02] 높음 · 다른 탭의 로그아웃 신호가 열린 보호 화면의 세션 재확인을 시작하지 않습니다.** 감시기는 캐시에서 `/auth/me` 쿼리를 제거하고 epoch를 올립니다. 열린 `SessionGate`는 epoch를 구독하지 않으며, 같은 경로에서는 재확인 효과도 다시 실행되지 않습니다. 다른 동작이 재확인을 유발할 때까지 이전 계정의 보호 화면이 남을 수 있습니다. 신호와 함께 보호 화면을 닫고 세션 재확인을 시작하도록 연결하세요. 회귀 시험에서는 `SessionGate`를 실제로 마운트하고 화면 전환까지 단언하세요. [SessionEndWatch.tsx:19](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/session/SessionEndWatch.tsx:19) · [SessionGate.tsx:119](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/session/SessionGate.tsx:119) · [수정 지시서 11행](/D:/project/DBModeler/docs/impl/specs/T-P6-403-fix2.md:11)

**[TP6403-RR2-03] 높음 · 서버에 반영된 매핑을 저장 충돌로 처리할 수 있습니다.** 새 범위의 본문은 `lo`, `hi`, `t` 순서로 만들어집니다. PostgreSQL `jsonb`에서 읽은 GET 응답은 속성 순서가 달라질 수 있어, 값이 같아도 `JSON.stringify` 비교가 실패합니다. 그러면 이미 반영된 요청을 이전 `If-Match`로 재전송해 409가 납니다. 규칙 배열의 순서를 유지하면서 각 원소의 `lo`, `hi`, `t` 값을 직접 비교하고, 응답의 속성 순서를 바꾼 사례를 시험에 추가하세요. [typeRules.ts:56](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/pages/datatypes/typeRules.ts:56) · [schema-catalog.ts:255](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/packages/db/src/schema-catalog.ts:255) · [수정 지시서 15행](/D:/project/DBModeler/docs/impl/specs/T-P6-403-fix2.md:15)

**[TP6403-RR2-04] 중간 · 후속 · `/auth/me`의 401 처리에서 이전 계정 캐시가 로그인 화면 진입까지 남습니다.** 401이 확인되면 epoch는 즉시 바뀌고 캐시 제거는 로그인 화면의 마운트 효과에 맡겨집니다. 시험도 epoch와 Pins만 확인합니다. 401 결과는 세션 게이트가 처리할 수 있게 유지하면서 이전 계정의 보호 데이터 캐시를 같은 종료 흐름에서 비우고, 그 시점의 캐시 상태를 단언하세요. [SessionGate.tsx:61](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-105/apps/web/src/session/SessionGate.tsx:61) · [수정 지시서 11행](/D:/project/DBModeler/docs/impl/specs/T-P6-403-fix2.md:11)

`db6cb476...41b23ceb`만 검토했습니다. 변경된 Vitest 파일 2개에서 57건이 통과했고 `git diff --check`도 통과했습니다. 실제 로그아웃 후 로그인 화면을 거치지 않는 복귀 경로와 별도의 로그인 성공 경로가 시험에 포함됐고, 재전송 시험은 동일 본문과 실제 `If-Match` 값을 단언합니다. 서버의 rev 검사로 같은 요청의 중복 반영과 더 최신 rev의 덮어쓰기는 차단됩니다. 전체 Vitest와 E2E는 실행하지 않았습니다.
- 조정자 판정: RR2-01(치명) · 02(높음 — RR1-01 다른 탭 경로 미완) · 03(높음 — mapApplied 회귀) → **수정 3**(Codex gpt-6.3-astra high, D-153). RR2-04 중간 → F-1771. 수정 3 뒤 원인 점검(회차 규칙).

## 재리뷰 3 (gpt-6.3-astra · high, 41b23ceb...a7994d5a) — 이전 지적 해결

치명 0 · 높음 0 · 중간 1 · 낮음 0

**수정 3의 기존 지적 3건 모두 해결됐습니다. 제품 동작의 막는 회귀는 없습니다.**

| 이전 지적 | 판정 | 근거 |
|---|---|---|
| TP6403-RR2-01 | 해결 | `MapTab.tsx:102–106`에서 첫 저장과 재시도 GET 직후 epoch·행위자를 대조합니다. 불일치 시 PUT 없이 `send.ts:124–126,151`에서 고정 본문을 폐기합니다. |
| TP6403-RR2-02 | 해결 | `SessionEndWatch.tsx:22–25`와 `App.tsx:166–173`에서 다른 탭 종료 신호에만 SessionGate를 재마운트합니다. 보호 화면 제거·세션 재확인·401 로그인 전환 시험이 통과했습니다. |
| TP6403-RR2-03 | 해결 | `typeRules.ts:46–47`에서 배열 순서를 유지하며 `lo`, `hi`, `t`를 비교합니다. 속성 순서만 다른 응답의 재전송 방지 시험이 통과했습니다. |

**[TP6403-RR3-01] 중간 · 후속 · `apps/web/test/actor.test.ts:459–466`**

- **문제** `[TP3003-R1-01]`이 로그인 화면 진입 전부터 계정 전환 완료까지 epoch 증가량을 `+1`로 고정해 실패합니다. 실제 증가량은 `+3`입니다.
- **판정** 수정 1(`db6cb476`)에서 도입한 의도된 세션 무효화 동작입니다. `LoginPage.tsx:116,194`에서 로그인 진입과 성공 시 각각 한 번, `actor.ts:184`에서 계정 전환 시 한 번 증가합니다. 수정 3이 만든 회귀는 없습니다.
- **근거** `T-P6-403-fix1.md:10`은 세션 종료·새 로그인에서 이전 전송 상태와 늦은 응답의 무효화를 요구합니다. `T-P3-003-fix2.md:10–11`은 계정 전환 시 epoch 증가와 이전 멱등 키 폐기를 요구합니다. 두 요구사항은 양립합니다.
- **고칠 방향** 임시 비밀번호 변경 화면 진입 후, 행위자 거절 요청 직전에 epoch 기준값을 잡아 계정 전환 자체의 `+1`을 검증하세요. 복원 포트의 이전 키 재사용 금지 단언도 유지하세요. 제품 코드의 epoch 증가를 줄일 필요는 없습니다.

**검증** `41b23ceb...a7994d5a` 정적 검토 및 지정 Vitest 3파일 실행 결과 93건 통과 · 1건 실패 · 건너뜀 0건입니다. 실패는 위 actor 시험 한 건이며 `git diff --check`는 통과했습니다. 전체 Vitest·E2E는 실행하지 않았고 파일 변경은 없습니다.
- 조정자 판정: RR2-01 ~ 03 해결 → 리뷰 통과. 단 RR3-01(actor.test.ts:464)은 시험이 실패한 채라 병합 불가 — 시험 기준값 잡는 시점만 옮기는 **수정 4**(Codex gpt-6.3-astra high, 시험만 · 단언 유지). 수정 3 뒤 원인 점검: 원인은 세션 무효화 범위가 회차마다 넓어진 것(로그아웃 · 유휴 · 401 · 다른 탭 · 계정 전환) — 사양 충돌 아님, 계속 진행.

## 수정 4 (gpt-6.3-astra high, a7994d5a...e3eeb9de) — 조정자 확인
- actor.test.ts [TP3003-R1-01] 기준값을 임시 비밀번호 변경 요청 직전으로 옮김(3줄, 단언 +1 · 이전 키 재사용 금지 유지, 제품 코드 0). 시험 기준 이동만이라 재리뷰 생략(조정자가 차이 확인). apps/web 전체 vitest 5870/0/0(작업자, 여유 8.15GB). 병합 전 datatypes E2E 조정자 실행.

## 병합 전 E2E(조정자, 19:3x)
- e2e/behaviors/datatypes.spec.ts 25 통과(t-p3-105, e3eeb9de). → 병합.
