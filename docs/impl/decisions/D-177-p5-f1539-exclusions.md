# D-177 F-1539 남은 행 판정 — 마지막 Admin 3행은 E2E 제외(단위 시험으로), BH-settings-051 옛 fixme는 새 시험으로 대체, BH-import-021은 화면 단언으로

- 날짜: 2026-12-16 · 결정: 조정자(위임 모드) · 사후 검토 대상 · 관련: D-158, D-176, F-1539, T-P5-406, T-P5-104

## 상황
- F-1539(P4 G6 2회차 D-158의 P1 ~ P4 미완 행 — 처리 시점 P5 G6): 후속이 있는 행을 빼고 남은 것은 BH-settings-016 · 051 · 125 · 134.
  - 016 · 125 · 134(마지막 Admin 중지 · 역할 빼기 → 409 last_admin 문구): 실행하는 Admin이 늘 사용 중이라 실제 자료로 ‘Admin 0명’을 만들 수 없다(e2e/behaviors/settings-users-p4.spec.ts:392 주석). E2E는 fixme(p4-g6s4-settings-org.spec.ts:403 · p4-g6s4-settings-users.spec.ts:858). 문구 · 막기는 단위 시험이 덮는다(apps/web/test/iam-error.test.ts:18 · 22, settings-org-p4.test.ts:52 · 491, settings.test.ts:605). 서버 판정(last_admin 409)은 api 통합 시험 몫.
  - 051(시스템 컬럼 [용어로 추가]): 옛 fixme(p4-g6s4-settings-org.spec.ts:439 ‘(목업) 알림’)는 T-P5-406이 실제 창으로 바꾸며 낡았다. 새 시험 p5-406-model-w2.spec.ts:245 [PH-R05][BH-settings-051]이 P5 G6 1회차에서 통과.
- P5 G6 1회차 남은 P5 fixme p5-104-import-ddl.spec.ts:669 [BH-import-021] 나머지(분류 _M · _D · 코드 계열, 3열 격자 배치, 표준 상태): 서버가 가져올 때 저장하지 않는다 — 분류는 화면 entityCls가 이름으로, 표준 상태는 판정 규칙으로 계산하는 파생 값이다.

## 결정
- BH-settings-016 · 125 · 134: **E2E 제외**, 단위 시험 + 서버 통합 시험으로 닫는다. fixme 줄에 이 결정 번호를 남기는 것은 다음 QA 작업 때(제품 동작 변화 없음).
- BH-settings-051: p5-406:245로 닫음. 옛 fixme(p4-g6s4-settings-org:439)는 다음 QA 작업 때 지운다(followups).
- BH-import-021 나머지: ‘서버 작업본에 저장’이 아니라 **가져온 뒤 모델 화면에서 보이는 값**(분류 배지 · 배치 · 표준 상태)으로 단언한다 → T-P5-G6F2에 더한다. 화면에 그렇게 보이지 않으면 제품 결함으로 보고(그때 다시 판정).

## 덧붙임 — F-1284의 BH-candidates-022
- 임시 비밀번호 DA는 로그인에서 비밀번호 변경이 강제되어 후보 화면에 들어올 수 없다(e2e/behaviors/candidates.spec.ts:3). 단위 시험 apps/web/test/candidates/page.test.ts:97이 덮는다. → 추적표 docs/impl/trace/behaviors/candidates.json의 verify를 `e2e` → `unit`으로 바꾸고 F-1284를 닫는다.

## 되돌리기
- 마지막 Admin을 만들 수 있는 시험 자료(예: 시험 전용 단일 Admin 기관)가 생기면 fixme를 풀어 E2E로 돌린다.
