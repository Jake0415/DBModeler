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
