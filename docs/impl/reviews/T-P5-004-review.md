# T-P5-004 리뷰

## 리뷰 1 — 6be80513 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 1 · 중간 1 · 낮음 0
[TP5004-01] 높음 · e2e/behaviors/settings-org.spec.ts:180 · KST 02:15의 시각 고정과 plusDays 계산은 맞지만, 브라우저도
서울 시간대로 고정해 F-1536의 화면 오류를 가립니다. apps/web/src/pages/settings/org/ProjectsSection.tsx:214는 브라우저
날짜를 써서 같은 시각에 UTC 브라우저에서는 D-11을 표시합니다. 사업 배지에 KST 날짜를 적용하고 UTC 브라우저에서 D-10을
단언하세요.
[TP5004-02] 중간 · e2e/behaviors/p4-g6s5-confirm.spec.ts:145 · 확인 전후에 같은 시스템의 결재 공백을 보는 범위는 맞습니
다. 다만 확인 뒤 사용자 목록 조회가 실패해도 공백 줄이 숨겨져 0건 단언이 통과합니다(apps/web/src/pages/home/
HomePage.tsx:447). D-094 §6에 따라 할 일 조회가 성공한 상태에서 해당 시스템이 빠졌는지 확인하세요.
홈의 —와 감사 기록이 없을 때의 빈 ‘마지막 변경’은 목업과 일치합니다. S-04의 최종 승인 자동 부착과 비허용 시 대기함 미노
출 단언은 유지됐으며, 기존 추적 태그와 행 ID의 누락·이동은 없었습니다. git diff --check는 통과했습니다. 이번 리뷰에서
E2E는 재실행하지 않았습니다.

- 판정: 높음 1(TP5004-01 — 사업 배지가 브라우저 시간대로 D-day 계산) → 수정 1(opus-5-5 medium). 중간 1(TP5004-02) → F-1541.

## 재리뷰 1 — 51446cd2 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
TP5004-01 고침. 51446cd2의 계산 함수로 KST 02:15에 기존 브라우저 날짜는 D-11, 기관 날짜는 D-10을 반환함을 확인했습니다.
① apps/web/src/App.tsx:48 — 기관 날짜는 KST로 즉시 계산됩니다. 사업 목록 로딩·실패 시에는 배지가 렌더링되지 않습니다
(apps/web/src/pages/settings/org/ProjectsSection.tsx:287).
② apps/web/src/context.ts:22 — useOrgToday만 추가되어 기존 결재·홈·상단 바의 날짜 경로에 영향이 없습니다.
③ e2e/behaviors/settings-org.spec.ts:180 — 브라우저를 UTC로 설정하고 KST 02:15에 시계를 고정해 기관 오늘로부터 10일 뒤
에 종료하는 사업의 D-10을 단언합니다. E2E는 재실행하지 않았습니다.

- 판정: 통과 → 병합.
