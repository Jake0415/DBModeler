# T-P5-213 리뷰

## 리뷰 1 — Jake0415/t-p5-213 27a8ad98 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 4 · 중간 2 · 낮음 0
  • [TP5213-01] 높음 · apps/web/test/db-catalog-page.test.ts:703 · BH-001로 바꾼 시험은 없는 시스템의 404 대체 경로를 확
    인합니다. BH-001이 요구하는 정상 진입의 제목, 원천 목록, tab을 단언하거나 태그를 제거하세요. 근거 docs/impl/trace/
    behaviors/db-catalog.json:9.
  • [TP5213-02] 높음 · apps/web/test/db-catalog-page.test.ts:763 · 같은 원천에서 늦게 온 A 응답을 버리는 시험은 V1-04에
    해당합니다. BH-012의 파일 읽기 규칙이나 R-04의 원천·스키마 변경을 단언하도록 보강하거나 두 태그를 제거하세요. 근거
    docs/ux/review/customer-feedback-1201/03-c1-contract.md:78.
  • [TP5213-03] 높음 · e2e/behaviors/p5-205-db-catalog.spec.ts:179 · 원천이 이미 있으면 BH-007 단언을 전부 건너뛰고 통과
    합니다. API로 원천 없는 전용 시스템을 준비하고 빈 상태 안내를 항상 확인하세요. 근거 docs/impl/trace/behaviors/db-
    catalog.json:95.
  • [TP5213-04] 높음 · e2e/behaviors/p5-205-db-catalog.spec.ts:415 · 두 판을 준비하지만 패널 닫힘과 sel 제거만 확인해, 실
    제 판이 바뀌지 않아도 BH-027이 통과합니다. 준비한 판 ID로 snap 변경을 확인하고 두 판에서 T027_T 표시가 달라지는지 단
    언하세요. 근거 docs/impl/trace/behaviors/db-catalog.json:365.
  • [TP5213-05] 중간 · apps/web/test/session-gate.test.ts:131 · /import는 현재 ScreenPlaceholder이고 단언 수는 그대로입니
    다. T-P5-104가 실제 화면을 붙이면 data-screen 의존 때문에 회귀가 반복될 수 있습니다. 경로와 화면 제목을 함께 확인해
    세션 승인 전후를 구분하세요.
  • [TP5213-06] 중간 · e2e/behaviors/p5-205-db-catalog.spec.ts:488 · 남은 BH-040 fixme에는 서버 404 사유가 적혀 있습니다.
    중지 상태는 앞선 BH-039에 의존하므로, 해제할 때 BH-040에서 전용 시스템을 직접 중지하고 대체 화면의 쓰기 잠금까지 단언
    하세요.
  키 수 3은 목업의 고유 제약 집계와 일치합니다(docs/ux/mockups/assets/dbcat.js:311). API 전환, 권한 판정, canOf 기본 동
  작, 변경 파일 범위에서 추가 지적은 없습니다. 기존 서버는 권한 허용 시 reason: ''를 반환해 생성 계약의 null과 다릅니다
  (apps/api/src/dbcat/dbcat-sources.service.ts:77). 이번 리뷰에서 시험은 재실행하지 않았습니다.

- 판정: 높음 4(시험 태그 · 조건부 통과 — D-094 §6) → 수정 1(opus-5-5 medium, t-p3-108). TP5213-05 → F-1603, TP5213-06 → F-1604(206이 BH-040 fixme 풀 때), 서버 reason 빈 문자열 vs 계약 null → F-1605(204에 전달).
- 할 것 0(session-gate) 고침은 문제 없음 — 수정 1 병합 때 함께 main에 들어가 G4 실패를 닫는다.

## 재리뷰 1 — c74ff1c8 (gpt-6.2-sol · medium, 2026-12-15)

  n · 낮음 n'(모두 고쳐졌으면 '치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과') 그 아래 지적마다 [TP5213-nn] 심각도 · 파일:줄
  · 문제 · 고칠 방향. 짧게.  보고는 이 대화에 텍스트로 남긴다. 보고 첫 줄은 반드시 '치명 n · 높음 n · 중간 n · 낮음
  n'(지적 없으면 '치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과').
• Orca 명령 없이 지정된 수정 diff와 기존 지적 4건만 확인하겠습니다. using-superpowers, karpathy-guidelines, receiving-
  code-review 스킬을 적용하겠습니다.
    ▸ Ran 4 commands
› Orca 명령은 쓰지 않는다(EPERM은 무시). 이 세션 모델은 rv.sh가 띄운 gpt-6.2-sol · medium(하단 상태줄)이다. 파일 C:/
  Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/rev-p5-213-r1.md
  를 읽고 그대로 리뷰한다. 보고는 이 대화에 텍스트로 남긴다. 첫 줄은 반드시 '치명 n · 높음 n · 중간 n · 낮음 n'. 파일 경
  로는 상대 경로 파일:줄로 짧게 적는다. 보고는 15줄 안으로.
▸ Worked for 2m 26s • 11:23 AM
• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
  • [TP5213-01] 해결 · apps/web/test/db-catalog-page.test.ts:51 · 404 대체 경로 단언을 유지했고, 정상 진입의 제목·원천 목
    록·탭은 별도 시험에서 확인합니다.
  • [TP5213-02] 해결 · apps/web/test/db-catalog-page.test.ts:223 · 늦은 응답을 버리는 단언을 유지했습니다. 파일 읽기 규칙
    은 별도 시험에서, C1 R-04의 원천 변경과 지문 불일치는 같은 파일의 342행에서 확인합니다. 추적표의 RBAC R-04 시험도 확
    인했습니다.
  • [TP5213-03] 해결 · e2e/behaviors/p5-205-db-catalog.spec.ts:177 · DCNOSRC를 API로 준비하고, 일반 계정과 Admin의 빈 상
    태를 조건 없이 단언합니다. DB 직접 삽입은 없습니다.
  • [TP5213-04] 해결 · e2e/behaviors/p5-205-db-catalog.spec.ts:400 · 준비한 두 판 ID로 전환하며 URL의 snap, T027_T의 표시
    ·제거·재표시, 상세 패널 닫힘을 단언합니다.
  커밋 c74ff1c8의 diff와 관련 단언을 검토했습니다. git diff --check는 통과했고, 테스트는 실행하지 않았습니다.

- 판정: 통과 → 병합.
