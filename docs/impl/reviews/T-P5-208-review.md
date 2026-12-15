# T-P5-208 리뷰 기록 — DB 카탈로그 C3 계약

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 2dd2d781
치명 0 · 높음 4 · 중간 2 · 낮음 0 → **막는 실패 3 → [수정 1](../specs/T-P5-208-fix1.md)**, TP5208-04는 [D-167](../decisions/D-167-p5-208-207-r1.md)로 기존 코드 유지

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5208-01 | 높음 | packages/rules/src/dbcat-ddl.ts:149 | 따옴표 · DBMS별 이름 규칙 무시 — "ID"와 id 중복 처리, FK 대소문자 무시, 제약명 소문자화 | 수정 1 |
| TP5208-02 | 높음 | packages/rules/src/dbcat-ddl.ts:118 | 테이블 정의와 ALTER · COMMENT가 다른 파일이면 PK · 코멘트 누락 | 수정 1 |
| TP5208-03 | 높음 | packages/api-client/contract/fragments/dbcat.openapi.json:8189 | C3:55 fmt:'ddl'인데 OpenAPI · DB는 v1만 | 수정 1(C3대로 ddl) |
| TP5208-04 | 높음 → 결정 | dbcat.openapi.json:5596 | C3 §5 오류 코드 이름과 다름 | D-167 — C3가 (기존)이라 밝힌 코드라 기존 코드 유지, 설명에 대응 |
| TP5208-05 | 중간 | packages/db/migrations/0044_p5_208_dbcat_c3.sql:44 | 보관 사본 열 최초 기록 권한 | F-1642 |
| TP5208-06 | 중간 | packages/rules/src/dbcat-ddl.ts:152 | 컬럼 중복 검사 제곱 비용 | F-1643 |
