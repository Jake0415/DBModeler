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

## 재리뷰 1 — 671065dd (gpt-6.2-sol · medium, 2026-12-15)

- 치명 0 · 높음 3 · 중간 1 · 낮음 0
- [TP5202-01] 일부 · 높음 · packages/db/migrations/0041_p5_202_dbcat.sql:205 · 같은 트랜잭션과 저장점 경로는 허용한다.
  다만 부모 조회에서 행이 안 보이면 삽입을 통과시키므로, 그 직후 다른 세션이 부모를 커밋하면 외래 키 검사가 통과해 판의
  불변성이 깨질 수 있다(03-c1 §2). PostgreSQL 18.7 외래 키 검사
- [TP5202-02] 고침 · 영역 요약에 sourceId·basis 선택과 기본값 규칙을 추가했다.
- [TP5202-03] 고침 · 재사용 키에 실제 비교본·버전·작업본 seq를 포함했다. input_key는 0041에서 새로 만드는 테이블에 적용
  되며 기존 데이터·시드와의 충돌은 확인되지 않았다.
- [TP5202-04] 고침 · format_type에 atttypmod를 전달하고 추출→파싱→비교 통합 시험을 추가했다.
- [TP5202-08] 높음 · packages/domain/src/dbcat-match.ts:130 · 키를 정렬하면 영역 순서가 바뀌어도 이전 실행을 재사용한
  다. 중복 물리 테이블은 앞 영역의 모델로 비교하므로 순서에 따라 결과가 달라진다(05-c2 §3).
- [TP5202-09] 높음 · packages/db/migrations/0041_p5_202_dbcat.sql:167 · 전체 영역의 키를 그대로 B-tree에 넣어, 영역이
  많은 시스템은 비교 실행 저장에 실패한다(05-c2 §3). PostgreSQL 18 B-tree 크기 제한
- [TP5202-10] 중간(후속) · packages/domain/src/dbcat-match.ts:118 · 응답 타입의 name·label이 선택값으로 완화됐지만 계약
  에서는 필수다.
- 검증 · 단위·계약 시험 20건 통과, git diff --check 통과. Docker 접근 제한으로 통합 시험은 재실행하지 못했다. 체크인된
  api-client 생성물에는 dbcat이 아직 없어 추가된 필수 필드는 계약 조각에서 확인했다.

- 판정: 높음 3 → 수정 2(opus-5-5 medium, t-p3-104).
  - TP5202-01은 일부만 고쳐져 남았다.
  - 08 · 09는 이번 수정이 만든 회귀라 막는 실패로 센다.
  - 10(중간) → F-1561.

## 재리뷰 2 — a8d6293c (gpt-6.2-sol · medium, 2026-12-15)

- 치명 0 · 높음 0 · 중간 1 · 낮음 0
- TP5202-01 고침 · 보이지 않는 부모는 dbcat_sealed로 거부하고, 같은 트랜잭션에서 만든 부모는 저장점을 거쳐도 허용한다.
- TP5202-08 고침 · 계약과 dbcatMatchRunKey가 영역 순서를 보존한다. 중복 테이블 시험은 순서를 바꾸면 비교 결과와 키가 모
  두 달라짐을 확인한다.
- TP5202-09 고침 · IMMUTABLE 해시 함수, 저장 생성 열, 유일 색인, 262,144자 한도가 0041·Drizzle 스키마·스냅숏에 일치한
  다. 지시서의 200개 영역 키는 한도 이내다.
- [TP5202-11] 중간(후속) · packages/db/test/integration/p5-202-dbcat.integration.ts:166 · 300ms 대기는 자식 삽입이 부모
  커밋 전에 DB에 도달했음을 보장하지 않는다. 앱 풀 연결 2개 중 하나를 부모가 점유해, 수정 전에는 비교 실행의 자식 삽입
  이 풀에서 대기할 수 있다.
  단위·계약 시험 21건과 git diff --check 통과. 통합 시험은 Docker 접근 권한으로 재실행하지 못했으며, 작업자 보고에서는 13
  건 통과했다.

- 판정: 통과(높음 0). 병합.
  - TP5202-11(중간) → F-1568.
