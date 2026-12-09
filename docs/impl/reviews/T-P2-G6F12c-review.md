치명 0 · 높음 4 · 중간 2 · 낮음 0

`303609b9` 첫 리뷰 · outcome `failed`

**[TPG6F12C-01] 높음 · [ModelPage.tsx:1434](apps/web/src/pages/model/ModelPage.tsx:1434)**  
문제 — 완료 확인 창은 작성 상태 리비전과 엔터티 개수만 비교합니다. 창을 연 뒤 속성이나 관계를 고치고 저장하면 개수가 그대로여서, 바뀐 모델에도 기존 확인으로 `PUT done`이 전송됩니다.  
근거 — [목업 F3-06](docs/ux/mockups/model.html:342)은 확인 창을 열 때의 모델 리비전과 최신 저장 리비전을 비교합니다.  
제안 — 창을 열 때 모델 리비전을 저장하고, 확인 시점에 비교하세요. 엔터티 개수가 같은 편집을 회귀 시험에 포함하세요.

**[TPG6F12C-02] 높음 · [ModelPage.tsx:410](apps/web/src/pages/model/ModelPage.tsx:410)**  
문제 — 두 탭에서 같은 작업본을 열고 한 탭에서 완료로 표시해도, 다른 탭의 편집 가드는 그 탭에 남은 `workRec`으로 판단합니다. 작성 상태 변경이 전달되지 않으면 편집 시작 확인 없이 모델이 바뀌고 배지는 작업 완료로 남습니다.  
근거 — [목업의 편집 시작 확인](docs/ux/mockups/model.html:326)은 편집 시점의 작성 상태를 읽습니다. [서버 계약](apps/api/src/model-versions/model-work-contract.ts:289)은 이 확인을 화면에 맡깁니다.  
제안 — 작성 상태 변경을 열린 세션에 전달하거나 편집 시작 전에 최신 상태를 확인하세요.

**[TPG6F12C-03] 높음 · [ModelPage.tsx:1200](apps/web/src/pages/model/ModelPage.tsx:1200)**  
문제 — 버튼 판정에 `locked: false`를 넘깁니다. 머리에서 검토·확정 잠금만 별도로 숨겨서 `stale-tab`, `revoked`, `next`, `area-gone` 잠금에서는 버튼이 남습니다. 클릭 시 쓰기는 차단됩니다.  
근거 — [리뷰 지시서 9줄](D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-review.md:9)은 세션 잠금에서 버튼을 숨기도록 요구합니다.  
제안 — 실제 세션 잠금을 `workButton`에 전달하고, 렌더링 시험에서 잠금 이벤트 뒤 버튼이 사라지는지 확인하세요.

**[TPG6F12C-04] 높음 · [공동 편집 저장 경로 store.ts:148](apps/collab/src/store.ts:148)**  
문제 — 첫 정상 저장 때 `workTouch`가 호출되지 않아 ‘작업 중’ 기록과 시작일을 저장하지 않습니다. 엔터티가 있는 경우에는 화면의 추정 배지가 이 누락을 가립니다.  
근거 — [목업 F3-04](docs/ux/mockups/model.html:416), [서버 계약](apps/api/src/model-versions/model-work-contract.ts:289).  
제안 — 화면이 첫 저장에 `PUT doing`을 보내지 않는 판단은 맞습니다. 이 요청이 상태를 기록하면 감사에 ‘작업 완료 풀기’가 남습니다. 공동 편집 저장 트랜잭션에서 첫 기록을 남기고 BH-model-534를 검증하세요. [서버 감사 기록](apps/api/src/model-versions/model-versions.service.ts:278)

**[TPG6F12C-05] 중간 · [ModelPage.tsx:391](apps/web/src/pages/model/ModelPage.tsx:391)**  
문제 — D-056의 캐시 초기화가 이전 편집기를 내리더라도, 그 편집기가 시작한 PUT의 늦은 결과는 같은 셸에 성공·실패 알림을 띄우거나 새 계정의 영역 조회를 무효화할 수 있습니다.  
근거 및 제안 — [D-056](docs/impl/decisions/D-056-p2-407f-identity-change-cache.md:12)에 맞춰 확인 창을 계정 정체에 묶고, 응답 반영 전에 요청 당시 계정 정체와 화면 생존 여부를 확인하세요.

**[TPG6F12C-06] 중간 · [model-work.test.ts:80](apps/web/test/model-work.test.ts:80)**  
문제 — 정상 요청 한 번과 실패 사례는 단언하지만, 요청 진행 중 중복 클릭으로 PUT이 한 번만 나가는지는 확인하지 않습니다.  
근거 및 제안 — [리뷰 지시서 10줄](D:/project/DBModeler/docs/impl/specs/T-P2-G6F12c-review.md:10)에 맞춰 응답을 지연하고 반복 입력 뒤 요청 횟수와 최종 배지를 단언하세요.

| `#work-done` 조건 | 정적 확인 결과 |
|---|---|
| 담당 시스템의 모델러·업무 담당자 | `canUser`의 `model.edit` 판정으로 허용 |
| 편집 역할 없음 또는 담당 시스템 밖 | 숨김 |
| 편집 권한이 있는 사용 중지 영역 | 흐리게 표시, `aria-disabled`와 사유 제공 |
| 검토·확정·사본 및 세션 잠금 | 검토·확정·사본은 숨김. 그 밖의 세션 잠금은 TPG6F12C-03 |
| 서버 거부 | 403은 실패 알림과 기존 작성 상태 유지. `LOCK_HELD`·`CONFLICT_STATE`는 영역 재조회 |

시스템 홈의 칩 6개 이름·순서, `?ws=` 필터와 테이블 수·담당 이름·신청일의 응답 연결을 확인했습니다. 모델과 시스템 홈은 공용 `workLabel`·`workStateOf`를 사용합니다. 기존 시험 3건은 목업 문구와 응답 계약을 반영했고, 새 시험은 확인 문구·숨김·흐림 사유를 직접 단언합니다. 지정 커밋의 정적 리뷰와 `git diff --check`를 마쳤으며 시험은 실행하지 않았습니다.