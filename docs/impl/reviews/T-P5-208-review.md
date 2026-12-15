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

## 재리뷰 1 (2026-12-15, gpt-6.2-sol medium) — 커밋 1613147b

• 치명 0 · 높음 2 · 중간 0 · 낮음 0
  • [TP5208-01] 고쳐짐 · ddl-parse.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/rules/src/ddl-
    parse.ts:310) · DBMS별 이름 비교에 따옴표가 반영되고 제약 이름의 철자가 보존됩니다.
  • [TP5208-02] 안 고쳐짐 · 높음 · ddl-parse.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/rules/src/ddl-
    parse.ts:860) · 첫 스키마가 APP일 때 a.sql의 CREATE TABLE P를 b.sql의 ALTER TABLE APP.P와 COMMENT ON TABLE APP.P가 찾
    지 못합니다. REFERENCES APP.P도 누락되는 것을 재현했습니다. C3 §2-3에 따라 카탈로그의 대상 조회에서 스키마 생략을 첫
    스키마로 해석하고, 혼용 사례를 테스트에 추가해야 합니다.
  • [TP5208-03] 안 고쳐짐 · 높음 · dbcat.openapi.json (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/api-
    client/contract/fragments/dbcat.openapi.json:2721) · 타입과 DB 제약은 수정됐으나 저장 API 설명은 DDL 판을 fmt = v1로
    명시하고, 미리보기 설명도 v1을 유지합니다. 두 설명을 C3 §2-3 및 D-167의 fmt: 'ddl'과 일치시켜야 합니다.
  • [TP5208-04] 고쳐짐 · p5-208-dbcat-c3-contract.test.ts (/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/api-
    client/test/p5-208-dbcat-c3-contract.test.ts:74) · 기존 오류 코드를 유지하고 D-167 대응표를 OpenAPI 설명과 계약 테스
    트에 반영했습니다.
  관련 테스트 139개 통과. foldNames를 생략하는 기존 DDL 가져오기 경로에서 회귀를 발견하지 못했습니다. DB 통합 테스트는 재
  실행하지 않았습니다. F-1642는 후속입니다.

판정(조정자): 막는 실패 2(TP5208-02 · 03 남음) → 수정 2([T-P5-208-fix2](../specs/T-P5-208-fix2.md), opus-5-5 medium). 수정 2 커밋 bf006c3f → 재리뷰 2(Sol medium).

## 재리뷰 2 (2026-12-15, gpt-6.2-sol medium) — 커밋 bf006c3f

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

- **[TP5208-02] 고쳐짐** · [ddl-parse.ts:868](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/rules/src/ddl-parse.ts:868) · 여러 파일에서 첫 스키마를 명시하거나 생략해도 양방향으로 같은 테이블에 `ALTER`, `COMMENT`, FK가 연결됩니다.
- **[TP5208-03] 고쳐짐** · [dbcat.openapi.json:2721](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-110/packages/api-client/contract/fragments/dbcat.openapi.json:2721) · 저장과 미리보기 설명 모두 C3 §2-3 및 D-167에 맞게 DDL 판을 `fmt = ddl`로 명시합니다.

`defaultSchema`를 주지 않는 101·104 호출의 테이블 조회와 `checkFks` 판정은 기존 동작과 같습니다. 수정 2 커밋 `bf006c3f`에서 관련 Vitest 5개 파일을 스레드 방식으로 실행해 107개 통과, 실패와 건너뜀은 각각 0개였습니다.

판정(조정자): 통과 → 병합 e8d11161. 병합 뒤 G4에서 apps/api 계약 대조 시험 6건 실패 → [D-168](../decisions/D-168-p5-208-g4-209-path.md).
