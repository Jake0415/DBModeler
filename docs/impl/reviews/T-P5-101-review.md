# T-P5-101 리뷰

## 리뷰 1 — Jake0415/t-p5-101 d8cb2288 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 10 · 중간 2 · 낮음 0
  • [TP5101-01] 높음 · packages/rules/src/ddl-parse.ts:761 · DDL_TABLE_SYNTAX가 테이블 전체를 제외한다. 목업은 읽지 못한
    줄만 버리고 테이블을 유지하며 읽기 경고와 버린 줄을 표시한다(docs/ux/mockups/import.html:131–137, 210–226). 가져오기
    판정과 계약을 목업에 맞춘다.
  • [TP5101-02] 높음 · packages/rules/src/ddl-parse.ts:653,732 · two.t가 없으면 COMMENT·ALTER·INDEX가 one.t에 붙고, FK도
    이름만 같은 다른 스키마에 연결된다. 명시한 스키마로만 해석하고 미해결 대상을 경고로 남긴다(T-P5-101 §1).
  • [TP5101-03] 높음 · packages/rules/src/ddl-parse.ts:733 · FOREIGN KEY(a,b) REFERENCES p(a)에 부모 PK의 둘째 열을 채워
    잘못된 제약을 정상 관계로 바꾼다. 참조 열 목록 전체를 생략했을 때만 PK를 보충하고, 명시한 열의 개수가 다르면 경고한다
    (docs/ux/mockups/import.html:202).
  • [TP5101-04] 높음 · packages/rules/src/ddl-parse.ts:320 · pid INT REFERENCES p NOT NULL에서 NOT을 FK 옵션으로 소비해
    pid가 nullable로 바뀐다. FK 옵션은 NOT DEFERRABLE처럼 완전한 구문 단위로 소비한다(T-P5-101 §1).
  • [TP5101-05] 높음 · packages/rules/src/ddl-parse.ts:298 · lower 컬럼이 있는 테이블의 CREATE INDEX … (lower(n))을 lower
    컬럼 인덱스로 기록한다. 식을 보존하거나 미지원 경고로 표시한다(T-P5-101 §1).
  • [TP5101-06] 높음 · packages/rules/src/ddl-parse.ts:468 · id INT NOT NULL name VARCHAR2(20)에서 쉼표 누락을 진단하지
    않아 name 컬럼이 조용히 사라진다. 인식한 옵션과 잘못된 구문을 구분해 오류 줄을 남긴다(T-P5-101 §1).
  • [TP5101-07] 높음 · packages/rules/src/ddl-parse.ts:565 · Oracle ALTER TABLE … ADD (...)의 뒤쪽 제약에 문법 오류가 나
    도 앞에서 대기열에 넣은 PK가 적용된다. 문장 검증이 끝난 뒤 제약을 등록한다(T-P5-101 §1).
  • [TP5101-08] 높음 · packages/rules/src/ddl-parse.ts:85 · PostgreSQL E'…'의 이스케이프된 따옴표와 Oracle q'[…]’의 내부
    따옴표를 문자열 끝으로 처리해 세미콜론 뒤 정상 테이블까지 잃는다. 방언별 문자열 경계를 처리한다(T-P5-101 §1).
  • [TP5101-09] 높음 · packages/api-client/contract/fragments/model-imports.openapi.json:1713 · 공유 commit 계약은
    import_excel, DDL 업로드 계약은 import_ddl을 기록하라고 명시한다. 공유 commit에서 출처별 변경 묶음 종류와
    before_import 기록을 명시한다(T-P5-101 §3, W-1·S-20).
  • [TP5101-10] 높음 · packages/domain/src/ddl-import.ts:318 · 로컬 실체 엔터티와 ID 또는 물리명이 같으면 참조를 거절한
    다. 목업은 ID 충돌 시 참조 사본에 별도 ID를 부여한다(docs/ux/mockups/model.html:3392–3395). 원본 영역과 원본 ID가 같
    은 참조의 중복을 판정하고 로컬 ID 충돌은 별도로 처리한다.
  • [TP5101-11] 중간 · packages/rules/src/ddl-parse.ts:539 · 테이블 중복 검사에서 누적 목록을 매번 훑는다. 2천·4천·8천 개
    입력에 약 0.46·1.85·7.86초가 걸렸다. 스키마와 이름을 키로 조회한다.
  • [TP5101-12] 중간 · packages/rules/test/ddl-parse.test.ts:23, packages/api-client/test/p5-101-ddl-move-
    contract.test.ts:136 · 추적 ID가 describe에만 붙은 사례가 있다. docs/impl/roles/_common.md §2-1에 따라 해당 동작을 단
    언하는 it 제목에 붙인다.
  • 검증 · 대상 Vitest 212개 통과(스레드 풀). 기존 단언은 의도된 계약 확장에 맞게 갱신됐고 쓰기 operation 106→108 및 경로
    ·ID 충돌 없음을 확인했다. 0043은 기존 행이 새 CHECK를 충족하며 SQL·스냅샷·journal이 일치한다. DB 통합 시험은 재실행하
    지 않았다.

- 작업자 판단 1(문법 오류 테이블 통째 제외): 조정자 결정 — 목업이 사양. 읽지 못한 줄만 버리고 테이블 유지 + 경고 · 버린 줄 표시(TP5101-01로 고침).
- 판정: 높음 10 → 수정 1(opus-5-5 medium, t-p3-105). TP5101-11 → F-1595, TP5101-12 → F-1596.

## 수정 1 — 8e7d0631 (opus-5-5 medium) — main 병합 e73ac14d(충돌 없음), 높음 10 고침 보고. 작업자가 sed -i 2회 사용을 스스로 보고(시험 고정값 · 주석).

## 재리뷰 1 — 8e7d0631 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 3 · 중간 0 · 낮음 0
  [TP5101-01] 높음 · packages/rules/src/ddl-parse.ts:640 · 줄바꿈 뒤 쉼표가 빠지면 경고에 name 줄만 표시되지만 앞 줄의 id
  도 초안에서 사라진다. 오류가 난 줄에서 복구하고 앞 줄의 컬럼과 PK를 보존한다. 근거 docs/ux/mockups/import.html:134.
  [TP5101-02] 높음 · packages/rules/src/ddl-parse.ts:886 · REFERENCES missing.p(id)가 경고 없이 대상 영역의 p.id에 연결되
  는 것을 가져오기 계획에서 확인했다. 스키마를 보존하고 해당 스키마에서 찾지 못하면 경고 후 관계를 제외한다. 근거 docs/
  impl/specs/T-P5-101-fix1.md:19.
  [TP5101-05] 높음 · packages/rules/src/ddl-parse.ts:332 · PostgreSQL의 abs(1) 식 인덱스가 abs 컬럼 인덱스로 기록된다. 숫
  자 괄호를 접두 길이로 해석하는 동작을 MySQL에 한정한다. 근거 docs/impl/specs/T-P5-101.md:17.
  기존 입력 기준 TP5101-03, 04, 06~10은 해결됐다. 참고로 07은 원래 재현 입력에서 PK가 남지 않지만, 뒤 제약 끝에 garbage를
  붙이면 여전히 PK가 적용된다.
  보고된 sed -i 변경에서 의도 밖 수정은 확인되지 않았다. 두 계약 조각의 변경 경로·연산 ID·스키마 이름도 기존 조각과 충돌
  하지 않았다.
  Vitest 96건 통과, 4건 실패. API 계약의 연산 10개 대 9개 불일치는 d8cb2288부터 있었으며 이번 수정으로 늘지 않았다. T-P5-
  102 동기화 범위다.

- 판정: 남은 높음 3(TP5101-01 · 02 · 05 — 이전 지적 미해결) → 수정 2(opus-5-5 medium, t-p3-105). 07 garbage 경우는 참고. sed -i 변경은 의도 밖 수정 없음.
- 병합 계획: 101 계약 변경으로 apps/api model-imports-contract.test.ts 4건 실패(d8cb2288부터, 102 BE 동기화 몫) → 101은 혼자 병합하지 않고 102를 101 브랜치 위에서 진행해 함께 병합.

## 수정 2 — 5225e784 (opus-5-5 medium) — 남은 높음 3 고침 보고.

## 재리뷰 2 — 5225e784 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과
  • [TP5101-01] 해결 · 줄바꿈 뒤 쉼표가 빠져도 앞줄의 컬럼과 PK를 보존하고 name 줄만 경고한다. TP5101-06은 목업의 복구 기
    준에 맞춰 컬럼 전체 목록을 정확히 단언하며, 경고와 제외 줄 검증도 유지한다.
  • [TP5101-02] 해결 · REFERENCES missing.p(id)와 DDL에 다른 스키마의 p만 있는 경우 모두 경고하고 planModelDef 관계에서
    제외한다. 같은 스키마를 참조하고 DDL에 p가 없으면 대상 영역의 p에 연결한다.
  • [TP5101-05] 해결 · PostgreSQL abs(1)은 식 인덱스 경고를 남기고 인덱스에서 제외한다. MySQL은 숫자 괄호를 접두 길이로
    처리한다.
  5225e784에서 Vitest 스레드 모드로 DDL 파서 시험 50건과 지정 입력 및 경계 사례 7건을 실행해 모두 통과했다.

- 판정: 통과. 병합은 102(BE 동기화 — apps/api model-imports-contract.test.ts)와 함께.
