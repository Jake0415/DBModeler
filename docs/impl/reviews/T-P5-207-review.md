# T-P5-207 리뷰 기록 — DB 카탈로그 연결 화면

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 2c717268
치명 0 · 높음 4 · 중간 2 · 낮음 0 → **막는 실패 3 → [수정 1](../specs/T-P5-207-fix1.md)**, TP5207-02는 [D-167](../decisions/D-167-p5-208-207-r1.md)로 209 뒤

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5207-01 | 높음 | apps/web/src/pages/ddl/DbmsCmpPanel.tsx:62 | 서버 403을 일반 오류로 바꿔 권한 안내 없음 · 버튼 활성(시스템 홈 · 산출물도) | 수정 1 |
| TP5207-02 | 높음 → 미룸 | e2e/behaviors/p5-207-catalog-links.spec.ts:5 | BH-settings-154를 모의 409로 확인 | F-1646 [속도] — 보관 원천 서버(209) 뒤 E2E |
| TP5207-03 | 높음 | p5-207-catalog-links.spec.ts:195 | BH-ddl-018 · 019 분기가 화면 숫자로 골라지고 이전 결과로 통과 가능 | 수정 1 |
| TP5207-04 | 높음 | p5-207-catalog-links.spec.ts:223 | BH-ddl-029 외 n건 · 확정본 미포함 안내 E2E 단언 없음 | 수정 1 |
| TP5207-05 | 중간 | DbmsCmpPanel.tsx:87 | 판 조회 전 ALTER 버튼 활성 | F-1644 |
| TP5207-06 | 중간 | p5-207-catalog-links.spec.ts:208 | 운영 원천 우선 · 원천 전환 E2E 없음 | F-1645 |

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 6e70af58

• 치명 0 · 높음 1 · 중간 0 · 낮음 0
  • [TP5207-01] 높음 · 안 고쳐짐. 시스템 홈에서 요약 조회가 한 번 성공한 뒤 재조회가 403을 받으면, React Query가 이전 데
    이터를 유지해 요약과 링크가 계속 표시됩니다. 403 안내를 캐시 데이터보다 먼저 표시하고, 성공 후 403을 받는 회귀 테스트
    를 추가해야 합니다. 근거는 수정 1 지시서 1항입니다. DbcatCell.tsx:22 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-
    107/apps/web/src/pages/system/DbcatCell.tsx:22)
  • [TP5207-03] 고쳐짐. 고정 자료로 차단·경고만·문제 없음 세 분기를 검증하고, ALTER 전환 뒤 해당 프리셋의 서버 응답을 기
    다려 배너와 점검표를 확인합니다. p5-207-catalog-links.spec.ts:222 (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/
    e2e/behaviors/p5-207-catalog-links.spec.ts:222)
  • [TP5207-04] 고쳐짐. 앞 6행과 외 2건을 확인합니다. basis=conf로 바꾸는 route는 화면에서 선택할 수 없는 조건을 만들며,
    실제 서버가 반환한 used: null과 화면의 빠짐 안내를 모두 검증합니다. p5-207-catalog-links.spec.ts:296 (/C:/Users/ysh/
    orca/workspaces/DBModeler/t-p3-107/e2e/behaviors/p5-207-catalog-links.spec.ts:296)
  403 재조회 뒤 캐시가 유지되는 동작을 확인했습니다. Vitest와 E2E는 재실행하지 않았습니다.

판정(조정자): 막는 실패 1(TP5207-01 남음) → 수정 2([T-P5-207-fix2](../specs/T-P5-207-fix2.md), opus-5-5 medium).

## 재리뷰 2 (2026-12-15, gpt-6.2-sol medium) — 커밋 4eef4123

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

[TP5207-01] 고쳐짐 · [DbcatCell.tsx:23](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/web/src/pages/system/DbcatCell.tsx:23) · 성공 후 재조회에서 403을 받으면 캐시된 요약과 링크가 사라지고 권한 안내가 표시됩니다. 추가된 단위 테스트 3건과 시스템 홈 E2E의 단언을 확인했습니다.

`4eef4123`의 수정 범위를 검토했습니다. Vitest 21건과 E2E 14건 통과는 작업자 보고 기준이며, 재실행은 하지 않았습니다.

판정(조정자): 통과 → 병합 4adafb4b.
