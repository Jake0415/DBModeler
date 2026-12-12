# T-P4-010 리뷰

## 리뷰 1(gpt-6.2-sol · medium, 2026-12-13) — 105280b2

```
• 치명 0 · 높음 4 · 중간 3 · 낮음 1
  TP4010-01 · 높음 · std-common.html:484 (docs/ux/mockups/std-common.html:484)
  현재 판을 고른 뒤 [다시 고르기]를 눌러도 고정된 2026.05 샘플만 다시 읽으므로 더 최신 판을 고를 수 없습니다. D-120 ①과
  F-1263에 맞게 최신 판을 선택해 비교와 신청까지 이어지는 목업 경로를 만들고, BH-std-common-028과 변경 기록에 반영하세요.
  TP4010-02 · 높음 · std-common.html:436 (docs/ux/mockups/std-common.html:436)
  dict.common 권한이 없는 사용자가 현재 판을 읽으면, 판 상태가 권한보다 먼저 판정되어 흐린 [신청하기]가 나타납니다. 29-
  rbac-r2 F-40·R-17에 따라 버튼 숨김과 조회 전용 안내는 권한으로 결정하고, 진행 중 신청이 있으면 파일 선택 차단을 적용하
  세요.
  TP4010-03 · 높음 · app.js:206 (docs/ux/mockups/assets/app.js:206)
  수정 전에 결재함을 저장한 브라우저는 dbm-docs의 기존 제목을 읽습니다. 원본 열람 권한이 없는 결재 열람자에게도 파일명이
  계속 표시됩니다. F-1238에 따라 기존 엑셀 결재 문서의 표시·검색 제목에도 묶음 ID를 적용하세요.
  TP4010-04 · 높음 · app.js:3835 (docs/ux/mockups/assets/app.js:3835)
  만료 후 복귀 주소를 페이지 로드 시점에 저장하고 #도 빼므로, 화면 안에서 바꾼 탭이나 링크 상태를 재로그인 후 잃습니다.
  14-user-account-auth §4에 따라 만료 시점의 쿼리와 #를 보존하고 시연용 idle만 제거하세요.
  TP4010-05 · 중간 · model.html:1716 (docs/ux/mockups/model.html:1716)
  기존 속성을 FK로 연결할 때 보안 값이 부모와 달라도, 용어 적용은 자식의 기존 sec·enc를 복원한 뒤 부모를 따른다고 표시합
  니다. F-1234와 BH-model-166의 설명대로 연결된 부모 키의 보안 값을 적용하거나, 실제 동작에 맞게 문구와 추적 행을 고치세
  요.
  TP4010-06 · 중간 · settings.json:676 (docs/impl/trace/behaviors/settings.json:676)
  대상 DBMS가 조회 전용이어도 명명 템플릿은 편집할 수 있고, 설정 화면은 그 변경의 영향 범위를 [영향 미리보기]에서 확인하
  도록 안내합니다. 24-settings-layout-guide §11과 25-correction-flows에 맞춰 BH-settings-047의 P6 제외 근거와 변경 기록을
  다시 판정하세요.
  TP4010-07 · 중간 · app.js:3838 (docs/ux/mockups/assets/app.js:3838)
  브라우저가 타이머 실행을 늦춘 상태에서 30분이 지난 뒤 첫 입력이 들어오면, 만료 검사 전에 마지막 입력 시각이 갱신됩니다.
  14-user-account-auth의 30분 기준에 맞춰 입력을 반영하기 전에 만료 여부를 확인하세요.
  TP4010-08 · 낮음 · _shell.json:813 (docs/impl/trace/behaviors/_shell.json:813)
  만료 5분 전 예고의 사양은 06-ux-review-plan §3의 SC-56에 있습니다. BH-_shell-061 참조에 SC-56을 추가하고 변경 기록의 근
  거도 맞추세요.
  main...HEAD와 관련 사양을 정적으로 검토했습니다. 지정된 범위에 따라 시험은 실행하지 않았습니다.
```

판정: 높음 01 ~ 04 → 수정 1. 05 ~ 07(중간) · 08(낮음) → followups.
