# T-P4-G6S5 리뷰 기록

## 리뷰 1 (gpt-6.2-sol medium, 343e9dbb)
• 치명 0 · 높음 8 · 중간 1 · 낮음 0
  [TP4G6S5-01] 높음 · e2e/behaviors/p4-g6s5-confirm.spec.ts:147 · N-02는 화면이 PATCH를 보내거나 409 뒤 대기 요청이 남아
  도 통과할 수 있습니다. 저장 클릭 시 PATCH가 없고, 직접 호출 전후 요청 목록이 같은지 단언하세요. 근거 settings.html:684,
  claude-r2rbac-agree.md:134.
  [TP4G6S5-02] 높음 · e2e/behaviors/p4-g6s5-confirm.spec.ts:107 · N-05는 승인 403·대기함·홈 공백을 확인하지만,
  approversFor가 대기 DA를 인원에 포함하는 회귀는 놓칩니다. 확인 전후 문서의 stepApprovers를 단언하세요. 근거 claude-
  r2rbac-agree.md:146.
  [TP4G6S5-03] 높음 · e2e/behaviors/p4-g6s5-home.spec.ts:199 · BH-home-007/011은 후보 행의 빈 상태 칸을 기대하지만 목업은
  —를 표시합니다. 상태 문구를 목업에 맞추고 결재 대기 행의 상태와 [결재함] 링크도 확인하세요. 근거 home.html:99,
  home.html:135.
  [TP4G6S5-04] 높음 · e2e/behaviors/p4-g6s5-home.spec.ts:290 · BH-home-020은 미준수 영역 하나만 만들어 첫 영역 선택을 검
  증하지 못합니다. 미준수 영역을 둘 이상 만들고 첫 영역 링크를 확인하세요. 미준수 0건이면 목업에서 행이 숨겨지므로 #areas
  대체 링크의 적용 조건도 정리하세요. 근거 home.json:268, home.html:115.
  [TP4G6S5-05] 높음 · e2e/behaviors/p4-g6s5-home.spec.ts:173 · BH-home-050은 다른 DA를 새 브라우저 컨텍스트에서 열어, 닫
  기 상태를 사용자 공통 키로 저장해도 통과합니다. 같은 컨텍스트에서 계정을 바꿔 카드 표시를 확인하세요. 근거
  home.html:226, home.html:236.
  [TP4G6S5-06] 높음 · e2e/behaviors/p4-g6s5-home.spec.ts:134 · BH-home-051은 Admin·기관 담당자의 모델러 겸임 시 [내 신청]
  위치를 빠뜨렸고, .lf만 확인해 실제 4:8 비율이 깨져도 통과합니다. 겸임 배치와 렌더링된 열 너비를 확인하세요. 근거
  home.html:13, home.html:233.
  [TP4G6S5-07] 높음 · e2e/behaviors/p4-g6s5-outputs.spec.ts:163 · BH-outputs-019는 양식과 표지를 동시에 바꿔, 표지 문구가
  체크박스를 무시하고 양식에만 연동돼도 통과합니다. 옵션을 하나씩 바꿔 생성 토스트를 확인하세요. 근거 outputs.html:209.
  [TP4G6S5-08] 높음 · e2e/behaviors/p4-g6s5-home.spec.ts:20 · 홈은 가져오기 워커 종료 전에 DB를 복원합니다. 산출물도 종료
  완료를 기다리지 않습니다(p4-g6s5-outputs.spec.ts:26). 실패 시 워커가 복원된 DB에 접근할 수 있으므로 생성 즉시 추적하고
  beforeRestore에서 종료를 확인하세요. 근거 scenario-db.ts:159, p4-008-excel-import.spec.ts:46.
  [TP4G6S5-09] 중간 · e2e/behaviors/p4-g6s5-confirm.spec.ts:53 · town 재개 요청은 시드 복원 뒤 실행되고 응답도 검사하지
  않습니다. 시드 복원이 중지·겸임 역할·담당을 되돌리고 지문을 검사하므로 중복 POST를 제거하세요. 근거 scenario-db.ts:245.
  정적 리뷰에서 직접 SQL 쓰기와 파일 간 실행 순서 의존은 발견하지 않았습니다. 홈 fixme 18건은 행 전체를 검증할 구현이 부
  족하고, BH-outputs-008은 F-1275의 시험 데이터 제약이 남아 있습니다. git diff --check는 통과했고 E2E는 재실행하지 않았습
  니다.

판정: 높음 01 ~ 08 → G6S5 수정 1, 중간 09 → followups. 홈 미구현 18행 → T-P4-G6S8(D-157).
