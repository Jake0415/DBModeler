# T-P4-G6S8 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, fe2cb5d5)
• 치명 0 · 높음 5 · 중간 2 · 낮음 0
  • [TP4G6S8-01] 높음 · apps/web/src/pages/home/useHome.ts:148 — 준수율 조회가 최신 확정본을 우선해, 새 작업본을 편집 중
    인 영역의 단계와 다음 행동이 이전 판의 미준수 수로 결정됩니다. BH-home-026·027에 맞춰 areasList와 같은 버전 기준으로
    조회하세요.
  • [TP4G6S8-02] 높음 · apps/web/src/pages/home/useHome.ts:149 — 확정본이 없고 검토 사본 열람 권한이 없는 영역 하나가 403
    을 반환하면 업무 영역 표 전체와 관련 현황이 사라집니다. BH-home-023·024에 맞춰 실패를 해당 행에 한정하고, 확인된 행은
    표시하세요.
  • [TP4G6S8-03] 높음 · apps/web/src/pages/home/sections.ts:186 — 다른 사람이 만든 후보에 모델러가 발생 위치를 추가하면
    자기 홈에 그 후보가 나오지 않습니다. BH-home-037과 목업 home.html:179에 맞춰 후보 상세의 places[].by.id로 판정하고 공
    동 등록을 검증하세요.
  • [TP4G6S8-04] 높음 · apps/web/src/pages/home/HomePage.tsx:235 — BH-home-028의 ‘미적용 규칙’ 안내가 빠졌습니다. 기존
    rulePolicyGet이 반환하는 body를 offRules로 읽어 /rules?f=off 링크를 표시하고, 규칙을 끈 상태를 시험하세요.
  • [TP4G6S8-05] 높음 · apps/web/test/home-g6s8.test.ts:104 — BH-home-026은 연결 신청 분기가 미구현이라 E2E에서 fixme인
    데, 단위 시험 두 건에는 같은 태그가 붙어 통과합니다. D-094 §6에 따라 부분 시험에서 태그를 빼고 fixme를 유지하세요.
  • [TP4G6S8-06] 중간 · apps/web/src/pages/home/HomePage.tsx:380 — 모델러에게 표시하지 않는 영역까지 영역별 준수율 요청을
    동시에 보냅니다. 모델러는 표시 대상만 조회하고, 전체 현황 집계에서도 동시 요청 수를 제한하세요.
  • [TP4G6S8-07] 중간 · apps/web/src/pages/home/useHome.ts:217 — 조회 기간 안에 변경 이력이 1만 건을 넘으면 일부만 읽고 6
    주 막대와 월간 건수를 확정값으로 표시합니다. API 상한에 도달하면 집계가 불완전하다는 상태를 표시하세요.
  fe2cb5d5만 정적 검토했습니다. TP4G6S5-04의 0건 분기 단언이 BH-home-020으로 옮겨진 것을 확인했고, 시험은 재실행하지 않았
  습니다.

판정: 높음 01 ~ 05 + SC-55 회귀(screens-p1:35, 작업자 보고) → 수정 1(opus-5-5 medium). 중간 06 · 07 → F-1525 · 1526.
