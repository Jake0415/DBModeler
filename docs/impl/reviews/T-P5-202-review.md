# T-P5-202 리뷰

## 리뷰 1 — 94d40f83 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 4 · 중간 3 · 낮음 0
• [TP5202-01] 높음 · packages/db/migrations/0041_p5_202_dbcat.sql:178 · 앱 역할이 저장된 판에 테이블·컬럼·제약을 추가하
  면 조회 결과가 판의 집계와 달라진다(03-c1 §2). 판을 만드는 트랜잭션에서만 하위 행 삽입을 허용하고, 저장 후 삽입이 거
  부되는지 시험한다.
• [TP5202-02] 높음 · packages/api-client/contract/fragments/dbcat.openapi.json:5169 · DDL 비교 패널에서 원천이나 확정본
  ·작업본을 바꿔도 영역 요약 API에 선택값을 전달할 수 없다(ddl.html:162–182, C2X-12). sourceId와 basis를 받고, 기본 원
  천은 dbcatPickSource로 정한다.
• [TP5202-03] 높음 · packages/api-client/contract/fragments/dbcat.openapi.json:3888 · 비교 결과 재사용 기준에 작업본 변
  경 시퀀스가 없어 같은 버전에서 편집을 계속하면 이전 결과를 돌려줄 수 있다(05-c2 §3). areaView가 결정한 실제 비교본의
  ID와 변경 시퀀스를 재사용 키에 포함한다.
• [TP5202-04] 높음 · packages/domain/src/dbcat.ts:503 · PostgreSQL 추출 SQL이 format_type의 typmod를 NULL로 넘겨
  TIMESTAMP(6)의 정밀도를 잃는다(C2X-04). 타입 인수를 보존하고 추출→파싱→비교에서 일치로 판정되는지 시험한다.
• [TP5202-05] 중간 · packages/api-client/contract/fragments/dbcat.openapi.json:2511 · 미리보기 조회·폐기 설명은 잠금 시
  409를 약속하지만 두 operation의 x-errors에 DBCAT_WRITE_LOCKED가 없고, 폐기에는 권한 회수 시 403 코드도 빠졌다.
  operation별 동작을 확정해 설명·오류 목록·응답을 맞추고 각각 단언한다(D-094 §6).
• [TP5202-06] 중간 · packages/domain/src/dbcat.ts:229 · COLUMN_ID=1.5가 미리보기 검증을 통과해 저장할 때 정수 칼럼에서
  거부될 수 있다. 숫자 필드의 유한성·정수 범위를 미리보기에서 검사하고 행 번호와 함께 표시한다.
• [TP5202-07] 중간 · packages/api-client/contract/fragments/dbcat.openapi.json:1915 · 파일 합계가 정확히 100MB여도 멀티
  파트 헤더 때문에 Content-Length가 100MB를 넘어 413이 된다(03-c1 §3, R-08). 요청 전체 크기 상한과 파일 합계 상한을 구
  분하고 정확히 100MB인 경우를 시험한다.
0041 저널·스냅샷 연결과 테이블 9개, git diff --check를 확인했다. 시험 스위트는 재실행하지 않았으며, 작업자 보고상 전체
통합 시험은 중단됐다.

- 판정: 높음 4 → 수정 1(opus-5-5 medium, t-p3-104). 중간 05 · 06 · 07 → F-1554 · F-1555 · F-1556(203 구현 때).
