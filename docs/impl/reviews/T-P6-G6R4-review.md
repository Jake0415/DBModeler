# T-P6-G6R4 리뷰

## 리뷰 1 (2026-12-19 14:17 · gpt-6.2-sol medium · 기준 25343c46..05d54948)

치명 0 · 높음 1 · 중간 2 · 낮음 0

**[TP6G6R4-01] 높음 · `e2e/behaviors/p4-109-approvals.spec.ts:32`**  
문제는 여러 시험에서 새로 연 컨텍스트가 파일의 `afterAll`까지 쌓인다는 점입니다. 같은 패턴이 `p4-g6s5-confirm`, `p4-g6s6-notify-cand`, `p5-408-w2-screens`, `p6-g7a1-dict-signal`에도 남아 있습니다. `p4-307-expiry`는 시험에서 연 컨텍스트를 명시적으로 닫는 경로가 없습니다. T-P6-G6R4 §C는 같은 패턴을 함께 고치도록 요구합니다. 보고서에 적힌 `s07`·`s08`·`s14`·`s15`·`s16`·`s19`·`s20`의 컨텍스트 배열은 `beforeAll`에서 준비한 공용 화면을 관리합니다.  
고칠 방법은 시험이 소유한 컨텍스트만 `afterEach`나 `finally`에서 닫는 것입니다. [p4-109-approvals.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/p4-109-approvals.spec.ts:32) · [p4-307-expiry.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/p4-307-expiry.spec.ts:88) · [T-P6-G6R4 §C](/D:/project/DBModeler/docs/impl/specs/T-P6-G6R4.md:22)

**[TP6G6R4-02] 중간 · `e2e/behaviors/model-g6b05.spec.ts:658`**  
`waitGo`는 버튼이 흐릴 때마다 진단 API 호출과 JSON 파싱을 기다립니다. 요청이 실패하거나 응답이 JSON이 아니면, 버튼이 이후 활성화되더라도 진단 코드에서 시험이 먼저 실패할 수 있습니다. 그 경우 실패 메시지에 남기려던 차단 사유도 빠집니다. 30초는 화면이 최신 표준 판정을 1.5초 간격으로 재조회하는 동작을 수용하는 시험 한도로 타당합니다. 기존 활성화·클릭·패널 단언이 남아 있어 계속 흐린 결함은 실패합니다. 다만 현재 코드는 모든 차단 사유에 같은 유예를 주며, 작업자 보고에서도 관문 실패가 실제로 판정 지연 때문이었는지는 확인되지 않았습니다.  
고칠 방법은 최신 저장 순번의 판정 대기와 버튼 활성화 검증을 구분하고, 실패할 때 차단 사유와 투영 상태를 짧은 제한 시간 안에서 수집하는 것입니다. [model-g6b05.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/model-g6b05.spec.ts:652) · [useConfirmCtl.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/web/src/pages/model-confirm/useConfirmCtl.ts:154)

**[TP6G6R4-03] 중간 · `e2e/behaviors/model-g6b06.spec.ts:261`**  
`other()`는 `openAs()`가 로그인과 화면 확인을 마친 뒤에야 정리 대상으로 등록합니다. 로그인, 페이지 생성 또는 화면 확인에서 실패하거나 시간이 초과되면 이미 생성된 컨텍스트를 `afterEach`가 찾을 수 없습니다. `model-g6b02` 등에도 같은 등록 순서가 남아 있습니다. `p4-204`는 `keep()`으로 넘긴 컨텍스트의 추가 탭을 시험 본문에서 닫으므로 그 전에 실패하면 탭이 `afterAll`까지 남습니다. 정상 경로에서 `model-g6b06`은 공용 컨텍스트의 새 탭만 닫고, `keep()`은 다음 시험에 필요한 화면을 보존합니다. 닫기 예외는 원래 시험 실패를 덮지 않지만, 현재는 정리 실패도 기록 없이 사라집니다.  
고칠 방법은 생성 직후 컨텍스트를 등록하고, 공용 컨텍스트에 연 탭은 `finally`에서 닫는 것입니다. 닫기 실패는 원래 시험 결과를 보존하면서 별도로 기록하세요. [model-g6b06.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/model-g6b06.spec.ts:40) · [support.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/scenarios/support.ts:69) · [model-g6b02.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/model-g6b02.spec.ts:86) · [p4-204-mypage.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/e2e/behaviors/p4-204-mypage.spec.ts:781)

**A는 적합합니다.** F-1205는 기존 무규격 코드에 값을 추가할 때 `X-CHECK`로 그룹 칸을 막도록 명시합니다. `CHAR 1`을 부여하면 `B`와 `Z`가 길이 검사를 통과하고, 범위 밖 행이 덮으려던 기존 `B`의 오류가 범위 안 `Z` 행에 `P-CHARS`로 남는지를 기존 단언 그대로 확인합니다. API 계획과의 일치 여부도 기존처럼 재판정 변경 안내와 신청 항목 제외를 통해 확인합니다. [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/apps/api/test/integration/p4-002-dict-baseline.test.ts:133) · [T-P6-G7C1 §2](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-103/docs/impl/specs/T-P6-G7C1.md:17)

지정된 `25343c46..05d54948` 변경분을 정적 검토했습니다. 요청대로 시험은 실행하지 않았습니다.

치명 0 · 높음 1 · 중간 2 · 낮음 0

### 조정자 판정
- 막는 실패: TP6G6R4-01(높음 — 같은 누적 패턴 5파일 남음, 지시서 §C 범위) → 수정 1.
- TP6G6R4-02 · 03(중간) → followups F-1967 · F-1968(속도 규칙).

## 재리뷰 1 (2026-12-19 · gpt-6.2-sol medium · 05d54948..398d7d47)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6G6R4-01 · 해결.** `05d54948..398d7d47`에서 지적된 6개 파일은 시험에서 연 브라우저 컨텍스트를 생성 직후 등록하고, 로그인이나 화면 확인이 실패해도 `afterEach`에서 닫습니다. `p5-408-w2-screens`의 공용 `mod`는 이후 시험에서도 사용하므로 `afterAll`에서 닫습니다.

`openAs`와 `pageAs`의 `onContext`는 선택 인자입니다. 기존 3인자 호출은 기존과 같은 설정과 순서로 페이지를 열고 로그인합니다.

지시대로 시험은 직접 실행하지 않았습니다. 작업자 보고에는 대상 E2E 17건 통과, 실패 및 건너뜀 0건으로 기록되어 있습니다.

치명 0 · 높음 0 · 중간 0 · 낮음 0

### 조정자 판정
- 통과 — 병합. 작업자가 보고한 남은 위험(approvals-g6b10 · shell-p3 — 시험 끝 closePages가 finally가 아니라 실패 시 컨텍스트가 파일 끝까지 남음)은 followups F-1969(중간).
