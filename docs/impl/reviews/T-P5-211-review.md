# T-P5-211 리뷰 기록 — 실제 DBMS 시험(카탈로그 CSV · CP949)

## 리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 ef0f4cd9
치명 0 · 높음 2 · 중간 3 · 낮음 0 → **막는 실패 2 → 수정 1**(도구 작업 — 수정 2회까지)

| 번호 | 심각도 | 위치 | 내용 | 처리 |
|---|---|---|---|---|
| TP5211-01 | 높음 | packages/domain/src/dbcat.ts:160 (api · worker 사본) | 유효한 CP949 확장 글자(똠 8C 63)를 읽기 오류로 막음 — C1 계약 §3은 바르게 디코딩. TextDecoder('euc-kr')는 UHC 확장 영역을 모름 | [수정 1](../specs/T-P5-211-fix1.md) — 의존성 없이 계산으로 디코딩 |
| TP5211-02 | 높음 | apps/api/test/integration/dbcat-dbms-csv.test.ts:159 | T11을 50만 컬럼 · 29.3MiB만 측정 — 시험 계획 §3-1은 100MiB 경계 | 수정 1 |
| TP5211-03 | 중간 | apps/worker/src/dbcat/csv-count.ts:125 | 잘라 버린 뒷부분의 C1을 놓침 | F-1634 |
| TP5211-04 | 중간 | apps/api/src/dbcat/dbcat-schema-spelling.ts:17 | 첫 원천의 스키마가 비면 철자 비교 기준이 빠짐 | F-1635 |
| TP5211-05 | 중간 | apps/api/test/integration/dbcat-dbms-csv.test.ts:90 | 종료 실패 시 컨테이너가 남음 | F-1636 |

- 수정 1 결과(커밋 9c05348b, opus-5-5 medium): 의존성 없는 CP949 디코더(KS X 1001은 런타임 euc-kr, UHC 확장 8822자는 계산, 세 사본 동치 · Windows 949 전수 대조). T11 100MiB 경계: 미리보기 28.7초 · 판 저장 54.9초 · 비교 37.9초 · 합계 123.5초, 100MiB+1바이트는 413 DBCAT_FILE_TOO_LARGE.

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 9c05348b
치명 0 · 높음 0 · 중간 0 · 낮음 0 → **통과**. TP5211-01 · 02 고쳐짐, 의존성 추가 없음. 병합.
