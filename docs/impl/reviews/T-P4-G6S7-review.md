# T-P4-G6S7 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, 4135a6f5 · 770a6da1)
• 치명 0 · 높음 7 · 중간 0 · 낮음 0
  • [TP4G6S7-01] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:819 · BH-settings-038. 사유 창을 연 뒤 다른 탭에서 계
    정을 바꾸면 최종 저장은 사용자 확인을 건너뛴다. 쓰기 직전에 다시 확인하고 새로고침 안내와 입력 유지를 E2E로 검증한다.
  • [TP4G6S7-02] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:523 · 사용자 확인 응답을 기다리는 동안 되돌리거나 편집
    해도 클릭 당시 값으로 저장이 진행된다. 확인 중 편집과 되돌리기를 잠그거나 초안이 바뀌면 저장을 취소한다.
  • [TP4G6S7-03] 높음 · apps/web/src/pages/settings/org/OrgTab.tsx:283 · BH-settings-024. 시스템 결재선 감사 등이 검색 결
    과 첫 100건을 채우면 기관 결재선의 기록이 다음 페이지에 있어도 빈칸으로 표시된다. 서버에서 행위와 대상을 정확히 필터
    링한 뒤 최신 한 건을 조회한다.
  • [TP4G6S7-04] 높음 · e2e/behaviors/p4-g6s4-settings-org.spec.ts:216 · 운영 목표의 마지막 변경 표시와 감사 E2E가 빠진
    상태에서 BH-settings-024·039가 통과로 집계된다. 운영 목표까지 구현·검증하거나 해당 행의 통과 집계를 보류한다(D-094
    §6).
  • [TP4G6S7-05] 높음 · apps/api/src/approvals/approvals.service.ts:1260 · 운영 목표와 결재선을 함께 저장하면 알림 본문에
    서 운영 목표 변경이 빠진다. 결재선·자기 승인 변경을 발송 조건으로 유지하면서 목업 494~501줄처럼 즉시 적용된 변경을 본
    문에 모두 담는다.
  • [TP4G6S7-06] 높음 · apps/web/src/pages/settings/UserPanel.tsx:107 · BH-settings-120. 담당 배정이 유지된 중지 시스템은
    조회 목록에서 빠져 이름 대신 코드가 표시된다. 중지 시스템을 포함하는 관리 목록으로 이름을 해석한다.
  • [TP4G6S7-07] 높음 · e2e/behaviors/p4-g6s4-settings-users.spec.ts:543 · G6S4-07의 실제 만료 검증이 남아 있다. 기존 통
    합 시험은 만료값을 직접 주입하므로 초기화가 잘못된 유효기간을 발급해도 통과한다. 초기화로 발급한 비밀번호의 24시간 경
    계와 만료 후 거절을 통합 시험에서 확인한다.
  지정 diff를 정적으로 리뷰했고 git diff --check를 통과했다. 테스트는 재실행하지 않았다.

판정: 높음 01 ~ 07 → 수정 1.
