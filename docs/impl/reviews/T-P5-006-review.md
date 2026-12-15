# T-P5-006 리뷰 기록

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 f7d9b3ba
치명 0 · 높음 3 · 중간 4 · 낮음 0 → **막는 실패 3 → 수정 1**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5006-01 | 높음 | apps/web/src/pages/home/HomePage.tsx:410 | 홈 집계 연결이 일부 행뿐 — 대리인 대기 0건이면 BH-home-010 행 숨김(null과 0 구분 없음), 결재 흐름 · 오래 머무는 결재 등 나머지 지정 행 미연결 | 수정 1 |
| TP5006-02 | 높음 | HomePage.tsx:439 | 집계가 늦거나 실패하면 연결 신청 대기 영역에도 '확정 신청' 링크(BH-home-026 · HomeAreaRow.next) | 수정 1 |
| TP5006-03 | 높음 | e2e/behaviors/p4-g6s5-home.spec.ts:747 | BH-home-040 여러 문구 · 3건 초과를 조건부로만 검사 | 수정 1 |
| TP5006-04 | 중간 | apps/web/src/pages/home/useHome.ts:173 | F-1532 작업본 · 제출 사본 검증이 ver 달라도 통과 | F-1629 |
| TP5006-05 | 중간 | apps/web/src/pages/home/todo.ts:92 | 재검사 실패 행 '가장 오래' 칸 항상 — (집계 계약에 최장 일수 필요) | F-1630 |
| TP5006-06 | 중간 | p4-g6s5-home.spec.ts:709 | BH-home-012가 승인 응답을 버리고 집계 1건 이상만 확인 | F-1631 |
| TP5006-07 | 중간 | apps/web/src/pages/excel-import/ExcelImportPage.tsx:947 | 겹침 대상 행 번호가 남아 파일을 바꾸면 같은 번호 행 자동 선택 | F-1632 |

- 조정자 판단: p4-107-home.spec.ts는 공용 DB 복구(환경)로 미판정 → 수정 1에서 다시 돌린다. F-1529 화면 몫은 005 범위(settings/org/OrgTab.tsx) — 005 병합 뒤 처리.

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 dcca624b
치명 0 · 높음 1 · 중간 0 · 낮음 0 → **막는 실패 1 → [수정 2](../specs/T-P5-006-fix2.md)**

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5006-01 | 높음(남음) | apps/web/src/pages/home/todo.ts:81 | 대리인 0건은 고쳐짐. 목록 날짜를 읽으면 기관 SLA 대신 고정 3일로 기한 넘김 · 병목 판정(목업 app.js:2711) | 수정 2 |
| TP5006-02 · 03 | — | — | 고쳐짐 | — |

- 수정 2 결과(커밋 219e8a23, opus-5-5 medium): todo.ts slaOf(결재 통계 → 홈 집계 → 3일)를 목록 판정 · 흐름 병목에 적용. home vitest 123 · E2E 17 통과.

## 재리뷰 2 (2026-12-15, gpt-6.2-sol medium) — 커밋 219e8a23
치명 0 · 높음 0 · 중간 0 · 낮음 1 → **통과**. TP5006-01 고쳐짐. TP5006-08(낮음) → F-1647. 병합.
