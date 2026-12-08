# 요구사항 추적 현황 (자동 생성 — node scripts/trace-check.mjs --report)

> 행 원본: requirements.json · 태그: 테스트 이름의 [ID] · 결과: .trace/runs/2026-12-07T03-49-15-057Z (커밋 e8c89e90)

| 종류 | 전체 | 통과 | 실패 | 건너뜀 · fixme | 실행 결과 없음 | 단위 테스트만(E2E 없음) | 역할 일부 미검증 | 테스트 없음 | 미배정 | 작업 ID 문제 | 제외 | 제외(사람 결정 대기) | 제외(근거 없음) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| REQ | 45 | 1 |  |  | 3 | 24 |  | 15 |  |  | 2 |  |  |
| UIR | 9 | 6 |  |  | 2 | 1 |  |  |  |  |  |  |  |
| UI | 46 | 8 |  | 1 | 6 | 13 |  | 18 |  |  |  |  |  |
| META | 49 |  |  |  | 4 | 30 |  | 15 |  |  |  |  |  |
| RBAC | 35 | 3 |  |  | 4 | 5 |  | 23 |  |  |  |  |  |
| ARCH | 9 | 1 |  |  | 6 |  |  | 1 |  |  | 1 |  |  |
| SCN | 25 | 3 |  |  | 14 |  |  | 8 |  |  |  |  |  |
| MS | 79 | 9 |  | 70 |  |  |  |  |  |  |  |  |  |
| BH | 2524 | 75 |  | 1 | 228 | 674 |  | 1508 |  |  | 38 |  |  |

## 단계별

| 단계 | 행 | 통과 · 제외 | 남음 |
|---|---|---|---|
| P1 | 80 | 80 | 0 |
| P2 | 1282 | 18 | 1264 |
| P3 | 863 | 27 | 836 |
| P4 | 388 | 15 | 373 |
| P5 | 160 | 2 | 158 |
| P6 | 45 | 2 | 43 |

## 참고: 'unit'으로 둔 화면 동작 중 화면 표현이 있는 행 (38)

> e2e 로 검증해야 하면 assign.json 행에 verify: e2e 를 적는다.

- BH-approvals-022 — 목록 · 화면 표시 → 정렬은 내 차례 문서 먼저, 그다음 진행 중 문서의 머문 일이 많은 순
- BH-approvals-024 — 목록 행 · 머문 일 · 진행 중 문서가 결재 기한(설정 › 기관 › 운영 목표, 기본 3일) 이상 머물 때 → 머문 일이 빨간 오류 아이콘과 함께 보이고 화면 낭독기에 '기한 넘
- BH-audit-021 — 목록 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 결재 이력의 처리자 · 처리 · 문서 제목 · 사유, 공표 사유, 감사 기록의 종류 · 내용, 영구 삭
- BH-candidates-038 — 목록 · 상세 · 반려 창 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 후보 이름 · 약어 · 발생 위치(영역 · 엔터티 · 속성) · 처리 상태 · 반
- BH-ddl-010 — SQL 미리보기 · 프리셋 ‘신규 생성 (CREATE)’ → 머리 주석 ‘-- NeoDB · <시스템> / <영역> · <버전 배지> · 신규 생성(CREATE)’과 출처 주석 한
- BH-ddl-017 — 출력 전 점검(게이트 B) · 규칙 · 검수 기준의 물리명 규칙 · 시스템 DB 규칙(이름 길이 · 예약어) → 물리명 항목 규칙 위반을 수준대로 차단 또는 경고로 추가(‘<엔터티
- BH-dict-history-022 — 목록 · 영구 삭제 로그 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 항목 이름 · 종류 · 필드별 전후 값 · 처리자 · 삭제 항목 이름 · 삭제 사유
- BH-dictionary-128 — 입력 폼 공통 · 검수 기준(입력 형식 정책)의 칸 규칙에 걸릴 때 [바구니에 담기] → 첫 막는 규칙 문구로 오류 알림 후 그 칸 포커스 — 예: ‘{칸} {n}자 — {min}
- BH-dictionary-138 — 단어 폼 · 영문약어명이 비어 있을 때 [바구니에 담기] → ‘영문약어명이 비어 있음’(입력 중) / ‘영문약어명을 입력하세요’ 오류 알림 후 영문약어명 칸 포커스
- BH-dictionary-213 — 목록 · 빈 결과 · 상세 · 초안/저장 검색 메뉴 · 토스트 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 주소 q(빈 결과 문구 · [등록 신청] 버튼
- BH-domain-groups-061 — 분류 추가 창 · 분류 규칙(사전 화면 · 직접 등록과 같은 항목 검사) → ‘같은 이름의 분류가 있음’, ‘{신청번호}에서 같은 이름을 신청 중’, ‘같이 작성 중인 행과 이름이
- BH-error-012 — 500 · 다른 사이트 주소가 from · referrer로 들어옴 → 이전 화면으로 쓰지 않음(홈으로)
- BH-excel-import-066 — 5단계 · 칸 고치기 검증 · 단어 · 용어 이름이 검수 기준 이름 규칙(차단)에 어긋남 / 도메인 · 코드 이름에 공백 → 저장하지 않고 검수 기준 문구 또는 ‘이름에 공백이 있
- BH-excel-import-071 — 5단계 · 칸 고치기 검증 · 단어 · 영문약어명이 검수 기준(차단)에 어긋남 → 저장하지 않고 검수 기준 문구 표시
- BH-excel-import-075 — 5단계 · 도메인 · 분류 · 타입 · 길이를 고침 → 도메인명과 영문약어명 끝(_{타입}{길이})이 자동으로 다시 계산되어 고친 칸으로 표시
- BH-excel-import-105 — 찾아 바꾸기 창 · 건너뜀 · 바꾼 값이 칸 형식 검사(빈 값 · 이름 규칙 · 타입 · 길이 등)에 실패 → ‘건너뜀 · {검사 문구}’
- BH-home-027 — 업무 영역 · 준수율 · 준수율 계산 → 정수 % + 막대, 목표선(기관 목표, 기본 90%) 표시, 목표 미만이면 막대가 경고 색. 편집 중 영역은 끝난 연결 신청 미반영분도 미
- BH-import-009 — 읽기 규칙 · 컬럼 형식으로 읽을 수 없는 줄 → 오류 행 ‘<테이블>: 읽을 수 없는 줄 — <줄 앞 40자>’를 미리보기 아래에 빨간 행으로 표시(테이블은 읽은 만큼 유지)
- BH-import-021 — 가져오기 · 모델 생성 규칙 · 가져온 구조로 모델을 만들 때 → 테이블 분류는 _M → 기본, _D → 내역, 그 밖 → 코드 계열(K). 3열 격자로 배치. 속성 PK · NO
- BH-import-023 — 읽기 미리보기 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → DDL 주석에서 읽은 테이블 논리명 · 읽을 수 없는 줄의 원문 · 업무 영역 이름이 글자 그
- BH-import-excel-016 — ① 읽기 규칙 · 시트 · ‘인덱스’ 시트가 있을 때 → 경고 ‘인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요’
- BH-import-excel-033 — ③ 검사 규칙 · 컬럼 · 같은 테이블에 컬럼 물리명이 겹칠 때(대소문자 무시) → 오류(막음) ‘컬럼명 <표>.<컬럼> — N행 · M행 중복(물리명 일치)’. 논리명도 같은 같
- BH-import-excel-080 — ③ 검사 규칙 · 엔터티명 중복 · 저장될 엔터티명(테이블 논리명, 비어 있으면 물리명)이 다른 테이블과 같을 때(대소문자 무시) → 오류(막음) ‘엔터티명 <논리명> — N행 ·
- BH-import-excel-088 — ③ 아래 고정 줄 · 저장 직전 모델 규칙 · ‘가져오기’ 클릭 — 결과 모델에 modelInvariants(엔터티 안 컬럼 물리명 중복 · 테이블명/엔터티명 중복, 대소문자 무시
- BH-model-064 — 준수율 막대 · 편집할 때마다(자동 계산) → 준수율 = (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성, 참조 엔터티 제외)을 내림한 %, ‘미준수 · 예외 · 
- BH-model-286 — 속성 편집 표 · 선택 행 상세 · 문자 타입 기본값에 따옴표 없이 입력 → 따옴표를 붙여 저장하고 토스트 ‘문자 타입이라 따옴표를 붙여 '<값>'(으)로 저장했습니다’(NULL 
- BH-model-287 — 속성 편집 표 · 선택 행 상세 · 숫자 타입 기본값에 숫자가 아닌 값 → 저장하지 않고 위험 토스트 ‘숫자 타입(<타입>)에는 숫자만 넣을 수 있습니다 — 예: 0’, 칸을 원래
- BH-model-288 — 속성 편집 표 · 선택 행 상세 · 날짜 타입 기본값에 함수가 아닌 값 → 저장하지 않고 위험 토스트 ‘날짜 타입(<타입>)은 SYSDATE나 TO_DATE('2026-01-01'
- BH-outputs-013 — 오른쪽 패널 · 미리보기 · 표준 준수검사 결과 · 준수검사 선택 → 머리 ‘요약 · 준수율 N% (미준수 a, 예외 b, 신청 중 c, 비대상 d, 미적용 규칙 e개) — 모델 
- BH-outputs-032 — 미리보기 · 최근 만든 산출물 · 토스트 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 모델의 논리명 · 물리명 · 기본값 · 정의, 업무 영역 이름, 파
- BH-standardize-009 — 목록 · 판정(속성) · 표준 · 신청 중 속성이 현재 검수 기준(차단 규칙)에 걸릴 때 → 상태 ‘검수 기준 위반’, 진단 ‘P-RULE <첫 위반 문구>’, 처리 ‘예외로 유지
- BH-standardize-025 — 일괄 처리 줄 · 계산 · 선택 · 처리 방법이 바뀔 때 → 모델 변경 = 용어 적용 + 용어 신청 + 신청 중 용어로 맞춤 + 예외로 유지 + 화면에서 기록한 예외 · 비대상. 
- BH-standardize-059 — 목록 · 판정(공용) · 화면 열기 · 다시 분석 → 각 행의 상태(표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외 · 비대상)는 공용
- BH-standardize-063 — 화면 전체 · 표시 · 업무 영역명 · 엔터티명 · 속성명 · 사유 · 의견에 기호(< > & 따옴표)가 있을 때 → 모두 글자 그대로 보인다(마크업으로 해석하지 않음) — 진입 
- BH-system-009 — 요약 · 주소 열기 → ‘업무 영역’ 수, ‘테이블 · 컬럼’ 수(작업본 기준, 잠긴 영역은 제출 사본, 참조 엔터티 제외), 명명 템플릿 ‘%(EntityStdName)%(Cla
- BH-term-wizard-018 — ① 대상 선택 · 옵션 · 화면 열기 · ‘단어 연결자’ 입력 → 단어 연결자 기본값은 검수 기준의 단어 사이 기호. 최대 2자. 제안 물리명은 약어를 이 기호로 잇는다
- BH-term-wizard-044 — ③ 조각 편집 · 새 단어로 지정 · 검수 기준의 단어 약어 규칙(차단)에 걸리는 약어로 지정 → 토스트(오류)로 첫 위반 문구, 약어 칸으로 초점. 약어는 규칙의 대소문자로 바뀌
- BH-term-wizard-083 — 이어서 하기 · 예전 분석 · 형식 표시가 없는(예전 저장 방식 ‘엔터티.속성’ 키) 분석을 [이어서]로 열 때 — 새로 저장하는 분석에는 keyVer 2가 붙는다 → keyVer

## 태그 없는 시험 중 통과하지 않은 것 (256)

> 추적표 행 ID 태그가 없는 시험의 실패 · 건너뜀 · 예상된 실패 — 끝 관문 실패. vitest 시험은 그 실행의 리포터 기록(vitest-tasks.json — 시험마다 mode · fails · state · 파일:줄), Playwright 는 결과의 예상 상태로 판정한다. 최근 실행에 결과가 없는 시험 파일은 ‘실행 사실 없음’, 그 파일의 정적 선언(static)은 보조로 함께 보인다.

수: 실행 사실 없음 256

| 상태 | 파일 | 제목 | 러너 |
|---|---|---|---|
| 실행 사실 없음 | packages/api-client/test/approvals-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/catalog-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/dict-changes-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/dict-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/model-checkpoints-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/model-imports-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/model-versions-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/outputs-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/api-client/test/std-align-fragment.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/dict-changes.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/dict-seed.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/idempotency.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/intake.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/judge-schema.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/model-store.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/pool-options.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/schema-appr.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/schema-dict.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/schema-user-areas.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/db/test/snapshots.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/approval-model.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/approval.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/catalog.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/checkpoint-restore.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/collab-rpc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/dict.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/idempotency.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/intake.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/model-input.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/model-snapshot.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/model-store.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/outputs.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/domain/test/std-align.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/batch-403b.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/checkpoint-protocol-406kc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/checkpoint-restore-406kc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/collab-403.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/concurrent.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/delete.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/fkplan.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/import-revive-rel-707f.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/invariants.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/review-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/review-fix2.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/review-fix3.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/seq-406s.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/snapshot.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/std-align-503c.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/std-marks-602m.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/model-doc/test/validate.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/appr-hist-acts.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/appr-visibility.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/approval-flow.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/cc-candidates.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/checkpoint-restore.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/compliance.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/ddl-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/ddl-fix2.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/ddl-fix3.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/ddl.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/deny.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/dict-changes.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/dict-check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/dict-reserve.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/dict-search.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/gate-b.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/header-map.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/model-check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/model-def-check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/model-def-plan.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/model-diff.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/model-version.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/naming.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/snapshot-hash.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/std-align.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/std-judge.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | packages/rules/test/type-map.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/approvals/apply-item-check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/approvals/approvals-apply.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/approvals/approvals-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/approvals/approvals-unit.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/audit/model-import-kinds.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/catalog/catalog-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/catalog/catalog-input.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-changes-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-check-change.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-query.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/dict/dict-sql.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/iam/user-areas.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/idempotency-heartbeat.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/idempotency.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/approvals-apply.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/approvals-biz.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/approvals.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/catalog.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/dict.check.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/dict.search.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/idempotency.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/model-checkpoints.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/model-imports.collab.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/model-imports.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/model-versions.collab.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/model-versions.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/outputs.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/integration/std-align.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-checkpoints/checkpoints-core.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-checkpoints/model-checkpoints-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-imports/apply-build.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-imports/collab-apply.client.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-imports/model-imports-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-imports/model-imports-unit.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/check-model.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/collab-rpc.client.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/model-versions-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/snapshot-items.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/submit-flow.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/model-versions/visible-doc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/outputs/export-kinds.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/outputs/outputs-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/outputs/outputs-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/outputs/outputs-unit.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/std-align/std-align-calc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/std-align/std-align-contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/api/test/std-align/std-align-input.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/batch-403b-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/batch-403b-fix2.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/batch-403b-fix3.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/batch-403b.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/bulk-503c-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/bulk-503c.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/checkpoint-406kc.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/freeze-602c.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/hooks.contract.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/batch.bulk.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/batch.import.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/checkpoint.restore.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/collab.durability.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/collab.server.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/doc-ctl.save.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/integration/freeze.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/send-gate-602c.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/send-gate-602m.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/seq-406s.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/smoke.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/collab/test/unit.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/appr-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/approvals-biz.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/approvals-model.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/approvals-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/ddl-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/ddl-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-check-panel.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-check-port.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-grid-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-history-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-history-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-after.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-f382.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-fix1.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-fix2.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-fix3.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-fix4.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-fix5.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-redo.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-request-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/dict-virtual.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/import-excel-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/import-excel-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-collab-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-collab-presence.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-collab-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-confirm-docsource.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-confirm-hidden.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-confirm-panel.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-confirm-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-confirm-wire.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-deps.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-flowband.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-grid-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-grid-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-history-port.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-perf.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-recover-block-tx.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-recover-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-recover-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-rel-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-rel-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/model-units.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/outputs-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/settings-org.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/settings-system-rules.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/settings-system.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/band-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/band.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/dx.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/flow.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/pin.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/pn33.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/port.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/standardize/rules.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/std-common-io.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/system-page.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/system-rules.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/toast-flash-go.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/web/test/user-panel-areas.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/cli.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/config.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/health.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/install.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/intake-read-job.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/intake-xlsx-reader.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/integration/intake-wake.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/integration/judge.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/integration/outbox.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/integration/worker.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/judge/jobs.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/judge/plan.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/judge/rows.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/outbox.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/outputs/table-def.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/registry.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/runtime-stop.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/schedule.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | apps/worker/test/signals.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/dict-history.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/dict-request.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/dictionary.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/import-excel.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/model-history.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/settings-user-areas.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/behaviors/standardize.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/perf/dict-search-perf.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s02-dict-approve.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s03-dict-reject-withdraw.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s04-self-approval.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s05-co-edit.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s06-confirm-lock.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s07-scope-403.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s08-ddl-gate-b.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s14-dict-view.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s15-excel-import.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s16-import-standardize.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s18-first-standardize.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s19-save-recover.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s20-import-revert.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | e2e/scenarios/s25-biz-review.spec.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | scripts/test/collab-e2e-env.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | scripts/test/e2e-seed-user-areas.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |
| 실행 사실 없음 | scripts/test/worktree-env-ports.test.ts | (실행 사실 없음) 최근 실행에 이 시험 파일의 결과가 없다 | static |

## 목업 장치 제외 0행

> 결정 ID 없이 사유('목업')로 제외한 화면 동작 — 계획 §15 · 시험 계획 §0-7. 사람 확인(Q-4)을 받으면 assign.json 에 decision 이 붙고 그 결정 상태로 판정한다.

없음

## 통과하지 않은 행

| ID | 종류 | 단계 | 작업 | 상태 | 내용 |
|---|---|---|---|---|---|
| DG-R01 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 주제영역 = 같은 모델의 여러 뷰, 엔터티는 참조 배치 |
| DG-R02 | REQ | P5 | P5:DDL 가져오기 · 영역 이동 · 통합 보기 고도화 | 테스트 없음 | 자동 배치 + 미리보기·선택 영역 |
| DG-R03 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 관계 2단계 생성·자동 크기·엔터티 회피 라우팅 |
| DG-R04 | REQ | P2 | T-P2-504 | 테스트 없음 | 검토 결과 패널 상시 표시, 권장 프리셋 |
| DG-R05 | REQ | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 입력창 기본값 전체 선택 (W0 공통 컴포넌트 규칙으로 흡수 가능) |
| LG-R01 | REQ | P2 | T-P2-406 | 테스트 없음 | 엔터티·속성 편집은 우측 비모달 패널, 탭 전환 확인창 없음 |
| LG-R02 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 속성 그리드: 내용 기준 열 폭, 표준 상태·용어·도메인 열 |
| LG-R03 | REQ | P2 | T-P2-406, T-P2-504 | 단위 테스트만(E2E 없음) | 속성명 자동완성(용어·도메인·타입 함께) |
| LG-R04 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 관계 생성: 드래그 + 미리보기 선, 재귀 명시, 히트 영역 확대 |
| LG-R05 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 키 표시 통일(PK·AK·FK), 키 이름 명명 템플릿 — 키 표시는 W1로 올림(2026-11-25, 고객 요청 M-9: IE 표기 · # → PK) |
| LG-R06 | REQ | P5 | P5:모델링 완성도(W2) | 테스트 없음 | M:M 해소 미리보기(이름 제안, 식별 관계 기본) |
| LG-R07 | REQ | P2 | T-P2-402, T-P2-406 | 단위 테스트만(E2E 없음) | FK 상속 이름 충돌·역할명 확인 — W1로 올림(2026-11-25, 고객 요청 M-9: 중복 속성 해소 창) |
| LG-R08 | REQ | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 서브타입: 구분 속성 선택, 자동 레이아웃, 물리 변환 전략 |
| LG-R09 | REQ | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 엔터티 분류(K/M/A)·단계·유형 유지, 연동 규칙 안내 |
| LG-R10 | REQ | P3 | P3:개인정보 보호조치(R5) | 테스트 없음 | 표준대상·정보보호: 규칙 상속 + 예외 지정, 범위 명시 |
| OUT-R01 | REQ | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | DDL 범위 명시 + 프리셋 + 결과 요약 + UTF-8 |
| OUT-R02 | REQ | P2 | T-P2-701, T-P2-703 | 실행 결과 없음 | 게이트 B: 타입 누락·예약어·FK 누락·이름 길이·비ASCII 식별자 |
| OUT-R03 | REQ | P5 | P5:비교 · 부록 | 테스트 없음 | 같은 결과 옵션 중복 제거(주석) |
| OUT-R04 | REQ | P2 | T-P2-702 | 단위 테스트만(E2E 없음) | 정의서 산출: 유형 먼저, 범위 별도, docuCBD 생성기 재사용 |
| OUT-R05 | REQ | P5 | P5:비교 · 부록 | 테스트 없음 | 산출물 부록: 준수율·미매핑 목록 |
| PH-R01 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 관계 = FK 제약조건 기본 생성, FK 이름 템플릿(부모·순번) |
| PH-R02 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 논리→물리 변경 로그 + 게이트 A(미매핑·타입 미정) |
| PH-R03 | REQ | P2 | T-P2-401, T-P2-406 | 단위 테스트만(E2E 없음) | 명명 템플릿(분류어·주제영역 약어·표준 물리명) + 전/후 미리보기 |
| PH-R04 | REQ | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 컬럼 그리드: 도메인·표준 상태, 검색형 타입 선택, 숫자 검증 |
| PH-R05 | REQ | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 시스템 컬럼 세트(사전 용어), 테이블 유형별 자동 적용 |
| RP-R01 | REQ | P2 | T-P2-401, T-P2-402, T-P2-601 | 단위 테스트만(E2E 없음) | 서버 저장 기본, 변경 이력·버전 비교·되돌리기 |
| RP-R02 | REQ | P2 | T-P2-402, T-P2-403 | 단위 테스트만(E2E 없음) | 동시 편집 정책 — 확정: 실시간 공동 편집(ux/03 §13). 웹소켓 서버·스냅숏 저장소 추가로 일정 재산정 필요 |
| RP-R03 | REQ | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 공통 엔터티 라이브러리 + 사용처·변경 알림 |
| RV-R01 | REQ | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 리버스(서버 파서, 미리보기, 오류 줄 표시) |
| RV-R02 | REQ | P2 | T-P2-302, T-P2-303 | 실행 결과 없음 | Excel 리버스(헤더 매핑 컴포넌트를 ST-R04와 공유), 새 주제영역 기본 |
| RV-R03 | REQ | P5 | P5:DDL 가져오기 | 테스트 없음 | 리버스 결과 점검(PK 없음·타입 없음·미매핑) → 표준 맞추기 연결 |
| RV-R05 | REQ | P5 | P5:DB 카탈로그 | 테스트 없음 | DB 직접 리버스 |
| ST-R01 | REQ | P2 | T-P2-101 | 단위 테스트만(E2E 없음) | 사전은 서버 측 하나, 사용자 연결 단계 없음 |
| ST-R02 | REQ | P2 | T-P2-401, T-P2-405 | 단위 테스트만(E2E 없음) | 프로젝트당 분류체계 1개, 상단 고정 표시 |
| ST-R03 | REQ | P2 | T-P2-102, T-P2-103 | 실행 결과 없음 | 사전 조회: 빈 검색=전체, 건수, 즉시 필터 |
| ST-R04 | REQ | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 일괄등록: 헤더 매핑 미리보기, 신규/동일/충돌 3분류, 비동기+진행률 |
| ST-R05 | REQ | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 분해기: 미등록 의심 표시, 복합어 중복 경고, 분류어 기준 도메인 추천 |
| ST-R06 | REQ | P2 | T-P2-101, T-P2-204 | 단위 테스트만(E2E 없음) | 용어 유형 분리: 속성 용어(도메인 필수) / 엔터티 용어(도메인 없음) |
| ST-R07 | REQ | P2 | T-P2-503, T-P2-504 | 단위 테스트만(E2E 없음) | "표준 맞추기": 미리보기→확정, 4상태, 적용 후 요약 |
| ST-R08 | REQ | P2 | T-P2-702, T-P2-703 | 단위 테스트만(E2E 없음) | 준수율: 속성+엔터티, 모델 전체 %, 위반 바로가기 |
| ST-R09 | REQ | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 산출 범위 명시 + 결과 개수 (OUT-R01과 같이 구현) |
| ST-R10 | REQ | P2 | T-P2-101 | 단위 테스트만(E2E 없음) | 사전 데이터 모델(단어·용어, 개정 이력, 금칙어, 분류체계=세트, 도메인 보안 속성) |
| UIR-02 | UIR | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 범위(전체/선택/주제영역)는 암묵 결정 금지 |
| UIR-04 | UIR | P2 | T-P2-303 | 실행 결과 없음 | 긴 작업은 비동기 + 진행률, UI 멈춤 금지 |
| UIR-05 | UIR | P2 | T-P2-303, T-P2-504 | 실행 결과 없음 | 다단계 작업은 미리보기 → 확정 한 흐름 (숨은 단계 금지) |
| MO-22 | UI | P2 | T-P2-205 | 테스트 없음 | 자기 승인 사유 입력 |
| MO-23 | UI | P2 | T-P2-205 | 테스트 없음 | 반려 의견 입력 |
| MO-53 | UI | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 센터 · 제품 정보(버전·빌드·릴리스 노트·라이선스) · 단축키 |
| PN-11 | UI | P2 | T-P2-103 | 실행 결과 없음 | 사전 항목 상세 (연관·사용처·이력·진행 중 신청) |
| PN-12 | UI | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 사전 등록 신청 (단어·도메인·용어·엔터티 용어·코드) |
| PN-21 | UI | P2 | T-P2-205 | 테스트 없음 | 결재 문서 상세 (전후 값·검사 결과·결재선·예외 목록) |
| PN-31G | UI | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 표 보기 (속성 그리드 · 일괄편집 · 찾기/바꾸기 · 비대상 지정) |
| PN-32 | UI | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 사전 사이드 패널 (검색·끌어 놓기·후보 등록) |
| PN-33 | UI | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 엔터티 패널 (속성·제약·인덱스·보안·관계 탭, 자동완성, 상태 배지) |
| PN-35 | UI | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 게이트 A 점검 (물리 열기·동기화 시) |
| PN-37 | UI | P5 | P5:비교 · 부록 | 테스트 없음 | DBMS 비교 (모델 ↔ 운영 DB, 후속 차수) |
| PN-38 | UI | P2 | T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 (결재선·참조자·예외 목록 확인) |
| PN-39 | UI | P2 | T-P2-504 | 테스트 없음 | 모델 검토 (명칭 중복·미입력·관계·물리 정보) |
| PN-52 | UI | P3 | P3:알림 | 테스트 없음 | 알림 센터 · 제품 정보(버전·빌드·릴리스 노트·라이선스) · 단축키 |
| PN-54 | UI | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 센터 · 제품 정보(버전·빌드·릴리스 노트·라이선스) · 단축키 |
| SC-10 | UI | P2 | T-P2-103 | 실행 결과 없음 | 사전 — 통합 검색 목록 |
| SC-11 | UI | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 직접 등록 |
| SC-13 | UI | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 엑셀 가져오기 (업로드 → 검증·비교 → 결과 검토·보정 → 신청) — 왕복 편집은 [07](07-dict-excel-roundtrip.md) |
| SC-14 | UI | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 큐 |
| SC-15 | UI | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 업로드 이력 (이어서 작업·보정본·반영본·보류 행·원본) |
| SC-16 | UI | P2 | T-P2-205 | 실행 결과 없음 | 사전 변경 내역 (기간·종류·변경 구분 검색, 필드 비교, 엑셀 보고서 · 시점 비교는 W2) |
| SC-17 | UI | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 도메인 그룹 · 분류 |
| SC-18 | UI | P2 | T-P2-103 | 건너뜀 · fixme | 공통표준 · 행정표준코드 |
| SC-19 | UI | P3 | P3:데이터 타입 화면 | 테스트 없음 | 데이터 타입 · 축약명 |
| SC-20 | UI | P2 | T-P2-205 | 단위 테스트만(E2E 없음) | 결재 — 대기함 / 내 신청 / 참조함 |
| SC-30 | UI | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 시스템 홈 (시스템 개요·업무 영역 목록) |
| SC-31 | UI | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 모델 화면 = ERD 캔버스 + 준수율 바 + 패널 (v2 통합, 03-erd-editor) |
| SC-34 | UI | P2 | T-P2-504 | 실행 결과 없음 | 표준 맞추기 (업무 영역 범위, 4상태, 일괄 처리) |
| SC-35 | UI | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 용어 자동분석(모델 → 용어 → 모델) |
| SC-36 | UI | P5 | P5:DDL 가져오기 | 테스트 없음 | 가져오기 (엑셀·DDL → 모델) |
| SC-36a | UI | P2 | T-P2-303 | 실행 결과 없음 | A-1 · A-5 · A-6 · B-1 · B-2 · B-4 · Q-F4 |
| SC-37 | UI | P2 | T-P2-703 | 실행 결과 없음 | DDL 출력 + 게이트 B |
| SC-38 | UI | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 산출물 (테이블 정의서·준수검사·용어 사용·개인정보·ERD·검토·변경 이력) |
| SC-40 | UI | P2 | T-P2-205 | 단위 테스트만(E2E 없음) | 설정 — 기관 (사전·결재선 템플릿·도메인그룹·메일) |
| SC-41 | UI | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 설정 — 시스템 (DBMS·스키마·명명 템플릿·데이터타입 매핑·시스템 컬럼·최종 승인) |
| SC-43 | UI | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 설정 — 검수 기준 (사전 입력 형식 · 표준 제외 규칙) |
| SC-50 | UI | P5 | P5:DB 카탈로그 | 테스트 없음 | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) |
| SC-OPS | UI | P6 | P6:운영 준비 | 테스트 없음 | 시스템 상태 |
| MD-01 | META | P2 | T-P2-201, T-P2-204 | 단위 테스트만(E2E 없음) | 표준단어 신청 |
| MD-02 | META | P2 | T-P2-201, T-P2-204 | 단위 테스트만(E2E 없음) | 형식단어 최초 등록 |
| MD-03 | META | P2 | T-P2-201, T-P2-204 | 단위 테스트만(E2E 없음) | 표준도메인 신청 |
| MD-04 | META | P2 | T-P2-201, T-P2-204 | 단위 테스트만(E2E 없음) | 표준용어 신청 |
| MD-05 | META | P2 | T-P2-201, T-P2-204 | 단위 테스트만(E2E 없음) | 엔터티 용어 신청 |
| MD-06 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 분해 의심 표시 |
| MD-07 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 복합어 중복 경고 |
| MD-08 | META | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 엑셀 일괄 신청 |
| MD-09 | META | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 엑셀에서 분해 후보 선택 |
| MD-10 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 수정 신청 |
| MD-11 | META | P2 | T-P2-203 | 단위 테스트만(E2E 없음) | 상위 변경 영향 확인 |
| MD-12 | META | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 미사용 전환 |
| MD-13 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 신청 바구니 (DX-02 · 09 · 16 · 17) |
| MD-14 | META | P2 | T-P2-201 | 단위 테스트만(E2E 없음) | 의존 순서 (DX-09) |
| MD-15 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 여러 칸 변경 (DX-01) |
| MD-16 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 다중 선택 일괄 담기 (DX-02 · 04 · 18) |
| MD-17 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 삭제 신청 (DX-04) |
| MD-18 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 초안 (DX-03) |
| MD-19 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 복사해서 신규 · 경고 두 번 확인 · 이탈 방지 (DX-10 · 15) |
| MD-20 | META | P2 | T-P2-202 | 실행 결과 없음 | 결재선 진행 (v1.1) |
| MD-21 | META | P2 | T-P2-202 | 실행 결과 없음 | 회수·재신청 |
| MD-22 | META | P2 | T-P2-205 | 단위 테스트만(E2E 없음) | 신청 현황 |
| MD-23 | META | P2 | T-P2-205 | 단위 테스트만(E2E 없음) | 버전별 이력 |
| MD-24 | META | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 삭제 보관·영구 삭제 |
| MD-25 | META | P2 | T-P2-202 | 실행 결과 없음 | 자기 승인 (v1.1) |
| MD-26 | META | P2 | T-P2-202 | 단위 테스트만(E2E 없음) | 참조자 (v1.1) |
| MD-27 | META | P3 | P3:알림 | 테스트 없음 | 알림 (v1.1) |
| MD-28 | META | P2 | T-P2-202 | 실행 결과 없음 | 항목별 부분 승인 · 반려 (DX-12) |
| MD-29 | META | P2 | T-P2-205 | 단위 테스트만(E2E 없음) | 타인 진행 중 신청 보기 (DX-11) |
| MD-30 | META | P3 | P3:코드 · 코드값 | 테스트 없음 | 표준코드 신청 |
| MD-31 | META | P3 | P3:코드 · 코드값 | 테스트 없음 | 코드값 신청 |
| MD-32 | META | P3 | P3:코드 · 코드값 | 테스트 없음 | 모델 컬럼에 코드 그룹 연결 |
| MD-33 | META | P3 | P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 신청 화면 (DX-05) |
| MD-34 | META | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 엔터티 용어 신청 폼 (DX-06) |
| MD-35 | META | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 연관 항목 재진단 (DX-13) |
| MD-36 | META | P2 | T-P2-103 | 단위 테스트만(E2E 없음) | 검색 조건 보존 · 저장 · 내 신청 (DX-20 · 22) |
| MD-37 | META | P3 | P3:알림 | 테스트 없음 | 신청 · 결재 집계 (DX-21) |
| MD-38 | META | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 엑셀 단어 · 도메인 · 코드값 · 오류 가이드 (DX-07 · 08 · 16) |
| MD-40 | META | P2 | T-P2-401, T-P2-405 | 단위 테스트만(E2E 없음) | 시스템 표준 기준 지정 (v1.1) |
| MD-41 | META | P2 | T-P2-201 | 단위 테스트만(E2E 없음) | 기관 사전 설정 (v1.1) |
| MD-42 | META | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 모델링 중 후보 등록 |
| MD-43 | META | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 승인 |
| MD-50 | META | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 속성에 용어 적용 |
| MD-51 | META | P2 | T-P2-502 | 단위 테스트만(E2E 없음) | 상위 변경 재검토 |
| MD-52 | META | P2 | T-P2-503 | 단위 테스트만(E2E 없음) | 선택한 변경 반영 |
| MD-53 | META | P2 | T-P2-501 | 단위 테스트만(E2E 없음) | 컬럼 판정 사유 |
| MD-54 | META | P2 | T-P2-501 | 단위 테스트만(E2E 없음) | 엔터티 판정 사유 추가 |
| MD-55 | META | P2 | T-P2-702 | 단위 테스트만(E2E 없음) | 준수율 |
| MD-56 | META | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 용어 자동분석 마법사 (모델 → 용어 → 모델, DA# M-D11 계승 · DX-14 · 19) |
| N-01 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | UX |
| N-02 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인한 사람이 바꾼 사람과 같은 사람이 될 수 없게 |
| N-03 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 사업(계약) 목록 |
| N-04 | RBAC | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 홈 카드 ‘내 계정 사용 기한 D-n’과 남은 일(N-04). |
| N-05 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 대기 중인 역할이 결재 판정에 들어가지 않게 |
| N-06 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 내부 직원이 외주 사업에 들어갈 때 |
| N-07 | RBAC | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | UX |
| R-01 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 변경은 두 사람: 최종 승인 사용 여부 · 자기 승인 정책은 Admin이 바꾸면 바로 적용하지 않는다. ‘기관 담당자 확인 대기’로 두고, 기관 담당자 |
| R-02 | RBAC | P2 | T-P2-202 | 실행 결과 없음 | 자기 승인 기본값은 비허용. 허용하더라도 자기 승인한 문서는 최종 승인 단계를 자동으로 붙인다(최종 승인을 끈 결재선이어도). |
| R-03 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 높은 역할 부여는 두 사람: DA · 기관 담당자 · Admin · 감리 역할을 새로 주는 변경은 ‘기관 담당자 확인 대기’로 저장한다(빼는 것 · 모델러 · 조 |
| R-06 | RBAC | P2 | T-P2-202 | 실행 결과 없음 | canUserAct · approversFor · lineGaps · 대기함 · 알림이 자기 승인 정책을 함께 본다. 비허용이면 자기 신청은 대기함 · 알림에 뜨 |
| R-07 | RBAC | P2 | T-P2-202 | 실행 결과 없음 | 결재 중 사전 품의 열람: 목록 · 상세 · 검색에 같은 판정(canUserSeeDoc)을 쓴다. 상세의 ‘사전 조회 권한이면 보기’ 예외를 없앤다. |
| R-08 | RBAC | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임(부재 대리): 마이페이지에서 기간 · 대리인(같은 역할 · 같은 범위)을 정한다. 기간 동안 대리인이 처리하고 이력에 ‘대리(원 담당자)’로 남는다.  |
| R-09 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 계정에 소속 구분(내부 · 외주 · 감리) · 사업명 · 사용 기한을 둔다. 외주 · 감리는 기한 필수. 기한이 지나면 로그인할 수 없다(목업: 상태 ‘기한 만료 |
| R-10 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 단위 회수 + 인계: 사용자 목록에서 사업명으로 묶어 [사업 종료 — 계정 일괄 중지]. 중지 전 인계 단계에서 진행 중 신청(회수 또는 인수자에게 넘김)  |
| R-11 | RBAC | P2 | T-P2-404 | 실행 결과 없음 | 조회 범위: 모델 · DDL · 산출물 · 시스템 전체 ERD 조회를 계정별로 ‘기관 전체’ 또는 ‘담당 시스템만’으로 정한다. 외주 · 감리 기본은 담당 시스템 |
| R-12 | RBAC | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감리 역할(auditor): 읽기 전용 + 끝난 결재 문서 전체 + 감사 로그 + 산출물 내려받기. 진행 중 결재는 못 본다. 기한 필수. |
| R-13 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 외주에게 담당 ‘전체’를 고르면 “앞으로 등록되는 시스템도 포함됩니다” 확인. |
| R-14 | RBAC | P2 | T-P2-702 | 단위 테스트만(E2E 없음) | out.export 권한: DDL · 산출물 · ERD 내려받기는 모델러 · DA · 기관 담당자 · 감리(조회 범위 안). 조회만은 보기만. 내려받을 때마다 감 |
| R-16 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 역할 · 담당 변경 전에 영향 보기: 저장 전에 늘고 주는 권한, 영향을 받는 진행 결재, 비는 결재 단계를 보인다. 감사에는 역할과 담당 시스템(코드)의 전후를 |
| R-17 | RBAC | P2 | T-P2-406 | 단위 테스트만(E2E 없음) | 모델 화면 조회 전용 낭독: 지금처럼 띠 없이 도구를 흐리게 끄되(ERD P2-14), 꺼진 도구에 aria-disabled와 이유 툴팁(‘모델 편집은 모델러 역 |
| R-18 | RBAC | P2 | T-P2-404 | 단위 테스트만(E2E 없음) | 첫 화면은 내 담당 시스템: 표준 맞추기 · DDL 가져오기 · 엑셀로 가져오기의 기본 영역을 담당 시스템의 영역으로 연다. |
| R-19 | RBAC | P2 | T-P2-404 | 단위 테스트만(E2E 없음) | DA도 업무 영역 만들기(area.create, 담당 시스템). DA는 설정 › 검수 기준을 고칠 수 있다(rules.edit 새 권한, DA · Admin).  |
| R-20 | RBAC | P2 | T-P2-404 | 단위 테스트만(E2E 없음) | 업무 영역 관리 권한 명시: area.manage(이름 · 설명 · 담당 · 옮기기 · 복제 · 사용 중지 · 삭제). 이름 · 설명 · 담당은 담당 모델러 ·  |
| R-21 | RBAC | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 권한표는 모두에게 읽기 전용: 마이페이지 › 내 역할 옆 [권한표 보기]. |
| R-22 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 권한표 결재 두 줄은 ‘사전: 전체 · 모델: 담당 시스템’ 배지 두 개. 회수 · 영역 관리 · 내보내기 · 감리를 줄로 더한다. |
| R-23 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 할 일 없는 역할의 홈: 조회만 · 감리 · Admin 홈에 역할에 맞는 안내(Admin: 만료 예정 계정 · 확인 대기 · 결재 공백). |
| R-24 | RBAC | P3 | P3:데이터 타입 화면 | 테스트 없음 | 데이터 타입: 요청 권한이 없으면 ‘타입 추가 요청’ 탭 숨김. |
| R-25 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 하드코딩 검사 → can(). 자기 계정 패널의 담당 시스템 체크 막기. 기관 담당자 수에서 중지 · 만료 계정 빼기. 중지 창의 ‘처리할 결재’는 이 사람이 빠 |
| R-26 | RBAC | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 엑셀 ERD 가져오기 취소: 취소 시점에 권한 · 잠금을 다시 확인한다. |
| R-27 | RBAC | P3 | P3:데이터 타입 화면 | 테스트 없음 | - 시스템 전용 타입 권한을 대상 시스템 코드로 검사(R-27). 참조 영향 미리보기는 열람 가능한 버전만(R-28). |
| R-28 | RBAC | P3 | P3:데이터 타입 화면 | 테스트 없음 | - 시스템 전용 타입 권한을 대상 시스템 코드로 검사(R-27). 참조 영향 미리보기는 열람 가능한 버전만(R-28). |
| ARCH-13.1 | ARCH | P2 | T-P1-14, T-P2-602 | 실행 결과 없음 | 모델 저장 · 확정 신청 (BA-01 · 03) |
| ARCH-13.2 | ARCH | P2 | T-P2-201, T-P2-602 | 실행 결과 없음 | 열람 범위는 쓰기 권한과 따로 (BA-02) |
| ARCH-13.3 | ARCH | P2 | T-P2-501, T-P2-502 | 실행 결과 없음 | 판정 투영의 신선도 (BA-04) |
| ARCH-13.4 | ARCH | P2 | T-P2-201, T-P2-202, T-P2-203 | 실행 결과 없음 | 결재 전이표 · 사전 항목 예약 (BA-05 · 06) |
| ARCH-13.5 | ARCH | P2 | T-P2-201, T-P2-203 | 실행 결과 없음 | 트랜잭션 소유와 outbox (BA-07) |
| ARCH-13.7 | ARCH | P6 | T-P1-15, T-P2-301, P6:운영 준비 | 실행 결과 없음 | 입력 근거 고정 · 복구 · 내부망 (BA-10 · 11 · 12) |
| ARCH-13.8 | ARCH | P6 | T-P1-14, T-P1-15, P6:운영 준비 | 테스트 없음 | 언어 선택 보강 (BA-13) |
| S-02 | SCN | P2 | T-P2-206 | 실행 결과 없음 | 사전 신청 → DA 승인 → 최종 승인 → 반영 → 변경 내역 · 진행 중 문서는 신청자 · 결재선만 보임 |
| S-03 | SCN | P2 | T-P2-206 | 실행 결과 없음 | 사전 신청 반려 · 항목별 반려 · 회수 · 재신청 |
| S-04 | SCN | P2 | T-P2-206 | 실행 결과 없음 | 자기 승인(겸임) → 최종 승인 자동 부착, 비허용 정책이면 대기함에 안 뜸 |
| S-05 | SCN | P2 | T-P2-407 | 실행 결과 없음 | 두 사람 동시 편집 → 저장 ACK · 충돌 없음 |
| S-06 | SCN | P2 | T-P2-604 | 실행 결과 없음 | 확정 신청 → DA → 최종 → 확정본 잠금, 결재 중 비결재선 연결 끊김 · 확정본으로 |
| S-07 | SCN | P2 | T-P2-407, T-P2-604 | 실행 결과 없음 | 담당 밖 시스템 · 영역 접근 → 403(주소 직접 입력 포함) |
| S-08 | SCN | P2 | T-P2-704 | 실행 결과 없음 | 게이트 B 차단(타입 누락 · 예약어 등) → 고친 뒤 DDL 4종, 조회만은 내려받기 불가 |
| S-10 | SCN | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 → 대리 승인 · 이력 ‘대리(원 담당자)’ / 거부: 위임 기간 지남 · 대리인 자격 잃음 · 자기 신청 대리 승인 · 재위임 |
| S-11 | SCN | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 느슨해지는 정책 · 높은 역할 부여 · 높은 역할의 담당 넓히기 → 두 사람 확인 / 거부: 신청자 · 받는 사람 확인 불가 · 확인 직전 값이 바뀌면 적용 안  |
| S-12 | SCN | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 → 인계(신청 · 영역 담당 · 엑셀 묶음) → 일괄 중지 |
| S-14 | SCN | P2 | T-P2-105 | 실행 결과 없음 | 사전 검색 · 상세는 모두 가능, 신청 버튼은 조회만 · Admin에게 숨김 |
| S-15 | SCN | P2 | T-P2-304 | 실행 결과 없음 | 엑셀 정의서 가져오기 → 영역 · 모델 초안 저장, 담당 밖 영역 · 조회만은 불가 |
| S-16 | SCN | P2 | T-P2-505 | 실행 결과 없음 | 엑셀 정의서로 만든 초안에서 표준 맞추기로 이어짐 → 미리보기 → 적용 → 다른 사람 화면에서도 같은 판정, 조회만은 적용 불가 |
| S-17 | SCN | P4 | P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감리: 끝난 문서 · 조회 범위 감사 로그만(진행 중 문서 · 기관 관리 기록 제외), 조회만: 내려받기 · 개인정보 컬럼 목록 거부, 외주 · 감리 기한 지나면 |
| S-18 | SCN | P2 | T-P2-705 | 실행 결과 없음 | 처음 표준화 완주(02-flow-plan): 사전 엑셀 일괄 → 결재 → 모델 엑셀 가져오기 → 진행 띠 → 표준 맞추기 적용 → 용어 자동분석 신청 → 승인 → |
| S-19 | SCN | P2 | T-P2-706 | 실행 결과 없음 | 저장 실패 → 이동 → 복귀 → 복구(ERD 저장 규칙 3): 편집 중 저장 실패 · 연결 끊김 → 저장 표시 ‘브라우저에 보관됨’ → 다른 모델로 이동(보관 위 |
| S-20 | SCN | P2 | T-P2-707 | 실행 결과 없음 | 가져오기 → 지우기 → 다시 가져오기 → 원복(반복 작업 흐름 W-1 ~ W-5): 엑셀 가져오기(자동 시점) → 일부 엔터티 지움(지운 항목 n) → 저장 ·  |
| S-21 | SCN | P5 | P5:DB 카탈로그 | 테스트 없음 | DB 카탈로그 수집 → 비교 → 진단: Admin이 원천(환경 · 스키마 · 비교 제외 규칙) 등록 → 담당 모델러가 추출 SQL 내려받기 → CSV 3개 올리기 |
| S-22 | SCN | P5 | P5:DB 카탈로그 | 테스트 없음 | DB 카탈로그 권한 · 상태: 볼 권한 없음(tview)은 화면 대신 ‘볼 권한 없음’ · API 403, 보기만(taud — 담당 범위 안)은 수집 버튼 흐리게 |
| S-23 | SCN | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 사전 엑셀 일괄 왕복(10만 행): 헤더 매핑 미리보기 → 신규/동일/충돌 분류 → 비동기 진행률 → 보정 → 이어서 작업(업로드 이력) → 신청 → 결재 → 반 |
| S-24 | SCN | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 큐 → 공표(제정차수): 후보 등록 → DA 결정(채택 · 보류 · 기각) → 공표 차수 만들기 → 변경 내역에 차수 / 거부: 결정 권한 없는 계정, 공표 |
| S-25 | SCN | P2 | T-P2-606 | 실행 결과 없음 | 업무 검토 결재(FB-7): 모델러가 인사관리(e_hr) 확정 신청 → DA 승인 → 업무 담당자 업무 검토 → 기관 담당자 최종 승인 → 확정본 / 거부: 할당 |
| MS-approvals-1 | MS | P2 | T-P2-205, T-P2-603, T-P1-16 | 건너뜀 · fixme | 결재함 · 문서 상세 · 자기 승인 · 반려 — 대기함(김모델) |
| MS-approvals-2 | MS | P2 | T-P2-205, T-P2-603, T-P1-16 | 건너뜀 · fixme | 결재함 · 문서 상세 · 자기 승인 · 반려 — 엑셀 문서 |
| MS-approvals-3 | MS | P2 | T-P2-205, T-P2-603, T-P1-16 | 건너뜀 · fixme | 결재함 · 문서 상세 · 자기 승인 · 반려 — 모델 확정(리스크 v2) |
| MS-approvals-4 | MS | P2 | T-P2-205, T-P2-603, T-P1-16 | 건너뜀 · fixme | 결재함 · 문서 상세 · 자기 승인 · 반려 — 최종 승인 차례(이현업) |
| MS-approvals-5 | MS | P2 | T-P2-205, T-P2-603, T-P1-16 | 건너뜀 · fixme | 결재함 · 문서 상세 · 자기 승인 · 반려 — 완료 문서 |
| MS-audit-1 | MS | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리, T-P1-16 | 건너뜀 · fixme | 감사 로그 — DA로 보기 |
| MS-candidates-1 | MS | P3 | P3:후보 큐 · 공표, T-P1-16 | 건너뜀 · fixme | 후보 큐 — DA로 보기 |
| MS-candidates-2 | MS | P3 | P3:후보 큐 · 공표, T-P1-16 | 건너뜀 · fixme | 후보 큐 — 모델러로 보기 |
| MS-datatypes-1 | MS | P3 | T-P2-401, P3:데이터 타입 화면, T-P1-16 | 건너뜀 · fixme | 데이터 타입 · 축약명 — DA(이데이터) |
| MS-datatypes-2 | MS | P3 | T-P2-401, P3:데이터 타입 화면, T-P1-16 | 건너뜀 · fixme | 데이터 타입 · 축약명 — 모델러(요청) |
| MS-datatypes-3 | MS | P3 | T-P2-401, P3:데이터 타입 화면, T-P1-16 | 건너뜀 · fixme | 데이터 타입 · 축약명 — 요청 처리 |
| MS-db-catalog-1 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 수집(모델러 김모델) |
| MS-db-catalog-2 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 수집 이력 |
| MS-db-catalog-3 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 테이블 · 컬럼 |
| MS-db-catalog-4 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — Admin(이데이터) — 원천 관리 |
| MS-db-catalog-5 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 기관 담당자(이현업) — 보기만 |
| MS-db-catalog-6 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 판 없음(통합ERP) |
| MS-db-catalog-7 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 모델 비교(확정본) |
| MS-db-catalog-8 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 모델 비교(작업본 · 다름만) |
| MS-db-catalog-9 | MS | P5 | P5:DB 카탈로그, T-P1-16 | 건너뜀 · fixme | DB 카탈로그(파일 수집 · 수집 이력 · 테이블/컬럼 · 모델 비교 · 표준 준수) — 표준 준수 |
| MS-ddl-1 | MS | P2 | T-P2-703, T-P1-16 | 건너뜀 · fixme | DDL 출력 · 게이트 B · DBMS 비교 — 기본 |
| MS-dict-grid-1 | MS | P2 | T-P2-204, T-P1-16 | 건너뜀 · fixme | 직접 등록 — 단어 탭 |
| MS-dict-grid-2 | MS | P2 | T-P2-204, T-P1-16 | 건너뜀 · fixme | 직접 등록 — 바구니 고치기 |
| MS-dict-history-1 | MS | P3 | T-P2-205, P3:후보 큐 · 공표, T-P1-16 | 건너뜀 · fixme | 표준 사전 변경 내역 · 공표 — 전체 |
| MS-dict-history-2 | MS | P3 | T-P2-205, P3:후보 큐 · 공표, T-P1-16 | 건너뜀 · fixme | 표준 사전 변경 내역 · 공표 — 미공표만 |
| MS-dictionary-1 | MS | P2 | T-P2-103, T-P2-204, T-P1-16 | 건너뜀 · fixme | 표준 사전 통합 검색 · 상세 · 등록 신청 — 기본(최근 변경) |
| MS-dictionary-2 | MS | P2 | T-P2-103, T-P2-204, T-P1-16 | 건너뜀 · fixme | 표준 사전 통합 검색 · 상세 · 등록 신청 — 도메인 신청 |
| MS-dictionary-3 | MS | P2 | T-P2-103, T-P2-204, T-P1-16 | 건너뜀 · fixme | 표준 사전 통합 검색 · 상세 · 등록 신청 — 편집용 내려받기 |
| MS-dictionary-4 | MS | P2 | T-P2-103, T-P2-204, T-P1-16 | 건너뜀 · fixme | 표준 사전 통합 검색 · 상세 · 등록 신청 — 검색: 산출 |
| MS-domain-groups-1 | MS | P3 | P3:도메인 그룹 · 검수 기준, T-P1-16 | 건너뜀 · fixme | 도메인 그룹 · 분류 — DA(이데이터) |
| MS-domain-groups-2 | MS | P3 | P3:도메인 그룹 · 검수 기준, T-P1-16 | 건너뜀 · fixme | 도메인 그룹 · 분류 — 모델러(조회) |
| MS-excel-import-1 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 사전 엑셀 일괄(왕복 편집) — 1단계부터(실제 작업) |
| MS-excel-import-2 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 사전 엑셀 일괄(왕복 편집) — 5단계 예시(저장 안 함) |
| MS-excel-import-3 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 사전 엑셀 일괄(왕복 편집) — 신청된 묶음 열람 |
| MS-excel-import-4 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 사전 엑셀 일괄(왕복 편집) — 반영본 확인 |
| MS-home-1 | MS | P4 | T-P1-09, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 홈 — 김모델(모델러 · DA) |
| MS-home-2 | MS | P4 | T-P1-09, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 홈 — 박설계(모델러) |
| MS-home-3 | MS | P4 | T-P1-09, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 홈 — 이현업(기관 담당자) |
| MS-import-1 | MS | P5 | P5:DDL 가져오기, T-P1-16 | 건너뜀 · fixme | 가져오기(DDL → 모델) — 기본 |
| MS-import-excel-1 | MS | P2 | T-P2-303, T-P1-16 | 건너뜀 · fixme | 모델 엑셀 가져오기(정의서 · 테이블 설계 → 모델) — 기본 |
| MS-import-excel-2 | MS | P2 | T-P2-303, T-P1-16 | 건너뜀 · fixme | 모델 엑셀 가져오기(정의서 · 테이블 설계 → 모델) — 오류 예시 |
| MS-login-3 | MS | P4 | P4:SSO · 메일 · 기한 만료, T-P1-16 | 건너뜀 · fixme | 로그인 — SSO 실패 |
| MS-model-1 | MS | P2 | T-P2-406, T-P2-504, T-P2-603, T-P1-16 | 건너뜀 · fixme | 모델(ERD 캔버스 · 사전 패널 · 엔터티 패널 · 표 보기 · 모델 검토 · 게이트 A · 확정 신청) — 요구사항·프로젝트(편집) |
| MS-model-2 | MS | P2 | T-P2-406, T-P2-504, T-P2-603, T-P1-16 | 건너뜀 · fixme | 모델(ERD 캔버스 · 사전 패널 · 엔터티 패널 · 표 보기 · 모델 검토 · 게이트 A · 확정 신청) — 리스크(검토 중) |
| MS-model-3 | MS | P2 | T-P2-406, T-P2-504, T-P2-603, T-P1-16 | 건너뜀 · fixme | 모델(ERD 캔버스 · 사전 패널 · 엔터티 패널 · 표 보기 · 모델 검토 · 게이트 A · 확정 신청) — v4 확정본 사본 |
| MS-model-4 | MS | P2 | T-P2-406, T-P2-504, T-P2-603, T-P1-16 | 건너뜀 · fixme | 모델(ERD 캔버스 · 사전 패널 · 엔터티 패널 · 표 보기 · 모델 검토 · 게이트 A · 확정 신청) — 예시: 미준수 해결 후(조회 전용) |
| MS-mypage-1 | MS | P4 | P4:위임 · 조회 범위 · 감리, T-P1-16 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 프로필 |
| MS-mypage-2 | MS | P4 | P4:위임 · 조회 범위 · 감리, T-P1-16 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 내 신청 |
| MS-mypage-3 | MS | P4 | P4:위임 · 조회 범위 · 감리, T-P1-16 | 건너뜀 · fixme | 마이페이지 · 사용자 메뉴 — 알림 설정 |
| MS-ops-status-1 | MS | P6 | P6:운영 준비, T-P1-16 | 건너뜀 · fixme | 시스템 상태 — 정상 |
| MS-ops-status-2 | MS | P6 | P6:운영 준비, T-P1-16 | 건너뜀 · fixme | 시스템 상태 — 주의 |
| MS-ops-status-3 | MS | P6 | P6:운영 준비, T-P1-16 | 건너뜀 · fixme | 시스템 상태 — 장애 |
| MS-ops-status-4 | MS | P6 | P6:운영 준비, T-P1-16 | 건너뜀 · fixme | 시스템 상태 — 확인 안 됨 |
| MS-ops-status-5 | MS | P6 | P6:운영 준비, T-P1-16 | 건너뜀 · fixme | 시스템 상태 — 점검 중(정적 페이지) |
| MS-outputs-1 | MS | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물, T-P1-16 | 건너뜀 · fixme | 산출물 — 테이블 정의서 |
| MS-rules-1 | MS | P3 | P3:도메인 그룹 · 검수 기준, T-P1-16 | 건너뜀 · fixme | 검수 기준 — DA(이데이터) — 고침 |
| MS-rules-2 | MS | P3 | P3:도메인 그룹 · 검수 기준, T-P1-16 | 건너뜀 · fixme | 검수 기준 — 모델러(박설계) — 읽기 |
| MS-settings-1 | MS | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — 기관(이데이터 Admin) |
| MS-settings-2 | MS | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — 시스템 |
| MS-settings-3 | MS | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인, T-P1-16 | 건너뜀 · fixme | 설정(기관 · 사업 · 시스템 · 사용자 · 역할) — Admin 아님 → 403 |
| MS-standardize-1 | MS | P2 | T-P2-504, T-P1-16 | 건너뜀 · fixme | 표준 맞추기 — 요구사항·프로젝트 |
| MS-standardize-2 | MS | P2 | T-P2-504, T-P1-16 | 건너뜀 · fixme | 표준 맞추기 — 예외만 |
| MS-standardize-3 | MS | P2 | T-P2-504, T-P1-16 | 건너뜀 · fixme | 표준 맞추기 — DDL 가져오기 직후 |
| MS-standardize-4 | MS | P2 | T-P2-504, T-P1-16 | 건너뜀 · fixme | 표준 맞추기 — 리스크(대상 없음) |
| MS-std-common-1 | MS | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판, T-P1-16 | 건너뜀 · fixme | 공통표준 · 행정표준코드 — DA(이데이터) |
| MS-system-1 | MS | P2 | T-P2-405, T-P1-16 | 건너뜀 · fixme | 시스템 홈 — 요구사항관리 |
| MS-term-wizard-1 | MS | P3 | P3:용어 자동분석 · 공통표준 새 판, T-P1-16 | 건너뜀 · fixme | 용어 자동분석(모델 → 용어 → 모델) — 요구사항·프로젝트 |
| MS-term-wizard-2 | MS | P3 | P3:용어 자동분석 · 공통표준 새 판, T-P1-16 | 건너뜀 · fixme | 용어 자동분석(모델 → 용어 → 모델) — 인사관리 |
| MS-uploads-1 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 업로드 이력 — 전체 |
| MS-uploads-2 | MS | P3 | P3:사전 엑셀 일괄, T-P1-16 | 건너뜀 · fixme | 업로드 이력 — UP-2026-0007 |
| BH-_shell-002 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 로그인 상태의 모든 일반 화면 열기 → 로고 · 기관명 ‘한국데이터진흥원’ · 주 메뉴(표준 사전 · 모델 · 결재함 · 관리) · 검색 · 바구니  |
| BH-_shell-003 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 주 메뉴 · 현재 화면이 속한 메뉴 계열 → 사전 계열(사전 · 엑셀 · 후보 · 직접 등록 · 도메인 그룹 · 데이터 타입 · 검수 기준 · 공통표 |
| BH-_shell-005 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 표준 사전 메뉴 · 판단 대기 후보가 있을 때 → ‘후보 큐’ 항목 옆에 대기 건수 숫자 표시 |
| BH-_shell-008 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 결재함 · 내 차례 결재가 있을 때 → ‘결재함’ 옆에 내 차례 건수 숫자, 읽기 이름 ‘결재함 내 차례 N건’ |
| BH-_shell-009 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 결재함 · 내 차례 결재 중 기한을 넘긴 것이 있을 때 → 빨간 점 표시(툴팁 ‘기한을 넘긴 결재가 있습니다’), 읽기 이름에 ‘, 기한 넘김 있음’ |
| BH-_shell-010 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 결재함 · 화면 안에서 결재 처리 후 → 결재함 숫자 · 기한 넘김 점이 새로고침 없이 다시 계산됨(refreshTop) |
| BH-_shell-015 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 드롭다운 메뉴 · 메뉴 버튼에서 ↓ 키 → 닫힌 메뉴가 열리고 첫 항목에 포커스 |
| BH-_shell-016 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 드롭다운 메뉴 · 열린 메뉴에서 ↑ ↓ Home End → 메뉴 항목 사이를 순환 이동 |
| BH-_shell-017 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 드롭다운 메뉴 · Esc 키 → 열린 메뉴가 닫히고 메뉴 버튼으로 포커스 복귀 |
| BH-_shell-018 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 드롭다운 메뉴 · 메뉴 바깥 클릭 또는 포커스가 메뉴 밖으로 나감 → 열린 메뉴가 닫힘(aria-expanded=false) |
| BH-_shell-019 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 검색 · 버튼 ‘검색 (Ctrl K)’ 클릭 → 전체 검색 창이 열리고 검색어 입력에 포커스, 입력은 비워짐 |
| BH-_shell-020 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전역 단축키 · Ctrl+K(Mac은 Cmd+K) → 상단 바가 있는 화면에서 전체 검색 창 열림 |
| BH-_shell-021 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · 검색어가 비어 있을 때 → ‘검색어를 입력하세요. 최근 연 화면·문서는 여기에 보입니다(실제 제품).’ 표시 |
| BH-_shell-022 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · 검색어 입력 → 결과가 ‘표준 사전’(최대 6, 정확 일치 → 앞부분 일치 → 나머지 순, 삭제 보관 제외) · ‘결재 문서’(볼 수 있는 문서 |
| BH-_shell-023 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · 2글자 이하 검색어 → 앞부분 일치로만 찾음(대소문자 무시) — 3글자 이상은 포함 검색 |
| BH-_shell-024 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · 결과가 없을 때 → ‘‘{검색어}’ 결과가 없습니다. 사전에 없는 단어면 모델에서 후보 등록을 하세요.’ 표시 |
| BH-_shell-025 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · ↑ ↓ 키 / Enter → 선택 결과 이동 / 선택한 결과 주소로 이동(사전 → dictionary.html?q=…&sel=…, 문서 → ap |
| BH-_shell-026 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전체 검색 창 · Esc 키 또는 창 바깥 클릭 → 검색 창 닫히고 검색 버튼으로 포커스 복귀 |
| BH-_shell-028 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 바구니 · 바구니 아이콘 클릭 → dictionary.html?basket=1(바구니 열어서 신청)로 이동 |
| BH-_shell-030 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 알림 · 안 읽은 알림이 있을 때 → 종 아이콘에 안 읽은 건수 점 표시, 읽기 이름 ‘알림 N건’ |
| BH-_shell-031 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 알림 · 종 아이콘 클릭 → 알림 패널 열림 — ‘알림’ · ‘N 안 읽음’ 배지 · [모두 읽음] · 종류 칩 · 목록(안 읽은 항목 강조, 제목  |
| BH-_shell-032 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 칩 ‘전체 · 결재 · 후보 · 작업 · 참조 · 공지’ 클릭 → 그 종류만 표시(‘결재’는 결재 결과 알림 포함) |
| BH-_shell-033 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 고른 종류의 알림이 없을 때 → ‘이 종류의 알림이 없습니다’ 표시 |
| BH-_shell-034 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 알림 항목 클릭 → 그 알림이 읽음 처리되고 알림의 주소로 이동(제품 정보 알림은 제품 정보 창 열림) |
| BH-_shell-035 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 버튼 ‘모두 읽음’ 클릭 → 내 알림 전부 읽음 처리, 목록 강조 해제, 종 아이콘 건수 점 사라짐 |
| BH-_shell-036 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 링크 ‘알림 설정’ 클릭 → mypage.html#notify로 이동 |
| BH-_shell-037 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 사용자 메뉴 · 패널 바깥 클릭 또는 Esc → 열린 알림 패널 · 사용자 메뉴가 닫힘 |
| BH-_shell-038 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 알림 패널 · 마이페이지에서 앱 알림을 끈 종류 → 그 종류의 알림은 알림 목록에 오지 않음 (목업에서 확인 필요) |
| BH-_shell-039 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 사용자 메뉴 · 아바타(이름 첫 글자) 클릭 → 사용자 메뉴 열림 — 이름 · 소속 · 메일 · 역할 배지, 첫 항목에 포커스 |
| BH-_shell-040 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 상단 바 · 사용자 메뉴 · 이번 버전의 제품 정보를 아직 보지 않았을 때 → 아바타에 새 기능 점, 메뉴 ‘제품 정보’ 옆에 ‘새 기능’ 배지 |
| BH-_shell-041 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 항목 ‘마이페이지’ · ‘내 신청’ · ‘알림 설정’ 클릭 → 각각 mypage.html · mypage.html#mine · mypage.htm |
| BH-_shell-042 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 테마 ‘라이트 · 다크 · 시스템’ 클릭 → 테마가 바로 바뀌고 저장(모든 화면 · 다음 방문에 유지), 고른 값 강조 |
| BH-_shell-043 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 항목 ‘단축키 ?’ 클릭 → 메뉴 닫히고 단축키 창 열림 |
| BH-_shell-044 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 항목 ‘도움말’ 클릭 → 도움말 문서를 새 탭으로 엶 — 목업은 토스트 ‘도움말 문서를 새 탭으로 엽니다(목업)’만 (목업에서 확인 필요) |
| BH-_shell-045 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 항목 ‘제품 정보’ 클릭 → 제품 정보 창 열림(제품 · 버전 · 빌드 · 배포 환경 · 사전 기준 ‘공통표준 {n}차({판}) · 기관 사전 제 |
| BH-_shell-046 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 제품 정보 창 · 링크 ‘전문 보기’ 클릭 → 라이선스 전문을 엶 — 목업은 토스트 ‘라이선스 전문을 엽니다(목업)’ (목업에서 확인 필요) |
| BH-_shell-047 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 제품 정보 창 · 버튼 ‘버전 정보 복사’ 클릭 → 토스트 ‘버전 정보를 복사했습니다’ — 목업은 실제 복사를 하지 않음 (목업에서 확인 필요) |
| BH-_shell-048 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 제품 정보 창 · 단축키 창 · 버튼 ‘닫기’ · X · Esc → 창 닫힘 |
| BH-_shell-050 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사용자 메뉴 · 메뉴 하단 → ‘NeoDB {버전} · build {빌드}’ 표시 |
| BH-_shell-051 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 전역 단축키 · ? 키(입력 칸 밖, 화면 안내가 없는 화면) → 단축키 창 열림 — 공통 · 모델 캔버스 단축키 표 |
| BH-_shell-052 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 단축키 창 · 체크 ‘한 글자 단축키(V·E·R·M) 사용’ 바꾸기 → 설정이 저장되어 모델 캔버스 한 글자 단축키가 켜짐/꺼짐(마이페이지 › 환경과 같은 값) |
| BH-_shell-053 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 화면 안내 · 사전 계열 · 결재함 · 감사 로그 · 설정 · 마이페이지 화면 열기 → 탭 줄(또는 머리) 오른쪽 끝에 ‘화면 안내’ 버튼, 패널은 기본 접힘(사 |
| BH-_shell-054 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 화면 안내 · 버튼 ‘화면 안내’ 클릭 또는 ? 키(입력 칸 밖) → 패널 펼침/접힘 — 설명 · 사용 순서 · 표시 설명 · 언제 · 누가 · 참고 링크. 사용 |
| BH-_shell-055 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 화면 안내 · 패널 안에서 Esc 또는 접기 버튼 → 패널 접히고 ‘화면 안내’ 버튼으로 포커스 |
| BH-_shell-056 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 사전 화면 탭 줄 · 사전 계열 화면 열기 → 머리 아래에 사전 화면 탭 줄(통합 검색 · 엑셀 가져오기 · 직접 등록 · 후보 큐 · 변경 내역 · 도메인 그룹 |
| BH-_shell-057 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 셸 표시 · login.html · error.html?code=logout · error.html?code=expired 열기 → 상단 바 · 모델 트리 없이  |
| BH-_shell-058 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 셸 표시 · 그 밖의 error.html(403 · 404 · 500 · 점검) → 로그인 상태 상단 바가 함께 보임 |
| BH-_shell-060 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 세션 · 계정 사용 기한이 지났을 때 → 로그인 · 오류 화면이 아닌 화면을 열면 login.html?expired=1로 이동, 모든 권한 판정이 거부됨 |
| BH-_shell-061 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 세션 · 30분 동안 입력 없음 → 세션 만료 후 error.html?code=expired로 이동, 5분 전에 알림 — 목업에는 시간 측정이 없음 (목업에서 확 |
| BH-_shell-062 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 다른 탭 변경 · 다른 탭에서 사용자(역할)가 바뀜 → 오류 토스트 ‘다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다’ + |
| BH-_shell-063 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 다른 탭 변경 · 다른 탭에서 결재 · 모델 · 사전 · 업로드 · 공표 · 후보 데이터가 바뀜 → 토스트 ‘다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 |
| BH-_shell-064 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 토스트 · 알림 토스트 표시 → 일반은 4초, 동작 버튼이 있으면 12초 뒤 사라짐. 마우스 · 포커스가 올라가 있으면 멈춤. 오류(danger)는 닫기 전까지  |
| BH-_shell-065 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 토스트 · 화면 이동 직전에 남긴 메시지(flash) → 다음 화면이 열린 직후 토스트로 한 번 표시 |
| BH-_shell-066 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 돌아가기 배너 · &ret=<화면>으로 연 화면 → 본문 위 배너 ‘하던 작업이 있습니다.’ + ‘이전 작업으로 돌아가기’(용어 자동분석이면 ‘용어 자동분석으로  |
| BH-_shell-067 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 대화 상자(모달) · Esc 키 → 열린 창이 닫히고 창을 연 버튼으로 포커스 복귀 |
| BH-_shell-068 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 대화 상자(모달) · Tab · Shift+Tab → 포커스가 열린 창 안에서만 순환 |
| BH-_shell-069 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 대화 상자(모달) · 창 열기 → 창 안 첫 입력(없으면 첫 버튼)에 포커스 |
| BH-_shell-070 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 필수 입력 버튼 · data-needs 필드가 비어 있음(공백만도 빈 값) → 버튼 비활성 + 버튼 옆 안내(기본 ‘사유를 입력해야 합니다’), 필드 aria-i |
| BH-_shell-071 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 밑줄 탭 · 탭 버튼에서 ← → Home End → 이웃 탭으로 포커스 이동하며 바로 열림(숨긴 탭 건너뜀) |
| BH-_shell-072 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 밑줄 탭 · 주소에 #탭이름 → 그 탭이 열린 채 화면 시작 |
| BH-_shell-073 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 목록 필터 칩 · 칩으로 거른 결과가 0건일 때 → 표에 ‘필터에 맞는 항목이 없습니다’ + [모두 지우기] 행, [모두 지우기]는 그 그룹 첫 칩(전체)으로 되 |
| BH-_shell-074 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 클릭 가능한 표 행 · 행 클릭 / ↑ ↓ / Enter · Space → 행 선택 강조 + 연결된 오른쪽 패널 열림 / 보이는 이웃 행으로 포커스 / 클릭과 같 |
| BH-_shell-075 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 작업 버튼 · data-busy 버튼 클릭 → 잠깐(기본 0.6초) 진행 중 표시 · 비활성 후 원래대로 |
| BH-_shell-076 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 목록 표 · 주소에 ?skel=1 → 목록 표 위에 짧은 로딩 골격이 보였다 사라짐 |
| BH-_shell-077 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 표시 설정 · 마이페이지에서 고른 표 밀도 · 테마 → 모든 화면에서 저장된 표 밀도(촘촘 32 · 기본 36 · 넓게 44) · 테마로 그려짐 |
| BH-_shell-078 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · home · system · model 계열 화면 열기 → 왼쪽에 모델 트리 표시. 사전 · 결재함 · 관리 · 마이페이지 화면은 트리 없이 전체  |
| BH-_shell-079 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 머리 · 시스템 이름 클릭 → system.html(시스템 홈)로 이동, 툴팁에 시스템 이름 · DB · 코드 |
| BH-_shell-080 | BH | P3 | T-P1-07, P3:알림 | 실행 결과 없음 | 모델 트리 · 머리 · 버튼 ‘시스템 바꾸기’ 클릭 → 볼 수 있는 시스템만(model.view) 목록으로 열리고, 고르면 system.html?system=<코 |
| BH-_shell-081 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 찾기 · ‘엔터티·속성·테이블·용어 찾기’에 입력 → 맞는 영역 · 엔터티 · 속성 · 관계 · 용어만 남고 일치 부분 강조, 2글자 이하는 앞부분 |
| BH-_shell-082 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 찾기 · 맞는 객체가 없을 때 → 트리 자리에 ‘맞는 객체가 없습니다’ |
| BH-_shell-083 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 찾기 · 찾기 칸에서 Esc / ↓ → 검색어 지우고 트리 원래대로 / 첫 트리 행으로 포커스 |
| BH-_shell-084 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 거르기 · 메뉴 ‘거르기’에서 미준수만 · 예외 있는 것만 · 참조 숨기기 · 분류(전체 · 기준 · 거래 · 이력 · 코드) → 조건에 맞는 엔터 |
| BH-_shell-085 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 거르기 · 버튼 ‘지우기’ 클릭 → 모든 거르기 해제, 찾기 칸으로 포커스 |
| BH-_shell-086 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 거르기 · 행 간격 ‘촘촘 · 기본 · 넓게’ → 트리 행 높이 바뀜, 사용자별 저장(고르지 않으면 표 밀도 설정을 따름) |
| BH-_shell-087 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 업무 영역 머리 · area.create 권한이 있을 때 → ‘+ 새 업무 영역’ 버튼 보이고 누르면 system.html#new로 이동. 권한 없 |
| BH-_shell-088 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 업무 영역 머리 · 버튼 ‘트리 보는 법’ 클릭 → 아이콘별 뜻(업무 영역 · 다이어그램 · 테이블 · 컬럼 · PK · FK · 서브타입 · 용어 |
| BH-_shell-089 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 트리 그려짐 → 업무 영역 › 다이어그램 · 엔터티(6개 넘고 종류가 둘 이상이면 기준 정보 · 거래 · 이력 · 코드 묶음) · 다른 영역에서 참 |
| BH-_shell-090 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 영역 · 폴더 행 클릭(또는 펼침 화살표) → 펼침/접힘, 사용자별 · 영역 버전별로 기억 |
| BH-_shell-091 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 홈 · 시스템 홈에서 객체 행 한 번 클릭 → 행만 선택. 이 탭에서 처음이면 토스트 ‘두 번 누르거나 Enter를 누르면 모델 화면에서 엽니다’( |
| BH-_shell-092 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 객체 행 두 번 클릭 또는 Enter · Space → 엔터티 · 속성 → model.html?area=…&focus=…(&attr=…)&tree= |
| BH-_shell-093 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 키보드 · ↑ ↓ Home End ← → * 글자 키 → 행 이동 / 처음 · 끝 / 접기 · 부모로 / 펼치기 · 첫 자식으로 / 같은 단계 모두 |
| BH-_shell-094 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 행 오른쪽 클릭 · ⋯ 버튼 · Shift+F10 · 메뉴 키 → 행 종류별 메뉴 열림(첫 사용 가능 항목에 포커스, ↑ ↓ Home |
| BH-_shell-095 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 메뉴 항목 구성 → 영역: 모델 열기 · 표준 맞추기 · DDL 만들기 · 산출물 · 결재함 열기 · 보기 추가 · 영역 정보 수정… |
| BH-_shell-096 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 편집 항목을 쓸 수 없을 때 → 항목에 자물쇠 + 툴팁 이유, 누르면 이유 토스트: ‘다른 영역에서 참조한 객체 — 원본 영역에서만  |
| BH-_shell-097 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · settings 권한 없이 영역 메뉴 ‘옮기기 · 복제’ · ‘사용 중지 · 삭제’ → 항목 잠김, 이유 ‘Admin만 할 수 있습니 |
| BH-_shell-098 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 이동 항목(모델 열기 · 표준 맞추기 · DDL · 산출물 · 결재함 열기 · 사전 화면 열기 · 후보 큐 보기 · 사전에서 보기 · |
| BH-_shell-099 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 편집 명령(이름 바꾸기 · 속성 추가 · 삭제 등)을 모델 화면이 아닌 곳에서 실행 → 이 탭에만 남는 일회용 명령으로 model.h |
| BH-_shell-100 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 항목 ‘사용처 (관계)’ → 토스트 ‘‘{엔터티}’ — 부모 N: … · 자식 N: …’ (모델 화면은 해당 엔터티 강조) |
| BH-_shell-101 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 키보드 · F2 · Delete인데 그 행에 해당 명령이 없을 때 → 토스트 ‘이 항목은 이름을 바꿀 수 없습니다’ / ‘이 항목은 트리에서 지울  |
| BH-_shell-102 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 노드 메뉴 · 목업 표시 항목(관계 FK ‘이름 규칙 다시 적용’) → 토스트 ‘제약조건 이름을 명명 템플릿대로 다시 만듭니다(목업) — 시스템 설 |
| BH-_shell-103 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 엔터티 행 끌기 → 모델 캔버스에 놓으면 같은 영역은 지금 보기에 배치, 다른 영역은 참조로 추가(모델 화면이 처리) |
| BH-_shell-104 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 캔버스에서 엔터티 · 속성 선택 → 트리가 그 행을 펼쳐 표시 · 강조하고 보이도록 스크롤(키보드 포커스는 옮기지 않음) |
| BH-_shell-105 | BH | P5 | T-P1-07, P3:알림, P5:DDL 가져오기 | 테스트 없음 | 모델 트리 · 하단 · 링크 ‘시스템 전체 ERD’ · ‘엑셀 정의서 가져오기’ · ‘DDL 가져오기’ → model.html?sys=1 · import-exce |
| BH-_shell-106 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 최근 연 엔터티 · 모델에서 엔터티 패널을 연 적이 있을 때 / 없을 때 → 최근 3개가 링크로(엔터티 · 영역 이름) 보이고 누르면 model.h |
| BH-_shell-107 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 접기 · 버튼 ‘접기’ · [«] · Ctrl+B(입력 칸 밖) → 왼쪽 칸이 아이콘 레일(시스템 홈 · 영역 첫 글자 · 시스템 전체 ERD ·  |
| BH-_shell-108 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 접기 · 접힌 레일의 [»] 클릭 → 트리 펼침, [«]로 포커스 |
| BH-_shell-109 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 접기 · 사용자가 고른 적 없이 model.html을 1920px 미만(또는 1600 프레임)으로 열기 → 트리가 접힌 채 시작(트리에서 온 &tr |
| BH-_shell-110 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 접기 · 모델 화면에서 캔버스 760px + 트리 240px이 들어가지 않을 때 → 트리가 먼저 접힘(기억하지 않음) |
| BH-_shell-111 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 폭 · 모델 계열 화면에서 폭 조절 손잡이 끌기 · ← → 키 → 240px부터 캔버스 760px을 남기는 폭까지 조절, 사용자별 저장(홈 · 시스 |
| BH-_shell-112 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 폭 · 폭 조절 손잡이 두 번 클릭 → 내용에 맞춘 폭으로, 토스트 ‘트리 폭을 내용에 맞췄습니다 · Npx’ |
| BH-_shell-113 | BH | P3 | T-P1-07, P3:알림 | 테스트 없음 | 모델 트리 · 모델 화면 · 탭 ‘모델 / 사전’ 클릭 · ← → · Alt+1 / Alt+2 → 왼쪽 칸이 모델 트리 / 사전 패널로 바뀜(접혀 있으면 펼침), |
| BH-approvals-001 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 결재함 머리 · 박스 버튼 · 주소 열기(box 없음) → 결재 차례를 받을 수 있는 사람(appr.da · appr.final · 위임받은 대리인)은 '대기함' |
| BH-approvals-002 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 머리 · 박스 버튼 · 결재 역할도 위임도 없을 때 → '대기함' 버튼이 숨겨짐. 주소에 box=queue를 넣어도 '내 신청'으로 열림 |
| BH-approvals-003 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 머리 · 박스 버튼 · 화면 표시 → '대기함' · '내 신청' · '참조함' 버튼마다 그 박스의 문서 수가 붙음. 누른 버튼은 눌림(aria-presse |
| BH-approvals-004 | BH | P4 | T-P2-205, T-P2-603, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재함 머리 · 박스 버튼 · 확인 요청 권한이 있거나 나를 대상으로 한 관리 변경 요청이 있을 때 → '확인 요청' 버튼이 보이고, 숫자는 내가 확인할 수 있는 |
| BH-approvals-005 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 머리 · 박스 버튼 · DA · 기관 담당자 · Admin일 때 → '집계' 버튼이 보임. 그 밖의 사람(모델러 · 감리 · 조회만)은 숨김이고 box=s |
| BH-approvals-006 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 머리 · 박스 버튼 · 박스 버튼 클릭 → 목록이 그 박스로 바뀜. '대기함'만 첫 문서를 자동으로 열고 '내 신청' · '참조함'은 상세를 닫은 채 둠. |
| BH-approvals-007 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 머리 · 주소 box=all 열기 → 박스 버튼은 눌린 것이 없고, 도구 줄 오른쪽에 '볼 수 있는 전체 문서 — 대기함 · 내 신청 · 참조함에 없는 문 |
| BH-approvals-008 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 전체 · 브라우저 뒤로 · 앞으로 → 주소의 box · q · type · step · sel 값으로 박스 · 검색 · 필터 · 선택 문서가 되돌아감 |
| BH-approvals-009 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재함 위 안내 띠 · 검토 대기인 검수 기준 변경 제안이 있을 때 → '검수 기준 변경 제안 n건이 검토를 기다립니다 — 모델러가 보낸 기준 변경 요청입니다.' |
| BH-approvals-010 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 새 신청 결과 띠 · 주소 ?new=1&doc=ID 열기 — 내가 1단계를 처리할 수 있는 내 진행 중 신청 → 'ID 신청됨. 제목. 1단계를 내가 처리할 수  |
| BH-approvals-011 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 새 신청 결과 띠 · 주소 ?new=1&doc=ID 열기 — 내가 1단계를 처리할 수 없는 내 진행 중 신청 → 'ID 신청됨. 제목. 1단계 담당 n명에게 알렸 |
| BH-approvals-012 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 새 신청 결과 띠 · 주소에 dup=1이 함께 있을 때 → 'ID 이미 신청돼 있습니다. … 같은 내용의 진행 중 신청이 있어 새로 만들지 않았습니다.' 띠 |
| BH-approvals-013 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 새 신청 결과 띠 · ?new=1&doc=ID가 내 진행 중 신청이 아닐 때 → 볼 수 있는 문서면 'ID는 지금 (단계) 상태입니다. 새 신청 결과 화면이 아닙 |
| BH-approvals-014 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 줄 · 검색 · 검색어 입력 → 신청번호 · 제목 · 요청자 이름을 필드별로, 대소문자 없이 찾음('12'로 REQ-2026-0012). 입력할 때마다 목록 |
| BH-approvals-015 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 줄 · 검색 · 검색 칸에서 Esc → 검색어가 지워지고 목록이 다시 그려짐 |
| BH-approvals-016 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 줄 · 필터 · 버튼 '필터' 클릭 → 필터 팝오버가 열리고 첫 선택 상자에 포커스. 다시 누르거나 '닫기' · 바깥 클릭 · Esc로 닫히고 포커스는 '필 |
| BH-approvals-017 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 필터 팝오버 · '문서 유형' 선택(전체 · 사전 신청 · 모델 확정) → 목록이 그 유형만 남고 주소에 type=가 남음 |
| BH-approvals-018 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 필터 팝오버 · '단계' 선택(전체 · DA 승인 · 최종 승인 · 완료 · 반려됨 · 회수됨) → 목록이 그 단계만 남고 주소에 step=가 남음 |
| BH-approvals-019 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 줄 · 필터 · 유형 · 단계 필터를 고른 상태 → '필터' 버튼에 고른 필터 수(1~2) 배지가 보임. 없으면 배지 숨김 |
| BH-approvals-020 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 필터 팝오버 · 버튼 '필터 초기화' 클릭 → 유형 · 단계가 '전체'로 돌아감(검색어는 그대로) |
| BH-approvals-021 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 개수 줄 · 필터 · 검색 적용 → '전체 N건 중 M건 · 내 차례 우선 · 오래 머문 순'과 적용된 조건 칩('검색: …' · '유형: …' · '단계: |
| BH-approvals-022 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 목록 · 화면 표시 → 정렬은 내 차례 문서 먼저, 그다음 진행 중 문서의 머문 일이 많은 순 |
| BH-approvals-023 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 행 · 화면 표시 → 신청번호 · 유형(사전 신청/모델 확정) · 제목 · 요청자(내 신청이면 '(나)') · 현재 단계(신청 → DA 승인 → 최종 승인  |
| BH-approvals-024 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 목록 행 · 머문 일 · 진행 중 문서가 결재 기한(설정 › 기관 › 운영 목표, 기본 3일) 이상 머물 때 → 머문 일이 빨간 오류 아이콘과 함께 보이고 화면  |
| BH-approvals-025 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 행 · 행 클릭 · Enter → 그 문서의 상세 패널(PN-21)이 열리고 행이 선택 표시됨. Enter는 포커스를 행에 둠. ↑ · ↓로 행 사이 포커스 |
| BH-approvals-026 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 · 빈 상태 · 대기함에 문서가 있지만 필터에 모두 가려졌을 때 → '필터에 맞는 대기 문서가 없습니다 · 대기 N건이 필터에 가려져 있습니다.' + '모두 |
| BH-approvals-027 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 목록 · 빈 상태 · 대기함이 비었고 내가 처리한 이력이 있을 때 → '처리할 결재를 모두 마쳤습니다' + '내 신청 보기' 링크 |
| BH-approvals-028 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 · 빈 상태 · 대기함이 비었고 처리한 이력도 없을 때 → '지금 처리할 결재가 없습니다 · 새 신청이 들어오면 알림으로 알려 드립니다.' |
| BH-approvals-029 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 목록 · 빈 상태 · 대기함 밖 박스에서 맞는 문서가 없을 때 → '필터에 맞는 문서가 없습니다'(조건이 있으면 '모두 지우기' 함께) |
| BH-approvals-030 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 대기함 · 목록 판정 → 그 단계의 역할이 있고 모델 확정 문서면 그 영역의 시스템이 담당 시스템일 때만 대기함에 들어옴. 사전 신청은 기관 전체. 참조함 = 참 |
| BH-approvals-031 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 대기함 · 자기 승인이 비허용으로 설정됐을 때 내 신청 → 내 신청은 DA 단계여도 대기함에 뜨지 않음(같은 단계의 다른 결재자가 처리) |
| BH-approvals-032 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 대기함 · 최종 승인 단계 문서 → 신청자와 1단계(DA) 승인자(대리였으면 원 담당자 포함)는 최종 승인 차례가 오지 않음 |
| BH-approvals-033 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 대기함 · 결재 위임 기간 중인 대리인 → 원 담당자 차례인 문서가 대리인 대기함에 뜸. 대리인 자신의 신청과(최종 단계) 대리인이 1단계 승인한 문서는 빠짐.  |
| BH-approvals-034 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 대기함 · 임시 비밀번호 상태 · 사용 중지 · 기한 만료 계정 → 결재 차례가 오지 않음(대기함 · 승인 · 반려 없음) |
| BH-approvals-035 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 · 단축키 · J · K 키 → 목록에서 다음 · 이전 문서를 열고 그 행에 포커스 |
| BH-approvals-036 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 · 단축키 · A 키 → 열린 문서의 승인(또는 자기 승인) 버튼이 켜져 있으면 누른 것과 같음 |
| BH-approvals-037 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 · 단축키 · R 키 → 열린 문서에 반려 버튼이 있으면 반려 창(MO-23)을 엶 |
| BH-approvals-038 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 결재함 · 단축키 · 입력 칸 · 창이 열렸을 때 · Ctrl/Alt 조합 · 단일 키 설정 꺼짐 → J · K · A · R이 동작하지 않음 |
| BH-approvals-039 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 문서 없음 · 없는 신청번호로 주소 열기(?doc= 또는 ?sel=) → 패널에 '문서를 찾을 수 없습니다' · 'ID 결재 문서가 없거나 볼 수  |
| BH-approvals-040 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 상세 패널 · 열람 권한 없음 · 결재 중 문서를 신청자 · 결재선 밖 사람이 열 때 → 없는 문서와 같은 패널 — '문서를 찾을 수 없습니다' · 'ID 결재  |
| BH-approvals-041 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 상세 패널 · 열람 권한 없음 · 끝난 문서를 볼 수 없는 사람이 열 때 → '이 결재 문서는 신청자 · 참조자 · 결재 역할(DA · 기관 담당자)만 볼 수 있 |
| BH-approvals-042 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 막다른 곳 · 신청번호 찾기 제출 → 빈 값이면 칸에 포커스만. 없거나 볼 수 없으면 'ID 신청을 찾을 수 없거나 볼 수 없습니다.'(대문자로 맞 |
| BH-approvals-043 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 막다른 곳 · 버튼 '내 신청으로' · '결재함 목록으로' → 그 박스로 바꾸고 첫 문서를 엶. '결재함 목록으로'는 대기함이 있는 사람에게만 보임 |
| BH-approvals-044 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 닫기(×) 클릭 → 패널이 닫히고 선택이 풀림 |
| BH-approvals-045 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 머리 · 문서 열기 → 신청번호 · 유형 · 상태 배지(완료/반려됨/회수됨/'DA 승인 · 내 차례' 등) · 제목 · '신청 이름 · 일시 · 참조  |
| BH-approvals-046 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 머리 · 요약 줄 · 진행 중 사전 신청 문서 → '내 차례' 또는 '(단계) 대기' · '확인할 항목 N건 · 반려 n' · 검사 실패가 있으면 '검 |
| BH-approvals-047 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 머리 · 요약 줄 · 진행 중 모델 확정 문서 → '확인할 변경 N건 · 배치만 n' · 확정하는 단계에서 연결 신청이 진행 중이면 빨간 '확정 차단  |
| BH-approvals-048 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 상세 패널 머리 · 모델 링크 · 모델 확정 문서 → 'vN 모델 보기'(model.html?area&snap) · 'vN-1 대비 변경'(MO-26 창) · ' |
| BH-approvals-049 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 상세 패널 머리 · 업로드 링크 · 엑셀 일괄 문서 → 올린 사람과 DA에게는 '업로드 UP-…' 링크(uploads.html). 그 밖의 사람에게는 '업로드 U |
| BH-approvals-050 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 결재선 · 문서 열기 → 신청 → DA 승인 → 최종 승인 3단계가 상태 글(완료 · 진행 중 · 반려 · 진행 안 함 · 대기)과 함께 보임. 처 |
| BH-approvals-051 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 결재선 · 자기 승인한 단계 → 그 단계 이름 옆에 '자기 승인' 배지 |
| BH-approvals-052 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 결재선 각주 · 문서 열기 → '결재선은 신청 당시 설정 기준 — ' + 최종 승인 끔(생략) / 최종 승인 없음, DA 승인으로 완료 / 시스템  |
| BH-approvals-053 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 · 본문 · 문서 열기 → '신청 사유'와 탭 '항목 N' · '제출 사본 항목'(모델 확정 문서만) · '검사 결과' · '영향'(항목이 있는 사전  |
| BH-approvals-054 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 상세 패널 · 항목이 있는 사전 문서 또는 모델 확정 문서를 열 때 → 패널이 넓어지고 목록의 유형 · 신청일 열이 숨겨짐 |
| BH-approvals-055 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 항목 탭 · 사전 · 항목이 하나도 없는 사전 문서 → 빨간 띠 '이 문서에는 반영할 항목이 없습니다. 승인해도 사전이 바뀌지 않습니다. 반려 후 항목을 담아 다 |
| BH-approvals-056 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 사전 · 문서 열기 → 항목마다 두 줄 카드: 번호 · '종류 작업' 배지(추가/변경/사용 중지/삭제) · 이름 · 기존 ID · '검사 실패' 태그 |
| BH-approvals-057 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 항목 탭 · 사전 · 이전 결재에서 반려된 항목 → 카드가 빨간 바탕 · 이름 취소선, '반려' 태그 + 사유 + '반려자 · 단계'. 결재자가 아닌 사람에게는  |
| BH-approvals-058 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 거르기 · 칩 '전체 · 추가 · 변경 · 사용 중지/삭제 · 검사 실패 · 반려 표시' 클릭 → 칩마다 건수가 붙고, 고른 칩의 항목만 남음(영향  |
| BH-approvals-059 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 거르기 · '항목 이름 · 약어 찾기' 입력 · Esc → 이름 · 약어로 항목을 거름(입력해도 포커스 유지). Esc는 검색어를 지움 |
| BH-approvals-060 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 개수 줄 · 거르기 적용 → 'N건 중 M건 · 신청 순' + '검색: …' · 칩 이름 조건 칩(× 지움). 조건이 없으면 '항목 N건 · 신청 순 |
| BH-approvals-061 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 거르기 · 다른 문서를 열 때 → 항목 거르기 · 검색이 '전체'로 초기화됨 |
| BH-approvals-062 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 내 차례인 사전 문서 열기 → 안내 '일부 항목만 문제가 있으면 항목마다 [이 항목 반려]로 빼고 나머지를 승인할 수 있습니다. 반려한 |
| BH-approvals-063 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 버튼 '이 항목 반려' 클릭 → 그 카드 아래 사유 칸(최대 80자, '반려 사유 (필수 · Enter 반려 · Esc 취소)') ·  |
| BH-approvals-064 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 사유 비운 채 '반려' 또는 Enter → '반려 사유를 입력해야 합니다' 오류 알림, 칸에 포커스 |
| BH-approvals-065 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 사유 입력 후 '반려' 또는 Enter → 카드가 빨간 바탕 · 이름 취소선, '반려 표시' 태그 + 사유, '반려 취소' 버튼. 바닥 |
| BH-approvals-066 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 사유 칸에서 '취소' 또는 Esc → 사유 칸이 닫히고 '이 항목 반려' 버튼에 포커스 |
| BH-approvals-067 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 항목 반려 · 버튼 '반려 취소' 클릭 → 그 항목의 반려 표시와 그 항목에 대한 '그대로 둠' 선택이 지워지고 '이 항목 반려' 버튼에 포커스 |
| BH-approvals-068 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 의존 항목 · 단어 · 도메인 · 도메인분류 항목을 반려 표시했고 같은 문서에 그것에 기대는 추가 항목이 있을 때 → 그 카드 아래 경고 띠 '이 ( |
| BH-approvals-069 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 의존 항목 · 버튼 '함께 반려 n건' 클릭 → 기대는 항목들이 사유 '‘기준 항목’ 반려에 따름 — (기준 사유)'로 함께 반려 표시되고 '‘이름’ |
| BH-approvals-070 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 의존 항목 · 버튼 '그대로 둠' 클릭 → 경고 띠가 사라지고 그 의존은 미처리 수에서 빠짐 |
| BH-approvals-071 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 항목 탭 · 항목 반려 · 결재 권한이 없는데 항목 반려 조작이 들어올 때(다른 탭에서 권한이 바뀜 등) → '지금 역할로는 이 문서의 항목을 반려할 수 없습니다 |
| BH-approvals-072 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 남은 반려 표시 · 같은 탭에서 새로고침 뒤 저장되지 않은 반려 표시가 남은 문서를 열 때 → 경고 띠 '이 문서에 저장되지 않은 반려 표시 n건이  |
| BH-approvals-073 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 남은 반려 표시 · 남은 표시에 답하지 않고 새 항목을 반려 표시할 때 → 남아 있던 표시를 덮어쓰지 않고 합쳐서 이어감 |
| BH-approvals-075 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 항목 탭 · 엑셀 문서 · 엑셀 일괄 문서 열기 → 신청 때 고정된 요약 '신규 · 변경 · 후보 확정 · 사용 중지 · 보류 · 제외' 수와 업로드 링크, '기 |
| BH-approvals-076 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 항목 탭 · 모델 · 모델 확정 문서 열기 → '준수율(신청 시점) · 미준수 · 예외 · vN-1 대비 변경' 수, '승인은 제출 사본(일시)으로 판정합니다.' |
| BH-approvals-077 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 항목 탭 · 모델 · 모델이 진행 중 용어 신청에 기댈 때 → '연결된 용어 신청 n' 표(속성 · 신청 링크 · 단계). 진행 중이 있으면 DA 단계(최종 있음 |
| BH-approvals-079 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 진행 중 사전 문서 → 항목 · 구분 · 현재 사전 기준(통과 / 실패 n건 + 문제 / '검사 제외 · 이유') 표. 반려(표시)한  |
| BH-approvals-080 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 실패 항목 이름 버튼 클릭 → 항목 탭으로 바꾸고 그 행이 가려져 있으면 거르기를 풀고, 행을 가운데로 스크롤해 2.4초 강조, '이  |
| BH-approvals-081 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 검수 기준 버전 표시 → '검수 기준: 신청 시점 vA · 현재 vB'. 다르면 '신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다 |
| BH-approvals-082 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 경고 수준 문제가 있는 항목 → 그 행 끝에 '경고 n · 내용'(노랑) |
| BH-approvals-083 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 검사 결과 아래 → 실패가 있으면 'n건 실패. DA 승인과 최종 승인 모두 이 검사를 다시 하며, 실패가 있으면 승인하지 않고 이력에 |
| BH-approvals-084 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 검사 결과 탭 · 사전 · 완료 문서 → 다시 검사하지 않고 '최종 승인 때 검사를 통과해 반영했습니다. 반영 N건 · 실패 n건(…). 반영 뒤 바뀐 내용은 표 |
| BH-approvals-085 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 검사 결과 탭 · 사전 · 검사할 항목이 없을 때 → '검사할 항목이 없습니다.' |
| BH-approvals-086 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 검사 결과 탭 · 모델 · 모델 확정 문서 → 위에 '검수 기준: 신청 시점 vA · 현재 vB'(다르면 '신청 뒤 기준이 바뀌어 현재 기준으로 다시 검사합니다' |
| BH-approvals-087 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 영향 탭 · 사전 · 탭 '영향'을 처음 열 때 → 합계 '모델 컬럼 · 기대는 항목 · 주의'와 항목별 '사용하는 모델 컬럼 n곳'(있으면 '표준 맞추기에서 보 |
| BH-approvals-088 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 영향 탭 · 사전 · 위험한 변경이 있을 때 → 항목 아래 경고: '허용 값이 바뀜 — 기존 데이터 위반 가능. 반영 전 운영 데이터 점검 필요' · '이름·약어 |
| BH-approvals-089 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 처리 이력 탭 · 탭 열기 → 신청 · 승인 · 반려 · 회수 · 의견(펜 아이콘)이 시간순. 자기 승인은 '(자기 승인)', 대리는 '(대리 — 원 담당자)', |
| BH-approvals-090 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 처리 이력 탭 · 의견 · 진행 중 사전 문서에서 의견 입력 후 '의견 남기기' → 빈 값이면 칸에 포커스만(최대 200자). 저장되면 이력에 '의견'으로 붙고, |
| BH-approvals-091 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 상세 패널 바닥 · 결재자 · 내 차례 문서 → 'DA로서'(또는 '기관 담당자로서') + '반려' + '승인' 버튼, 왼쪽에 'J K 이동 A 승인 R 반려'  |
| BH-approvals-092 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 결재자 아님 · 진행 중이지만 내 차례가 아닌 문서 → 승인 · 반려 버튼이 숨겨지고 '지금은 (역할) 차례입니다'(그 단계 역할이 없으면 ' |
| BH-approvals-093 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 자기 승인 · 신청자가 그 단계 결재자이고 자기 승인 허용 → 승인 버튼 이름이 '자기 승인' |
| BH-approvals-094 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 상세 패널 바닥 · 자기 승인 · 자기 승인이 비허용인데 신청자에게 승인 버튼이 그려질 때 → '자기 승인' 버튼이 흐려지고 툴팁 '자기 승인이 비허용으로 설정돼 |
| BH-approvals-095 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 상세 패널 바닥 · 모델 확정 차단 · 확정하는 단계(최종, 또는 최종 없는 DA)에서 연결 용어 신청이 진행 중일 때 → 빨간 글 'REQ-… 완료 전에는 확정 |
| BH-approvals-096 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 모든 항목 반려 · 사전 문서의 모든 항목이 반려(표시)됐을 때 → '모든 항목을 반려해 문서 반려로 처리합니다' + '문서 반려 (항목 N건 |
| BH-approvals-097 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 완료 · 완료 문서 → '완료 · 마지막 처리 일시 이름', 모델이면 '이 확정본으로 DDL'(ddl.html?area&snap) · 'vN  |
| BH-approvals-098 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 끝난 문서 · 반려됨 · 회수됨 문서를 신청자가 아닌 사람이 볼 때 → '반려됨. 더 처리할 일이 없습니다'(또는 '회수됨. …') |
| BH-approvals-099 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 신청자 · 내가 신청한 진행 중 문서 → '신청자로서' + '회수' 버튼 |
| BH-approvals-100 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 상세 패널 바닥 · 신청자 · 내가 신청한 반려됨 · 회수됨 문서 → '신청자로서' + '보완해서 다시 신청'(모델 → model.html?area, 엑셀 → e |
| BH-approvals-101 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 승인 창(MO-24) · 버튼 '승인' 클릭(신청자 아님) → '승인' 창이 열리고 제목에 포커스. 요약 'ID 제목' + 다음 단계가 있으면 '승인하면 최종 승 |
| BH-approvals-102 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 창 · 자기 승인 창 · 진행 중 연결 용어 신청이 있는 모델 문서 → 창에 확인 체크 '진행 중인 용어 신청 n건(REQ-…)을 확인했습니다. 반려되면 확 |
| BH-approvals-103 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 창 · 자기 승인 창 · 연결 신청 확인 체크 없이 승인 → '진행 중인 연결 용어 신청을 확인했다고 표시해야 승인할 수 있습니다' 오류, 승인 안 됨 |
| BH-approvals-104 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 창 · 반려 창 · 회수 창 · 자기 승인 창 · '취소' · Esc → 창이 닫히고 포커스가 연 버튼으로 돌아감 |
| BH-approvals-105 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 자기 승인 창(MO-22) · 버튼 '자기 승인' 클릭 → '자기 승인' 창: '본인이 신청한 문서를 ID · DA(항목 n건 반려 · N건 승인) 단계에서 승인 |
| BH-approvals-106 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 자기 승인 창(MO-22) · 자기 승인 사유가 비었을 때 → '사유 남기고 승인'이 흐려지고 '사유를 입력해야 합니다'가 보임(공백만은 빈 값) |
| BH-approvals-107 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 자기 승인 창(MO-22) · 사유 입력 후 '사유 남기고 승인' → 이력에 승인 줄이 '(자기 승인)'과 사유로 남고 감사 로그 종류 '자기 승인'. 최종 승인 |
| BH-approvals-108 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 자기 승인 창(MO-22) · 신청자가 아닌 최종 승인자가 없을 때 자기 승인 → '자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른  |
| BH-approvals-109 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 자기 승인 창(MO-22) · 창을 연 사이 자기 승인이 비허용으로 바뀜 → '자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재 |
| BH-approvals-110 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 · 반려 · 회수 실행 · 실행 순간 문서 단계가 창을 열 때와 다를 때(회수는 진행 중이 아닐 때) → 'ID의 상태가 바뀌어 처리하지 않았습니다(지금 ( |
| BH-approvals-111 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 승인 · 반려 실행 · 실행 순간 내 차례가 아닐 때(권한 · 담당 · 위임이 바뀜) → '지금 역할(…)로는 ID의 (역할) 단계를 처리할 수 없습니다' 오류, |
| BH-approvals-112 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 · 반려 · 회수 · 의견 실행 · 다른 탭에서 로그인 사용자가 바뀐 뒤 실행 → '다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처 |
| BH-approvals-113 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 실행 · 모델 · 확정하는 단계에서 연결 용어 신청이 진행 중 → '연결된 용어 신청이 아직 진행 중이라 확정할 수 없습니다. REQ-…. 먼저 처리하거나  |
| BH-approvals-114 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 실행 · 모델 · 제출 사본 재검사에 막음(modelCheck가 있으면 그 '막음', 없으면 미준수) · 반려/회수된 연결 신청이 있을 때 → 이력 '재검사 |
| BH-approvals-115 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 실행 · 사전 · 현재 사전 기준 재검사에 실패 항목이 있을 때 → 이력 '재검사 실패. 승인 취소'(항목: 문제) + '재검사 실패 n건. 사전에 반영하지 |
| BH-approvals-116 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 실행 · 사전 · 모든 항목이 반려(표시)된 상태로 승인 → '모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요' 오류 |
| BH-approvals-117 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 결과 · DA 단계 · 최종 승인이 있는 결재선에서 DA 승인 → 문서가 최종 승인 단계로 넘어가고 최종 승인할 수 있는 사람에게 'ID. 최종 승인 차례' |
| BH-approvals-118 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 결과 · DA 단계 · DA 승인 뒤 최종 승인할 수 있는 사람이 없을 때 → 이력 '최종 승인 담당자 없음 — 담당 지정 필요' + 'DA 승인. 이 시스 |
| BH-approvals-119 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 결과 · 모델 완료 · 모델 확정의 마지막 단계 승인 → 확정본(vN)이 만들어지고 신청자에게 'ID 최종 승인. vN 확정본' 알림, '(DA 승인으로 완 |
| BH-approvals-120 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 결과 · 사전 완료 · 사전 신청의 마지막 단계 승인 → 반려 안 된 항목이 사전에 반영(신규 V1 · 기존 버전 +1 · 진행 중 표시 해제 · 변경 내역 |
| BH-approvals-121 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 결과 · 사전 완료 · 사용 중인 기존 항목(변경 · 사용 중지)이 반영됐을 때 → 모델러 전원에게 문서당 한 건 'ID 사전 반영. 사용 중인 항목 n건  |
| BH-approvals-122 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 승인 결과 · 엑셀 문서 · 엑셀 일괄 문서가 반영될 때 → 업로드 묶음 상태가 '반영됨'이 되고, 알림에 '반영본 내려받기' 버튼('반영본_UP-….xlsx.  |
| BH-approvals-123 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 승인 결과 · 항목 반려 · 반려 표시가 있는 채 승인 → 표시한 항목이 문서에 반려(사유 · 반려자 · 단계)로 기록되고 이력 '항목 n건 반려'. 그 항목들은 |
| BH-approvals-124 | BH | P4 | T-P2-205, T-P2-603, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 승인 결과 · 대리 · 위임받은 대리인이 승인 · 반려 → 이력에 '(역할) 승인 (대리 — 원 담당자)' 또는 '반려 (대리 — 원 담당자)'로 남음 |
| BH-approvals-125 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 반려 창(MO-23) · 버튼 '반려'(또는 '문서 전체 반려') 클릭 → '반려 · ID' 창이 열림. '반려 의견 *(신청자에게 앱 알림으로 전달됩니다)' |
| BH-approvals-126 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 반려 창(MO-23) · 반려 의견이 비었을 때 → '반려' 버튼이 흐려지고 '반려 의견을 입력해야 합니다'가 보임 |
| BH-approvals-127 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 반려 창(MO-23) · 의견 입력 후 '반려' → 문서가 반려됨(항목 반려 표시는 버려짐). 이력 '반려'(대리면 대리 표시), 사전 항목의 '진행 중' 해제, |
| BH-approvals-128 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 회수 창(MO-25) · 버튼 '회수' 클릭 → '회수 · ID' 창: '회수하면 결재가 취소되고, 모델 확정이면 업무 영역 잠금이 풀려 다시 편집할 수 있습니다 |
| BH-approvals-129 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 회수 창(MO-25) · 사유 입력 후 '회수' → DA · 최종 어느 단계든 진행 중이면 회수됨. 이력 '회수', 사전 '진행 중' 해제. 모델은 '회수했습니다 |
| BH-approvals-130 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 회수 실행 · 신청자가 아닌 사람이 회수를 실행 → '신청자만 회수할 수 있습니다' 오류 |
| BH-approvals-131 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 대기함 연속 처리 · 대기함에서 승인 · 반려 완료 → 다음 문서가 자동으로 열리고 결과와 합친 알림 하나: '(결과) · 다음 문서(ID)를 열었습니다' / ' |
| BH-approvals-132 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 대기함 연속 처리 · 알림의 '실행 취소' 클릭 → 그 결정 전 상태로 되돌리고 그 문서를 다시 엶. 이후 다른 결재를 처리했으면 '이후에 다른 결재를 처리해 이 |
| BH-approvals-133 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 변경 비교 창(MO-26) · 링크 'vN-1 대비 변경' 클릭 → 제목 'vN-1 확정본 대비 변경 · vN (ID)'. 구분 · 대상 · vN-1 · vN 표 |
| BH-approvals-134 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 변경 비교 창(MO-26) · 직전 확정본 사본이 없을 때 → 'vN-1 확정본 사본이 없어 비교할 수 없습니다. 제출 사본은 [ERD로 보기]에서 확인하세요.' |
| BH-approvals-136 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 변경 비교 창(MO-26) · 'ERD로 보기' · '닫기' · × → 'ERD로 보기'는 model.html?area=…&snap=ID로 이동, 닫기는 창을 닫 |
| BH-approvals-137 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 박스 '집계' 클릭 → 검색 · 목록 대신 집계가 보임. 기간(이번 주 · 이번 달 · 전체)과 문서 유형(전체 · 표준 사전 · 모델 확정) 선택 |
| BH-approvals-138 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 기간 · 유형 안에 문서가 있을 때 → 카드 5개: 진행 중(기한 넘김 n이면 빨강 테두리 · 없으면 '기한 넘김 없음') · 완료(승인율 % 또는 |
| BH-approvals-139 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 카드 '진행 중 — 어디서 기다리나' → DA 승인 대기 · 최종 승인 대기별 처리할 사람 · 건수 · 기한 넘김, '가장 오래 기다린 문서' 4건 |
| BH-approvals-140 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 카드 '상태 분포' → 진행 중 · 완료 · 반려 · 회수 막대와 범례(건수 · %), '반려 사유 상위' 5개(사유 · 문서 반려/항목 반려 ·  |
| BH-approvals-141 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 카드 '요청자별' → 요청자(나 표시)마다 전체 · 진행 중 · 기한 넘김 · 완료 · 반려 · 회수 · 항목 · 비중 막대, 많은 순 |
| BH-approvals-142 | BH | P3 | P3:알림 | 테스트 없음 | 집계 보기 · 기간 · 유형 안에 문서가 없을 때 → '(기간)에 들어온 (유형) 문서가 없습니다. 기간을 넓혀 보세요.' |
| BH-approvals-143 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 목록 · 박스 '확인 요청' 클릭 → 검색 · 목록 대신 관리 변경 목록(번호 · 내용 · 신청 · 상태)과 상세가 보임. 안내 '관리 변경은  |
| BH-approvals-144 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 목록 · 볼 요청이 없을 때 → '확인할 관리 변경이 없습니다 — 새 요청이 오면 홈과 알림에 보입니다' |
| BH-approvals-145 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 목록 · 행 클릭 · Enter · 주소 ar= → 그 요청의 상세가 열림(없거나 볼 수 없는 ar=이면 첫 요청) |
| BH-approvals-146 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상세 · 요청 열기 → 'AR-… · 제목', 신청(이름 · 일시) · 받는 사람(이름 · ID · 소속 · 기한) · 사유 · 영향 · 처리( |
| BH-approvals-147 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상태 · 대기 요청 → 상태 배지 '확인 대기'와 'n일 안에 확인하지 않으면 자동 취소됩니다.'. 7일이 지나면 상태가 '7일 지나 자동 취소 |
| BH-approvals-148 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상세 버튼 · 확인할 수 있는 기관 담당자가 대기 요청을 열 때 → '관리 변경 거절' · '확인하고 적용' 버튼이 보임 |
| BH-approvals-149 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상세 버튼 · 신청자 본인이 대기 요청을 열 때 → 확인 버튼 대신 '내가 신청한 변경은 확인할 수 없습니다'와 '확인 요청 취소' 버튼 |
| BH-approvals-150 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상세 버튼 · 역할을 받는 사람이 대기 요청을 열 때 → 확인 버튼 없이 '나에게 주는 역할은 내가 확인할 수 없습니다' |
| BH-approvals-151 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 상세 버튼 · 그 밖의 사람이 대기 요청을 열 때 → 확인 버튼 없이 '기관 담당자가 확인합니다' |
| BH-approvals-152 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 확인 · 버튼 '확인하고 적용' 클릭 → 정책 요청은 설정 값이, 역할 요청은 그 사람의 역할 · 담당 시스템이 바로 바뀜. 상태 '확인됨 ·  |
| BH-approvals-153 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 확인 · 신청 뒤 시작 값(정책 값 · 대상의 역할 · 담당 · 상태)이 바뀐 요청을 확인 → 적용하지 않고 상태 '값이 바뀌어 적용 안 함', |
| BH-approvals-154 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 거절 · 버튼 '관리 변경 거절' 클릭 → 'AR-… 거절' 사유 창('거절 사유 *'). 비우고 확인하면 '거절 사유을(를) 적어 주세요',  |
| BH-approvals-155 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 취소 · 버튼 '확인 요청 취소' 클릭 → 상태 '요청 취소', 감사 로그 '관리 변경 확인 요청 취소', 'AR-… 확인 요청을 취소했습니다' |
| BH-approvals-156 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 확인 요청 탭 · 실행 재확인 · 이미 처리된 요청에 확인 · 거절 · 취소 / 권한 없는 계정 / 신청자 아닌 취소 → '이미 처리된 요청입니다'(거절 사유 쓰 |
| BH-approvals-157 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 대기함 · 문서 상세 단축키 · 한글 입력 조합 중이거나 Meta(Win/Cmd) 키와 함께 단축키를 누름 → 단축키가 동작하지 않는다(입력 · 운영체제 단축키를 |
| BH-approvals-158 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 문서 상세 · 의견 · 의견을 저장 → 저장 직후 '처리 이력' 탭이 열리고 포커스가 의견 입력 칸으로 돌아온다 (approvals.html 의견 저장 처리) |
| BH-approvals-159 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 제출 사본 항목 탭 · 모델 · 탭 '제출 사본 항목'을 처음 열 때 → '제출 사본(일시)의 항목입니다 — 조회 전용.' 아래 엔터티마다 묶음 줄(엔터티명 ·  |
| BH-approvals-160 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 제출 사본 항목 탭 · 모델 · 직전 확정본(vN-1) 사본이 있을 때 → 직전 확정본과 짝지어(엔터티 id → 테이블명, 속성 안정 id → 컬럼명 → id 없 |
| BH-approvals-161 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 제출 사본 항목 탭 · 거르기 · '엔터티 · 테이블 · 속성 · 컬럼 찾기' 입력 · Esc / 칩 '변경분만 k' 클릭 → 이름 · 물리명으로 줄을 거름(엔터 |
| BH-approvals-162 | BH | P2 | T-P2-205, T-P2-603 | 실행 결과 없음 | 새 신청 띠 · 주소 ?new=1&doc=ID 열기 — 그 문서가 사전 엑셀 일괄(kind excel) · 모델에서 온 용어 신청(kind std)이고 model |
| BH-approvals-163 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 상세 패널 · 본문 위 · 완료된 사전 엑셀 일괄 · 용어 신청 문서를 신청자 본인(model.edit 있음)이 열 때(승인 알림이 여는 화면) → 초록 띠 —  |
| BH-approvals-164 | BH | P4 | T-P2-205, T-P2-603, P4:사업 · 두 사람 확인 | 테스트 없음 | 목록 · 상세 · 처리 이력 · 문서 제목(업무 영역명 포함) · 신청 사유 · 승인 의견 · 반려 · 회수 사유 · 의견에 기호(< > & 따옴표)가 있을 때  |
| BH-approvals-165 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 모델 확정 신청 상세 · 재검사 · 상세를 열 때 → 제출 사본 · 재검사(막음 · 경고 · 동기화) · 항목 표는 지운 항목을 보지 않음(관계의 ON DELET |
| BH-approvals-166 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 모델 확정 신청 상세 · 확정본 비교 · 비교 표를 그릴 때 → 모델 머리 줄과 같은 공용 규칙(안정 id로만 짝짓기) — 같은 물리명을 지우고 다시 만든 테이블 |
| BH-approvals-167 | BH | P2 | T-P2-205, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 상세 · 결재 중일 때 → 안내 ‘결재 중에는 이 업무 영역의 편집 · 가져오기 취소 · 작업본 되돌리기가 막힙니다. 회수 · 반려되면 다시 할  |
| BH-approvals-168 | BH | P2 | T-P2-605 | 실행 결과 없음 | 결재선 · 업무 담당자가 할당된 업무 영역(인사관리)의 모델 확정 문서 → 결재선 4칸: 신청 · DA 승인 · 업무 검토(업무 담당자) · 최종 승인. 목록 미 |
| BH-approvals-169 | BH | P2 | T-P2-605 | 실행 결과 없음 | 승인 창 · DA가 업무 검토 단계가 있는 문서를 승인 → 창 문구 ‘승인하면 다음 단계 ‘업무 검토’(업무 담당자)로 넘어갑니다’ → 업무 검토로, 할당된 업무 |
| BH-approvals-170 | BH | P2 | T-P2-605 | 실행 결과 없음 | 대기함 · 업무 담당자(정업무)가 결재함 열기 → 할당 영역(인사관리)의 업무 검토 차례 문서가 대기함에 ‘내 차례’로, [승인] → 최종 승인으로 넘어가고 기관 |
| BH-approvals-171 | BH | P2 | T-P2-605 | 실행 결과 없음 | 독립성 · 업무 검토를 승인한 사람이 기관 담당자도 겸할 때 같은 문서의 최종 승인 → 처리 불가(신청자 · DA 승인자 · 업무 검토 승인자는 최종 승인할 수  |
| BH-approvals-172 | BH | P2 | T-P2-605 | 테스트 없음 | 통계 · 결재 통계 열기 → 단계별 대기에 ‘업무 검토 대기’(업무 검토가 있는 문서가 있을 때), 대기 일수는 업무 검토 = DA 승인부터 · 최종 = 앞 단계 |
| BH-approvals-173 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 모델 확정 문서 상세 · 결재 중 모델 문서의 제출 사본이 신청 뒤 사전에서 삭제된 용어를 표준으로 쓸 때 → 항목 탭 위 경고 ‘신청 뒤 삭제된 표준 {n}건  |
| BH-approvals-174 | BH | P2 | T-P2-205, T-P2-603 | 테스트 없음 | 사전 신청 영향 탭 · 모델에서 쓰는 용어의 삭제 항목 → 항목 아래 경고 ‘삭제되면 작업본 {n}곳 · 결재 중 {n}건 · 확정본 {n}버전 — 작업본은 표준 |
| BH-audit-001 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 진입 · audit.view 없이 주소 열기 → error.html?code=403&need=DA · 기관 담당자 · Admin · 감리&what=감사 |
| BH-audit-002 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 머리 · 화면 표시 → 제목 옆 '보존 5년' 배지(툴팁 '수정·삭제 불가 · 5년 보관'). 화면에는 고치기 · 지우기 조작이 없음 |
| BH-audit-003 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 · 감리 보기 · DA · Admin · 기관 담당자 역할 없이 감리만 있는 계정 → 머리 아래 '감리 보기 — 조회 범위(담당 시스템)의 끝난 결재  |
| BH-audit-004 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 표 · 화면 표시 → 모든 결재 문서의 처리 이력 · 사전 공표 · 설정/역할/계정/후보 등 감사 기록 · 영구 삭제가 한 표에 최근 순으로 쌓임. 열 |
| BH-audit-005 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감사 로그 표 · 결재 행 · 결재 이력 행 → 종류 배지가 이력 행위(예: 'DA 승인' · '최종 승인'), 자기 승인은 보라 '자기 승인', 반려는 빨강.  |
| BH-audit-006 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감사 로그 표 · 공표 행 · 사전 공표 기록(현재 제정차수 포함) → 보라 '공표' 배지, 대상 '제정 n차 공표' 링크(dict-history.html?pub |
| BH-audit-007 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 표 · 감사 기록 행 · 설정 · 역할 · 계정 · 후보 등 감사 기록 → 종류 배지에 기록 이름(역할 관련은 주황), 대상 · 내용 · 사유. 다른  |
| BH-audit-008 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감사 로그 표 · 영구 삭제 행 · 영구 삭제 기록 → 빨간 '영구 삭제' 배지, 대상 'ID 이름', 내용 '(종류) 항목 영구 삭제 · 근거 REQ-…'(링크 |
| BH-audit-010 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 도구 줄 · 검색 · '사용자 · 대상 · 내용 · 사유 찾기' 입력 → 사용자 · 종류 · 대상 · 내용 · 사유 글로 거르고 개수 줄 · 내려받기 건수가 바뀜 |
| BH-audit-011 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 도구 줄 · 검색 · 검색 칸에서 Esc → 검색어가 지워지고 목록이 다시 그려짐 |
| BH-audit-012 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 도구 줄 · 종류 칩 · 칩 '전체 · 자기 승인 · 영구 삭제 · 결재 · 역할·권한 · 설정' 클릭 → 그 종류만 남고 칩이 켜짐. 주소에 f=가 남음 |
| BH-audit-013 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 도구 줄 · 종류 더보기 · '더보기…'에서 '사전 반영' · '모델 확정' 선택 → 그 종류로 거르고 칩은 모두 꺼짐. 칩을 누르면 더보기는 '더보기…'로 돌아 |
| BH-audit-014 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 도구 줄 · 기간 · '최근 30일'(기본) · '최근 1년' · '전체 기간' 선택 → 그 기간의 기록만 남음. 주소에 per=(30일이면 생략) |
| BH-audit-015 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 목록 개수 줄 · 검색 · 종류 적용 → '기간 안 N건 중 M건 · (기간) · 최근 순'과 '검색: …' · '종류: …' 칩(× 지움) + '모두 지우기'( |
| BH-audit-016 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 주소 · q · f · per가 있는 주소로 열기 → 검색어 · 종류 · 기간이 그대로 적용된 채 열림 |
| BH-audit-017 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 · 빈 상태 · 기록이 하나도 없을 때 → '아직 감사 기록이 없습니다 · 결재 · 공표 · 설정 · 역할 변경 · 영구 삭제가 일어나면 시간순으로 쌓 |
| BH-audit-018 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 · 빈 상태 · 검색 · 종류에 맞는 기록이 없을 때 → '필터에 맞는 기록이 없습니다' + '모두 지우기' |
| BH-audit-019 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 감사 로그 · 빈 상태 · 조건 없이 기간 안에 기록이 없을 때 → '(기간) 기록이 없습니다 · 더 오래된 기록 n건이 있습니다.' + '전체 기간 보기'(누르 |
| BH-audit-020 | BH | P4 | T-P1-10, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 감사 로그 머리 · 엑셀 · 버튼 '내려받기 (N건)' 클릭 → 버튼 이름 ‘내려받기 (N건)’(사전 · 변경 내역과 같은 이름)에 지금 거른 건수가 붙어 있고, |
| BH-candidates-001 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 도구 줄 · 상태 칩 · 화면 열기 → 칩 ‘전체 · 대기 · 신청 전환 · 등록 완료 · 반려 · 기존 표준어 안내’와 건수, 기본은 ‘대기’. 오른쪽 안내 ‘ |
| BH-candidates-002 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 도구 줄 · 상태 칩 · 칩 클릭 → 그 상태의 후보만 보이고 선택이 풀림, 주소 f= 갱신(대기는 주소에서 생략) |
| BH-candidates-003 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 상태 · 연결 결재 문서 단계 변화(자동) → DA가 닫으면 반려 · 기존 표준어 안내, 연결 문서 결재 중이면 ‘신청 전환’, 완료면 ‘등록 완료’, 연결 |
| BH-candidates-004 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 머리 · 필터 상태(자동) → 대기: ‘n건’, 그 밖: ‘{전체}건 중 n건’ + ‘같은 이름은 한 행으로 묶어 발생 위치를 표시합니다’ + 필터 칩 ‘상 |
| BH-candidates-005 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 머리 · 빈 상태 · 필터 칩 × 또는 [모두 지우기] 클릭 → 기본 큐(대기)로 돌아가고 눌린 칩에 포커스 |
| BH-candidates-006 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 행 · 목록 표시(자동) → 유형 · 이름 · 제안 약어(없으면 —) · 발생 수 · 최초 요청자 · 상태 배지(+ 연결 신청번호 링크) · 유사 표준어(없 |
| BH-candidates-007 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 행 · 상세 패널 · 연결 신청번호 링크 · [결재 보기] 클릭 → approvals.html?doc={신청번호} 로 이동 |
| BH-candidates-008 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 · ‘대기’ 필터로 열기(자동) → 첫 후보가 자동 선택되어 상세 패널이 열림. 다른 필터에서는 행을 골라야 열림 |
| BH-candidates-009 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 행 · 행 클릭 · Enter → 그 후보가 선택되고 상세 패널 표시, 주소 sel= 갱신, 행에 포커스 |
| BH-candidates-010 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 · 빈 상태 · 대기 큐가 비었고 다른 후보는 있을 때 → ‘대기 중인 후보를 모두 처리했습니다’ · ‘새 후보가 등록되면 알림으로 알려 드립니다.’ |
| BH-candidates-011 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 · 빈 상태 · 등록된 후보가 하나도 없을 때 → ‘아직 등록된 후보가 없습니다’ · ‘모델 · 표준 맞추기에서 사전에 없는 단어 · 용어를 후보로 올리면  |
| BH-candidates-012 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 · 빈 상태 · 대기 밖 필터에 후보가 없을 때 → ‘‘{상태}’ 후보가 없습니다’ + [모두 지우기] |
| BH-candidates-013 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 선택한 후보가 없을 때 → 제목 ‘후보를 고르세요’, 유형 · 상태 배지 숨김, 본문 · 하단 비움 |
| BH-candidates-014 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 머리 · 후보 선택 → ‘{유형} 후보’ · 상태 배지 · 이름 · ‘제안 약어 {약어}’ 또는 ‘제안 약어 없음 — 전환할 때 정합니다’ |
| BH-candidates-015 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 머리 · 닫기(×, ‘상세 닫기 — 후보는 그대로’) 클릭 → 패널이 닫히고 선택 해제(주소 일치), 포커스는 그 행으로 |
| BH-candidates-016 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 본문 · 같은 이름을 다른 신청이 이미 추가 신청 중 → 배너 ‘이미 {신청번호}에서 같은 이름을 신청 중입니다. 새 신청 대신 이 신청에 연결하세 |
| BH-candidates-017 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 본문 · 유사 표준어가 있는 후보 → 경고 배너 ‘비슷한 표준어가 있습니다: {이름} {약어} ({구분}). 같은 뜻이면 기존 단어를 쓰도록 안내하 |
| BH-candidates-018 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 본문 · DA가 닫은(반려 · 기존 표준어 안내) 후보 → 배너 ‘{처리} — {사유}’ |
| BH-candidates-019 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 발생 위치 · 후보 선택 → ‘발생 위치 n’ 표(위치 · 속성 · 등록자). 열 수 있는 모델 영역이면 ‘{영역} › {엔터티}’ 링크 → mod |
| BH-candidates-020 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 본문 · 후보 선택 → ‘처리 결과는 요청자 {이름 · 이름}에게 앱 알림으로 갑니다’ |
| BH-candidates-021 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · cand.decide 없는 사용자가 후보 선택 → 처리 버튼 없이 ‘후보 처리는 DA만 할 수 있습니다 — 내가 등록한 후보의 처리 결과는 |
| BH-candidates-022 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · 임시 비밀번호 상태의 DA가 후보 선택 → [반려] · [{종류} 신청으로 전환]이 흐려지고(aria-disabled) ‘임시 비밀번호를  |
| BH-candidates-023 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · DA가 대기 아닌 후보 선택 → 상태 배지 + 연결 신청이 있으면 [결재 보기], DA가 닫은 후보면 [다시 열기] |
| BH-candidates-024 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘다시 열기’ 클릭 → 반려 · 안내 처리가 지워지고 후보가 ‘대기’로 돌아감 |
| BH-candidates-025 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · DA가 대기 후보 선택 → [반려] · (유사 표준어 있을 때)[기존 표준어 사용 안내] · (같은 이름 신청 중일 때)[{신청번호}에 연 |
| BH-candidates-026 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘{유형} 신청으로 전환’ 클릭 → dictionary.html?cand={후보 ID} 로 이동 — 후보 내용으로 채운 등록 양식(도 |
| BH-candidates-027 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘{신청번호}에 연결’ 클릭 → 후보가 그 신청에 연결되어 상태가 신청을 따르고, 요청자에게 알림, 토스트 ‘{이름} 후보를 {신청번 |
| BH-candidates-028 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 반려 창 · 버튼 ‘반려’ 클릭 → 창 ‘후보 반려 · {이름}’ — ‘발생 위치 n곳의 요청자 {이름}에게 앱 알림이 갑니다. 해당 속성은 미준수로 남습니 |
| BH-candidates-029 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 반려 창 · 반려 사유가 비었거나 공백뿐 → [반려] 흐리게 + ‘사유를 입력해야 합니다’ |
| BH-candidates-030 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 후보 반려 창 · 사유 입력 후 [반려] 클릭 → 후보가 ‘반려’로 닫히고 요청자 알림 · 감사 로그 기록, 토스트 ‘{이름}: 반려 — 요청자 n명에게 알림’ |
| BH-candidates-031 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 기존 표준어 사용 안내 창 · 버튼 ‘기존 표준어 사용 안내’ 클릭 → 창이 열리고 ‘안내할 표준’에 유사 표준어, 안내 문구 ‘‘{이름}’ 대신 같은 뜻의 {구 |
| BH-candidates-032 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 기존 표준어 사용 안내 창 · 안내 문구를 비움 → [안내하고 후보 닫기] 흐리게 + ‘사유를 입력해야 합니다’ |
| BH-candidates-033 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 기존 표준어 사용 안내 창 · 버튼 ‘안내하고 후보 닫기’ 클릭 → 후보가 ‘기존 표준어 안내’로 닫히고 요청자 알림 · 감사 로그, 토스트 ‘{이름}: 기존 표 |
| BH-candidates-034 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 반려 · 안내 창 · 버튼 ‘취소’ 또는 Esc → 처리하지 않고 창이 닫히며 연 버튼으로 포커스 |
| BH-candidates-035 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 처리 버튼 · 다른 탭에서 사용자가 바뀐 뒤 연결 · 반려 · 안내 → 처리하지 않고 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 {이름}) — 새로고침한 뒤 |
| BH-candidates-036 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 주소 · 주소 ?c={후보 ID}(알림 링크) 또는 ?sel={후보 ID} 로 열기 → c= 는 그 후보의 상태 필터로 열고 선택, sel= 은 지금 필터에 있으 |
| BH-candidates-038 | BH | P3 | P3:후보 큐 · 공표 | 테스트 없음 | 목록 · 상세 · 반려 창 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 후보 이름 · 약어 · 발생 위치(영역 · 엔터티 · 속성) · |
| BH-datatypes-001 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 머리 · 화면 열기 · 변경 뒤(자동) → 요약 배지 ‘타입 규칙 v{n} · 표준 {사용 중 표준 수} · 추가 {사용 중 추가 수}’ |
| BH-datatypes-002 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 머리 · 버튼 · type.add 가진 사용자가 열기 → [타입 등록] 보임, [타입 추가 요청] 숨김 |
| BH-datatypes-003 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 머리 · 버튼 · type.request만 가진 사용자가 열기 → [타입 추가 요청] 보임, [타입 등록] 숨김 |
| BH-datatypes-004 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 머리 · 탭 · type.request · type.add 둘 다 없는 사용자가 열기 → [타입 추가 요청] 버튼과 ‘타입 추가 요청’ 탭이 숨겨짐(역할이 없으면 |
| BH-datatypes-005 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 탭 · 탭(논리 타입 · 축약명 · 시스템별 매핑 · 타입 추가 요청 · 변경 이력) 클릭 또는 주소 #types · #map · #reqs · #log → 그  |
| BH-datatypes-006 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 도구 줄 · 검색창 입력(축약명 · 이름 · 물리 타입) → 즉시 걸러짐 |
| BH-datatypes-007 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 도구 줄 · 종류 칩(전체 · 표준 · 추가 · DBMS 전용) 클릭 → 그 종류만 표시 |
| BH-datatypes-008 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 도구 줄 · 상태 칩(사용 · 사용 중지 포함) 클릭 → 기본은 사용 중만, ‘사용 중지 포함’이면 사용 중지 타입도 흐리게 표시 |
| BH-datatypes-009 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 목록 · 목록 표시(자동) → 머리 ‘n개 (전체 m) · 표준 1자 · 추가 2~3자’. 행마다 축약명 · 이름(설명) · 인자 · 종류 배지 · |
| BH-datatypes-010 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 목록 · 조건에 맞는 타입이 없을 때 → ‘조건에 맞는 타입이 없습니다’ |
| BH-datatypes-011 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 논리 타입 · 목록 · 행 클릭 · Enter 또는 주소 ?sel={축약명} → 그 타입이 선택되고 오른쪽 상세 패널이 열림 |
| BH-datatypes-012 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 타입 선택 → 종류 · 상태 배지, ‘{축약명} · {이름}’, 범위 · 등록자 · 날짜, 인자 · 설명 · 등록 사유 · 도메인 예, 시스템별 물 |
| BH-datatypes-013 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 새 축약명으로 옮긴 옛 타입 선택 → 배너 ‘새 축약명 {축약명}(으)로 옮겼습니다 — 이 축약명은 다시 쓰지 않습니다.’ |
| BH-datatypes-014 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 닫기(×) 클릭 → 패널이 닫힘 |
| BH-datatypes-015 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · 고칠 권한이 없는 타입 보기 → [수정] · [새 축약명으로 옮기기] · [사용 중지]/[다시 사용] 흐리게 + 툴팁 ‘표준 타입은 DA만 |
| BH-datatypes-016 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · [수정] 클릭(사용 중 타입) → 수정 창 ‘타입 수정 — {축약명}’이 기존 값으로 열리고 이름 칸에 포커스. 사용 중지 타입은 흐리게 |
| BH-datatypes-017 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · 쓰는 곳이 없는 타입의 [새 축약명으로 옮기기] → 흐리게 + 툴팁 ‘쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다’ |
| BH-datatypes-018 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · 표준 아닌 타입의 [표준으로 올리기] 보기 → type.std 없으면 흐리게 + ‘표준으로 올리기는 DA’, DBMS 전용 타입은 흐리게  |
| BH-datatypes-019 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · 쓰는 곳이 있는 타입의 [사용 중지] → 흐리게 + 툴팁 ‘쓰는 곳(도메인 n · 속성 m)이 있어 사용 중지할 수 없습니다’ |
| BH-datatypes-020 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 상세 패널 · 하단 · 사용 중지 타입의 [다시 사용] → 사용 중지 타입에 [사용 중지] 대신 보임. 옮긴 축약명이면 흐리게 + ‘옮긴 축약명은 다시 쓰지 않습 |
| BH-datatypes-021 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · [타입 등록] 클릭 또는 주소 ?add=1(&sys=&phys=&where=) → 창 ‘타입 등록’ · ‘결재 없이 바로 반영됩니다. 사유는 변 |
| BH-datatypes-022 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 수정 창 · 수정으로 열기 → 종류 · 적용 범위는 바꿀 수 없음(흐리게), 물리 타입은 저장값 또는 기본 규칙으로 채움 |
| BH-datatypes-023 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 종류 변경 → DBMS 전용이면 ‘대상 DBMS *’ 칸이 나타나고 범위는 기관 공통. 축약명 최대 길이(표준 1 · 그 밖 3)와 도움말 ‘표 |
| BH-datatypes-024 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 물리 타입 · 종류 · 대상 DBMS · 범위 · 인자 변경 → 물리 타입 칸이 필요한 DBMS로 바뀜 — DBMS 전용: 그 DBMS, 시스템 |
| BH-datatypes-025 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 축약명 · 축약명 입력 → 영문 대문자 · 숫자 밖의 글자는 지워지고 소문자는 대문자로 바뀜 |
| BH-datatypes-026 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 축약명이 비었음 → ⛔ ‘축약명을 입력하세요’ |
| BH-datatypes-027 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 축약명에 숫자 → ⛔ ‘숫자는 쓸 수 없습니다 — 도메인 이름의 길이 숫자와 섞입니다’ |
| BH-datatypes-028 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 축약명에 영문 대문자 밖의 글자 → ⛔ ‘영문 대문자만 씁니다’ |
| BH-datatypes-029 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 표준 축약명이 1자가 아님 → ⛔ ‘표준 축약명은 영문 대문자 1자입니다’ |
| BH-datatypes-030 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 추가 · DBMS 전용 축약명이 2~3자가 아님 → ⛔ ‘추가 · DBMS 전용 축약명은 영문 대문자 2~3자입니다( |
| BH-datatypes-031 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 · 옮기기 창 · 축약명 검사 · 이미 있는 축약명(사용 중지 포함) → ⛔ ‘‘{축약명}’는 이미 있습니다 — {이름}(사용 중지) · {시스템} 전 |
| BH-datatypes-032 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 수정 창 · 검사 · 쓰는 곳이 있는 타입의 축약명을 바꿈 → ⛔ ‘쓰는 곳이 있는 축약명은 바꾸지 않습니다 — [새 축약명으로 옮기기]를 쓰세요’ |
| BH-datatypes-033 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 수정 창 · 검사 · 쓰는 곳이 있는 타입의 인자를 바꿈 → ⛔ ‘쓰는 곳이 있으면 인자를 바꿀 수 없습니다 — 도메인 이름의 길이 해석이 달라집니다’ |
| BH-datatypes-034 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 논리 타입 이름이 비었음 → ⛔ ‘논리 타입 이름을 입력하세요’ |
| BH-datatypes-035 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 사용 중인 다른 타입과 같은 이름 → ⛔ ‘같은 이름의 타입이 있습니다’ |
| BH-datatypes-036 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 변경 사유가 비었음 → ⛔ ‘변경 사유를 입력하세요’ |
| BH-datatypes-037 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 물리 타입 형식이 틀림 → ⛔ ‘{DBMS}: 형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)’, 길이 없는  |
| BH-datatypes-038 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 같은 물리 타입을 다른 사용 중 타입이 이미 씀 → ⚠ ‘{DBMS} {타입}는 이미 {축약명}({이름})가 씁니다 — 기존 타입을 쓰 |
| BH-datatypes-039 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 필요한 DBMS 물리 타입 칸이 비었음 → ⚠ ‘{DBMS · DBMS} 물리 타입이 비어 ‘매핑 없음’으로 남습니다’(저장은 가능,  |
| BH-datatypes-040 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 검사 · 문제가 없을 때 → ‘✓ 저장할 수 있습니다’ |
| BH-datatypes-041 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 차단 문제가 있는 채 [저장] → 저장하지 않고 토스트 ‘저장하지 않았습니다 — {첫 문제}’ |
| BH-datatypes-042 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · [저장] 첫 클릭(문제 없음) → 영향 배너 ‘저장하면(고치면) 바로 반영됩니다 — 타입 규칙 버전 v{n} → v{n+1} · 시스템 매핑 n |
| BH-datatypes-043 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 버튼 ‘확인하고 저장’ 클릭 → 타입이 바로 반영되고 규칙 버전 +1, 감사 로그 기록, 창 닫힘 · 새 타입 선택, 토스트 ‘{축약명} {이름 |
| BH-datatypes-044 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 수정 창 · 공통 · 표준 타입의 물리 타입을 바꿔 저장 → 아직 기본값인 시스템 매핑의 첫 규칙도 새 물리 타입으로 바뀜(시스템별 매핑 탭에 보임) |
| BH-datatypes-045 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 등록 창 · 요청에서 · 요청을 [등록하기]로 연 창에서 저장 → 요청 상태가 ‘등록 · {축약명}’으로 바뀌고 처리자 기록, 요청자에게 알림 ‘타입 추가  |
| BH-datatypes-046 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 모든 창 · 버튼 ‘취소’ 또는 Esc → 저장하지 않고 창이 닫히며 연 버튼으로 포커스 |
| BH-datatypes-047 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 새 축약명으로 옮기기 · 표준으로 올리기 창 · [새 축약명으로 옮기기] · [표준으로 올리기] 클릭 → 창 제목 ‘새 축약명으로 옮기기 — {축약명}’ / ‘표 |
| BH-datatypes-048 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 새 축약명으로 옮기기 창 · 새 축약명 · 사유 입력 → 축약명 대문자 정리, ‘바뀌는 도메인 이름 n’ 목록(옛 이름 → 새 이름, 없으면 ‘바뀌는 도메인이 없 |
| BH-datatypes-049 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 새 축약명으로 옮기기 창 · 검사 · 새 이름이 이미 있는 도메인과 같음 → ⛔ ‘도메인 {이름}이 이미 있습니다 — 다른 축약명을 고르세요’ |
| BH-datatypes-050 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 새 축약명으로 옮기기 창 · 차단 문제가 있는 채 실행 → 진행하지 않고 토스트 ‘진행하지 않았습니다 — {첫 문제}’ |
| BH-datatypes-051 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 새 축약명으로 옮기기 창 · [옮기기] · [표준으로 올리기] 실행 → 새 축약명 타입을 만들고(정의 · 시스템 매핑 복사, 올리기면 표준 · 기관 공통) 옛 타 |
| BH-datatypes-052 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 사용 중지 · 다시 사용 창 · [사용 중지] · [다시 사용] 클릭 → 창 ‘사용 중지 — {축약명}’ · ‘… 쓰는 곳이 없습니다. 사용 중지하면 도메인 신청 |
| BH-datatypes-053 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 사용 중지 · 다시 사용 창 · 사유 없이 [저장] → 저장하지 않고 사유 칸 aria-invalid, 토스트 ‘변경 사유를 입력하세요’ |
| BH-datatypes-054 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 사용 중지 창 · 창을 연 사이 쓰는 곳이 생긴 뒤 [저장] → 사용 중지하지 않고 창 닫힘, 토스트 ‘그사이 쓰는 곳이 생겨 사용 중지하지 않았습니다’ |
| BH-datatypes-055 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 사용 중지 · 다시 사용 창 · 사유 입력 후 [저장] → 상태가 바뀌고 규칙 버전 +1 · 감사 로그, 토스트 ‘{축약명} 사용 중지했습니다’ / ‘{축약명}  |
| BH-datatypes-056 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 도구 줄 · 시스템 선택 변경 또는 주소 ?sys={시스템} → 그 시스템의 매핑 표와 ‘{DB} · {DBMS} 기본 규칙에서 시작’ 문구로  |
| BH-datatypes-057 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 도구 줄 · 저장하지 않은 변경이 있는 채 다른 시스템 선택 → 확인 창 ‘저장하지 않은 매핑’ · ‘이 시스템에 저장하지 않은 매핑 변경이 있 |
| BH-datatypes-058 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 그 시스템의 type.map이 없는 사용자가 보기 → 배너 ‘보기만 할 수 있습니다 — 매핑 수정은 {시스템}을(를) 담당 시스템으로 맡은 DA |
| BH-datatypes-059 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 표 · 화면 표시(자동) → 그 시스템이 대상인 타입마다 축약명 · 이름(인자) · 종류 · ‘길이 범위 → 물리 타입’ 규칙(길이 없는 타입은 |
| BH-datatypes-060 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 표 · 범위 시작 · 끝 · 물리 타입 칸 변경 → 작업본에 반영되고 바뀐 행 왼쪽 표시 + 점검 칸에 ‘· 저장 안 함’, 저장 버튼 ‘저장  |
| BH-datatypes-061 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 표 · 버튼 ‘범위 추가’ · ‘물리 타입 넣기’ · 범위 빼기(×) 클릭 → 이전 범위 다음 구간으로 새 행이 추가되어 물리 타입 칸에 포커스 |
| BH-datatypes-062 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 물리 타입 칸이 비었음 → ⛔ ‘물리 타입을 입력하세요’ |
| BH-datatypes-063 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 물리 타입 형식이 틀림 · 길이 없는 타입에 괄호 → ⛔ ‘형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)’  |
| BH-datatypes-064 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 길이 없는 타입에 규칙이 2개 이상 → ⛔ ‘길이가 없는 타입은 규칙을 하나만 둡니다’ |
| BH-datatypes-065 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 시작 값이 0 이상 정수가 아님 · 끝 값이 시작보다 작거나 정수가 아님 → ⛔ ‘{i}번째 범위: 시작 값을 0 이상 정수로 입력하세 |
| BH-datatypes-066 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 범위가 겹치거나 빈 구간이 있음 → ⛔ ‘{i}번째 범위가 끝없음이라 뒤 범위와 겹칩니다’ / ‘{i}~{i+1}번째 범위가 겹칩니다( |
| BH-datatypes-067 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 점검 · 규칙이 없음 · 초 아래 자릿수 상한이 9 미만 → ⚠ ‘매핑 없음 — DDL 전 점검에서 막음’ / ‘⚠ {n}자리 넘으면 상한으로  |
| BH-datatypes-068 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 오류가 있는 규칙이 있을 때(자동) → 표 아래 알림 ‘{축약명} {이름}: {오류} — 고쳐야 저장됩니다’, [저장] 흐리게 |
| BH-datatypes-069 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 도구 줄 · 버튼 ‘되돌리기’ 클릭(변경이 있을 때만 사용 가능) → 저장값으로 돌아가고 토스트 ‘저장하기 전 매핑으로 되돌렸습니다’ |
| BH-datatypes-070 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 도구 줄 · 버튼 ‘이 DBMS 기본값으로’ 클릭 → 작업본이 그 DBMS 기본 규칙으로 바뀌고 토스트 ‘{DBMS} 기본 규칙을 불러왔습니다  |
| BH-datatypes-071 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 도구 줄 · 버튼 ‘저장 (n)’ 클릭 → 그 시스템 매핑이 저장되고 감사 로그(‘{축약명} 전 → 후’), 토스트 ‘{시스템} 매핑 n건을 저 |
| BH-datatypes-072 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 시스템별 매핑 · 저장하지 않은 변경이 있는 채 페이지 떠나기 → 브라우저의 떠나기 확인이 뜸 |
| BH-datatypes-073 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 탭 · DA가 열기 → 탭 배지에 대기 수, 목록 머리 ‘대기 n건 · 전체 m건 — [등록하기]를 누르면 요청 내용으로 채운 등록 창이 열립니다 |
| BH-datatypes-074 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 탭 · 모델러가 열기 → 내 요청만, 머리 ‘내 요청 n건 — 처리는 DA’, 탭 배지 없음, 처리 버튼 없음 |
| BH-datatypes-075 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 탭 · 목록 · 목록 표시(자동) → 요청 · 시각 · 요청자 · 시스템 · 필요한 물리 타입 · 쓰려는 곳 · 이유 · 상태(대기: DA에게 ‘ |
| BH-datatypes-076 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 탭 · 목록 · 대기 요청의 [등록하기] 클릭 → 등록 창이 요청 내용(추가 타입 · 그 시스템 전용 · 그 DBMS 물리 타입 대문자 · ‘{쓰 |
| BH-datatypes-077 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 요청 거절 창 · 대기 요청의 [거절] 클릭 → 창 ‘요청 거절’에 ‘{ID} · {요청자} · {물리 타입} — {이유}’ 요약과 ‘거절 사유 *’, 사유 칸에 |
| BH-datatypes-078 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 요청 거절 창 · 사유 없이 [요청 거절] → 거절하지 않고 사유 칸 aria-invalid, 토스트 ‘거절 사유를 입력하세요’ |
| BH-datatypes-079 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 요청 거절 창 · 사유 입력 후 [요청 거절] → 요청이 ‘거절’(사유 · 처리자 기록)로 바뀌고 요청자 알림 · 감사 로그, 토스트 ‘{ID}를 거절했습니다 — |
| BH-datatypes-080 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · [타입 추가 요청] 클릭 또는 주소 ?req=1(&sys=&where=&phys=) → 창 ‘타입 추가 요청’과 안내(‘DA에게 알림이 갑 |
| BH-datatypes-081 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · 검사 · 요청할 수 있는 담당 시스템이 없음 → 시스템 목록 ‘(담당 시스템 없음)’, ⛔ ‘담당 시스템이 없어 요청할 수 없습니다’ |
| BH-datatypes-082 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · 검사 · 필요한 물리 타입이 비었음 → ⛔ ‘필요한 물리 타입을 입력하세요’ |
| BH-datatypes-083 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · 검사 · 이유가 비었음 → ⛔ ‘이유를 입력하세요’ |
| BH-datatypes-084 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · 검사 · 그 시스템에 이미 매핑된 물리 타입 입력 → ⚠ ‘{시스템}에는 이미 {축약명}({이름})가 {타입}로 매핑돼 있습니다 — 그 타 |
| BH-datatypes-085 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · 차단 문제가 있는 채 [요청 보내기] → 보내지 않고 토스트 ‘보내지 않았습니다 — {첫 문제}’ |
| BH-datatypes-086 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 타입 추가 요청 창 · [요청 보내기] 클릭(문제 없음) → 요청 TR-2026-nnnn(대기)이 만들어지고 type.add 가진 사용자에게 알림, 창이 닫히며  |
| BH-datatypes-087 | BH | P3 | T-P2-401, P3:데이터 타입 화면 | 테스트 없음 | 변경 이력 탭 · 탭 열기 → ‘결재 없이 반영된 변경입니다. 감사 로그에도 같은 내용이 남습니다. 타입 규칙 버전 v{n}’과 변경 목록(작업 · 대상 · 사유 |
| BH-db-catalog-001 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · 주소 열기(system=) → 제목 ‘DB 카탈로그’, 옆 배지 ‘<시스템 이름> · <DBMS>’, 수집 원천 고르기에 그 시스템의 원천(‘<환경> · |
| BH-db-catalog-002 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 화면 · dbcat.view가 없는 계정(역할 없음 · 조회 범위 밖 외주 · 감리)이 열기 → 탭 · 목록 대신 ‘DB 카탈로그를 볼 권한이 없습니다’ 안내와  |
| BH-db-catalog-003 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · 원천 고르기 바꾸기 → 그 원천으로 다시 그리고 미리보기 · 고른 판 · 선택 테이블이 풀림 |
| BH-db-catalog-004 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · [원천 관리] 표시 → dbcat.source가 있으면(Admin) 보이고, 없으면 숨김 |
| BH-db-catalog-005 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · [시스템 홈] 클릭 → system.html?system=<시스템>으로 이동 |
| BH-db-catalog-006 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 탭 · 탭 클릭 · ←/→/Home/End → 수집 · 수집 이력(판 수) · 테이블 · 컬럼 사이를 옮기고 주소 tab=이 바뀜, 열린 패널은 닫힘 |
| BH-db-catalog-007 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 없음 · 그 시스템에 원천이 없을 때 → ‘수집 원천이 없습니다’ 안내. Admin이면 [원천 만들기], 아니면 ‘원천은 Admin이 만듭니다’ |
| BH-db-catalog-008 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 화면 열기 → 원천 요약(환경 · DBMS · 스키마 · 마지막 판)과 3단계 카드(추출 SQL 내려받기 → DBA 실행 · CSV 3개 저장 → 파 |
| BH-db-catalog-009 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · [추출 SQL 내려받기] 클릭 → 그 원천의 DBMS(Oracle · Tibero = ALL_* 뷰 · 구체화 뷰 한 번만, PostgreSQL =  |
| BH-db-catalog-010 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · dbcat.collect가 없는 계정(기관 담당자 · 감리 · 담당 밖 모델러)이 열기 → [추출 SQL 내려받기] · [파일 고르기] · [예시 파 |
| BH-db-catalog-011 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 원천이 수집 중지일 때 → 경고 띠 ‘이 원천은 수집 중지 상태입니다 — 원천 관리에서 다시 사용으로 바꾸세요’, [추출 SQL 내려받기] · [파일 |
| BH-db-catalog-012 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · [파일 고르기] → CSV 여러 개 고르기 → 바이트를 엄격한 UTF-8로 풀고, 안 되면 엄격한 CP949로 풀어 미리보기를 그림(저장하지 않음). |
| BH-db-catalog-014 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 미리보기 · 파일을 읽은 뒤 → ‘미리보기 — 아직 저장하지 않았습니다’, 파일 이름 · 크기, 테이블 · 컬럼 · 제약 수, 이전 판 대비 변경 요 |
| BH-db-catalog-015 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 미리보기 · 막는 문제가 있을 때 — 종류를 알 수 없는 파일 · 필수 열 없음 · 같은 종류 둘 · 세 종류 중 빠짐 · 100MB 초과 · 파일  |
| BH-db-catalog-016 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 미리보기 · 경고가 있을 때 — 스키마 밖 행 · 똑같은 행 중복 · 목록에 없는 테이블의 컬럼/제약 · PK 없는 테이블 · 참조 테이블 없는 FK |
| BH-db-catalog-017 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 미리보기 · [판으로 저장] → 확인 창 [판으로 저장] → 실행 직전 권한 · 원천 상태를 다시 확인하고 새 판(CAT-<원천>-<순번>)을 저장, |
| BH-db-catalog-018 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 탭 · 미리보기 · [취소] 클릭 → 미리보기를 지우고 아무것도 저장하지 않음 |
| BH-db-catalog-019 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 이력 탭 · 화면 열기 → 판 목록(판 · 수집 시각 · 수집자 · 방식 · 파일 · 테이블/컬럼/제약 수 · 경고 종 수) 최근 순, ‘판은 저장 뒤 바뀌 |
| BH-db-catalog-020 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 이력 탭 · 판이 없을 때 → ‘아직 수집한 판이 없습니다’ + [수집으로] |
| BH-db-catalog-021 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 이력 탭 · 행의 [테이블 보기] 클릭 → 테이블 · 컬럼 탭으로 옮기고 그 판을 고름 |
| BH-db-catalog-022 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 이력 탭 · 두 판 비교 · 이전 · 이후 판 고르기 → 바로 비교: 테이블 추가 · 삭제, 컬럼 추가 · 삭제 · 변경(타입 · 길이 단위 · 정밀도 ·  |
| BH-db-catalog-023 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 테이블 · 컬럼 탭 · 화면 열기 → 판 고르기(기본 최신, ‘(최신)’ 표시) · 검색 · 필터 칩(전체 · PK 없음 · 코멘트 없음 · 뷰, 칩마다 개수)  |
| BH-db-catalog-024 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 테이블 · 컬럼 탭 · 검색창 입력 → 테이블명 · 테이블 코멘트 · 컬럼명 · 컬럼 코멘트로 걸러지고 주소 q=가 바뀜, 개수 ‘n개 중 m개’ |
| BH-db-catalog-025 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 테이블 · 컬럼 탭 · 필터 칩 클릭 → 조건(PK 없음 = 테이블 종류 중 PK 제약 없음, 코멘트 없음, 뷰 = 뷰 · 구체화 뷰)으로 거르고 주소 f=가 바 |
| BH-db-catalog-026 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 테이블 · 컬럼 탭 · 테이블 행 클릭 · Enter → 오른쪽 패널: 테이블 이름 · 스키마 · 종류 · 코멘트 · 행 수(추정, 통계 일자), 컬럼 표(순서  |
| BH-db-catalog-027 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 테이블 · 컬럼 탭 · 판 고르기 바꾸기 → 그 판의 테이블로 다시 그리고 선택 패널을 닫음, 주소 snap= |
| BH-db-catalog-028 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · [원천 관리] 클릭 → 그 시스템의 원천 표(원천 · 환경 · 스키마 · 상태 · [고치기])와 지금 원천 고치기 폼(환경 고정 · 대상 스키 |
| BH-db-catalog-029 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · [새 원천] → 환경 · 스키마 입력 → [원천 만들기] → 환경은 아직 없는 것만 고를 수 있고 DBMS는 시스템에서 정해짐. 저장하면 원천 |
| BH-db-catalog-030 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · 스키마를 비우거나 DBMS 이름 규칙에 어긋나거나 시스템 스키마(SYS · pg_catalog …)를 넣고 저장 (1회차) → 폼 아래 오류  |
| BH-db-catalog-031 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · 고치기 폼에서 스키마 · 상태 바꿔 [저장] → 저장하고 감사 로그 ‘DB 카탈로그 원천 변경’(이전 → 이후). 중지해도 저장한 판은 그대로 |
| BH-db-catalog-032 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · 모든 환경(운영 · 검증 · 개발)에 원천이 있을 때 새 원천 시도 → ‘이 시스템에는 운영 · 검증 · 개발 원천이 모두 있습니다’ 안내 |
| BH-db-catalog-033 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 하단 · 어느 탭이든 → 안내 한 줄 ‘DB에만 있는 테이블을 모델로 가져오기는 다음 단계(C3)에서, 접속 수집(서버가 직접 조회)은 그 뒤(C4)에 열립니다. |
| BH-db-catalog-034 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 › 미리보기 · 같은 테이블 이름이 대소문자만 다르게 둘(Foo · foo) 들어온 파일 → 둘 다 따로 저장(이름은 원래 철자 그대로), 경고 ‘대소문자만 |
| BH-db-catalog-035 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 › 미리보기 · 테이블 파일에 모르는 열 COLUMN_NAME이 더 있음 / 컬럼 고유 열(COLUMN_ID 등)은 있는데 DATA_TYPE이 없는 파일 → |
| BH-db-catalog-036 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 › 미리보기 · 미리보기가 열린 상태 → 주 버튼은 [판으로 저장] 하나, 3단계 카드의 버튼은 보조 [파일 다시 고르기]로 바뀜 (1회차) |
| BH-db-catalog-037 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 › 미리보기 · 미리보기를 만든 뒤 원천을 바꿈(원천 고르기 · 원천 관리에서 다른 원천 고치기 · 원천 저장) / 파일을 읽는 사이 원천이 바뀜 → 미리보 |
| BH-db-catalog-038 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 수집 › [판으로 저장] · 확인 창을 연 사이 권한이 회수되거나 원천이 수집 중지 · 시스템이 사용 중지됨 → 저장 함수가 다시 보고 막음 — 권한 ‘권한이 바 |
| BH-db-catalog-039 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 화면 전체 · 사용 중지 · 삭제(30일 보관)한 시스템 주소를 설정 권한이 있는 Admin이 열기 → 그 시스템이 그대로 열리지만 경고 띠 ‘사용 중지한 시스템 |
| BH-db-catalog-040 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 화면 전체 · 사용 중지 · 삭제한 시스템 주소를 설정 권한이 없는 계정이 열기 → 공용 규칙대로 볼 수 있는 다른 시스템을 열고 ‘요청한 시스템 … — 지금은  |
| BH-db-catalog-041 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · 화면 열기 · [화면 안내] 누르기 → 머리 오른쪽에 [화면 안내] 버튼, 펼치면 하는 일 · 순서 · 언제 · 참고. 수집 권한이 없으면 ‘보기만 —  |
| BH-db-catalog-042 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 탭 · 탭 줄 보기 → 탭 다섯 개 — 수집 · 수집 이력 · 테이블 · 컬럼 · 모델 비교 · 표준 준수. 주소 tab=match · conform (C2) |
| BH-db-catalog-043 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 탭 열기(판 있음) → 판 고르기(기본 최신) · 기준 모델(확정본 기본 · 작업본) · [결과 내려받기] · [ALTER 초안 내려받기], 요약( |
| BH-db-catalog-044 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 짝 맞추기 · 항목 비교 → 테이블 = 물리 테이블명, 컬럼 = 물리 컬럼명(대소문자 무시). 다른 항목 배지 = 타입 · 길이 · 정밀도 · 소수 |
| BH-db-catalog-045 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 업무 영역 표 → 영역 · 테이블 · 컬럼 · 일치 · 일치율(영역 버전 표시), 마지막 줄 ‘영역 미배정 — DB에만 있는 테이블’(CD_M) ( |
| BH-db-catalog-046 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 필터 칩(전체 · 다름 · 모델에만 · DB에만 · 일치 · 제외) · 찾기 → 컬럼 목록을 거르고 건수 표시, 주소 mf · mq. 맞는 것이 없 |
| BH-db-catalog-047 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · [기준 모델] 작업본으로 바꾸기 / 확정본이 없는 영역 → 작업본 기준으로 다시 계산(주소 basis=work). 확정본 기준에서 확정본이 없는 영 |
| BH-db-catalog-048 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 제외 규칙 줄 → ‘비교 제외 규칙 — 테이블 *_BAK, *_TMP, TMP_*, *_YYYYMMDD · 시스템 컬럼 REG_DT, REGR_ID |
| BH-db-catalog-049 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · [결과 내려받기] → CSV(엑셀용 BOM) neodb-model-db-match-<판>-<conf/work>.csv — 업무 영역 · 테이블 ·  |
| BH-db-catalog-050 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · [ALTER 초안 내려받기] → neodb-alter-<판>.sql(BOM 없음) — 머리(원천 · 판 · 기준 모델 · 실행 전 DBA 검토),  |
| BH-db-catalog-051 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 표준 준수 · 탭 열기(판 있음) → 판 고르기 · [결과 내려받기], 요약(전체 사전 기준(공통 + 기관) % + 표준 n / 판정 n · 그중 공통표준 % ( |
| BH-db-catalog-052 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 표준 준수 · 컬럼 판정 → 표준(용어 영문약어와 같고 타입 · 길이가 도메인과 같음) · 도메인 다름(EMP_M.EMP_NO NUMBER(6) ↔ VARCHAR |
| BH-db-catalog-053 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 표준 준수 · 필터 칩 · 찾기 · [결과 내려받기] → 판정별 칩 + 건수, 찾기(테이블 · 컬럼 · 코멘트), 주소 cf · cq. CSV neodb-db-c |
| BH-db-catalog-054 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 모델 비교 · 표준 준수 · 판이 없는 원천(ERP) → ‘아직 수집한 판이 없습니다 — 판을 저장하면 모델과 비교하고 DB 기준 표준 준수를 진단할 수 있습니다 |
| BH-db-catalog-055 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 원천 관리 패널 · Admin이 비교 제외 규칙(테이블 패턴 · 시스템 컬럼 · 뷰 체크)을 바꿔 [저장] → 규칙을 저장하고 감사 ‘DB 카탈로그 비교 제외 규 |
| BH-ddl-001 | BH | P2 | T-P2-703 | 실행 결과 없음 | 화면 진입 · 그 영역 시스템의 조회 범위가 없는 사용자가 열 때 → error.html?code=403&need=이 시스템 조회 범위&what=<시스템> DDL |
| BH-ddl-002 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 테스트 없음 | 머리 · 화면 열기(?area= · ?snap= · ?ver= · ?src=work) → 경로에 그 영역의 시스템 · 영역 이름, 버전 배지: 확정본이면 ‘vN  |
| BH-ddl-003 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 머리 · 영역 화면 메뉴 · 화면 열기 → ‘모델 · 표준 맞추기 · DDL · 산출물’ 메뉴에서 ‘DDL’ 눌림. 스냅숏이면 모델 · DDL · 산출물 링크에  |
| BH-ddl-004 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 화면 진입 · 작업 버전이 결재 중이고 그 제출본을 볼 수 없는 사용자일 때 → 기본 기준이 확정본이라 확정본 DDL을 보여 주고, 기준 선택에 결재 중 제출 사 |
| BH-ddl-005 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 화면 진입 · ?snap=<결재 중 제출 문서>를 신청자 · 결재 담당자가 아닌 사람이 열 때 → 빈 모델로 그리고 배지 ‘<문서> 결재 중 · 열람 제한’, 위 |
| BH-ddl-006 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 도구줄 · 범위 · 범위 칩 클릭(업무 영역 전체 (N) · 선택한 테이블 (N) · 시스템 전체 (N) · 조회) → 고른 칩이 켜지고 미리보기 · 점검이 다시 |
| BH-ddl-007 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 도구줄 · 범위 · ‘선택한 테이블’ 칩 후 테이블 선택 상자에서 고르기 → 여러 개 선택 상자(물리명, 없으면 논리명)가 나타나고 고른 테이블만 DDL에 나온다 |
| BH-ddl-008 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 출력 전 점검(게이트 B) · ‘시스템 전체’ 범위 → 차단 ‘시스템 전체는 조회용입니다 — 업무 영역별로 출력하세요’, 본문에는 머리 주석만 |
| BH-ddl-009 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 출력 전 점검(게이트 B) · 대상 테이블이 0개(선택한 테이블에서 아무것도 안 고름 등) → 차단 ‘출력할 테이블이 없습니다 — 범위를 고르세요’ |
| BH-ddl-010 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 실행 결과 없음 | SQL 미리보기 · 프리셋 ‘신규 생성 (CREATE)’ → 머리 주석 ‘-- NeoDB · <시스템> / <영역> · <버전 배지> · 신규 생성(CREATE) |
| BH-ddl-011 | BH | P2 | T-P2-703 | 실행 결과 없음 | SQL 미리보기 · CREATE 문 안의 컬럼이 물리명 없음 · 무효이거나 예외일 때 → 물리명 없음 · 무효 컬럼 줄은 경고 색 + ‘-- 오류: 물리명 없음· |
| BH-ddl-012 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 실행 결과 없음 | SQL 미리보기 · 프리셋 ‘변경분 (ALTER)’ 선택 → 선택 버전 직전 확정본(사본이면 그 사본의 직전 버전, 작업본이면 기준 확정본)과 비교 — id로 짝 |
| BH-ddl-013 | BH | P2 | T-P2-703 | 실행 결과 없음 | SQL 미리보기 · ALTER인데 비교할 직전 확정본이 없을 때 → 주석 ‘-- 비교할 vN 확정본 사본이 없어 전체를 CREATE로 냅니다’ 후 전체 CREAT |
| BH-ddl-014 | BH | P2 | T-P2-703 | 실행 결과 없음 | 도구줄 · ‘주석 포함’ 체크(기본 켬) → 켜면 CREATE 뒤 COMMENT ON TABLE <표> IS ‘논리명’, 컬럼마다 COMMENT ON COLUMN |
| BH-ddl-015 | BH | P2 | T-P2-703 | 실행 결과 없음 | 도구줄 · ‘FK 포함’ 체크(기본 켬, CREATE에서만) → 관계마다: FK 판정 정상 → ALTER TABLE … ADD CONSTRAINT <FK 이름>  |
| BH-ddl-016 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검(게이트 B) · 규칙 · 대상 테이블 · 컬럼 점검 → 차단: 테이블 물리명 없음 · 무효(대문자로 시작하는 영문 · 숫자 · _ 아님) ‘<엔터티 |
| BH-ddl-017 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검(게이트 B) · 규칙 · 검수 기준의 물리명 규칙 · 시스템 DB 규칙(이름 길이 · 예약어) → 물리명 항목 규칙 위반을 수준대로 차단 또는 경고 |
| BH-ddl-018 | BH | P5 | T-P2-703, P5:비교 · 부록 | 테스트 없음 | 본문 위 점검 배너 · 점검 결과 → ‘출력 전 점검: 차단 N · 경고 M.’ + 차단 있으면(빨강) ‘차단 항목(물리명·타입 누락 · 이름 중복 · 이름 변경 |
| BH-ddl-019 | BH | P5 | T-P2-703, P5:비교 · 부록 | 테스트 없음 | 출력 전 점검 패널(PN-37) · 화면 열기 · 옵션 변경 → 요약 ‘N테이블 · N관계 · N차단 · N경고’, 표 ‘구분(차단/경고) · 항목 · 고칠 곳’ |
| BH-ddl-020 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검 패널 · 점검 행 · ‘모델에서 열기’ / ‘표준 맞추기’ 클릭 → model.html?area=<영역>&focus=<엔터티>(사본이면 &snap= |
| BH-ddl-021 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검 패널 · 아래 · 차단이 1건 이상일 때 → [복사] · [내려받기 .sql] 흐리게(내려받기 툴팁 ‘차단 항목을 고쳐야 내려받을 수 있습니다’). |
| BH-ddl-022 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검 패널 · 아래 · ‘복사’ 클릭 → 미리보기 SQL 본문(줄 번호 제외)을 클립보드에 넣고 토스트 ‘SQL N줄을 클립보드에 복사했습니다’. 클립보 |
| BH-ddl-023 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 출력 전 점검 패널 · 아래 · ‘내려받기 .sql’ 클릭 → 잠깐 진행 표시 후 ‘<스키마>_<영역>_v<버전>(_REVIEW)(_ALTER).sql’ UTF- |
| BH-ddl-024 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 출력 전 점검 패널 · 아래 · 담당 시스템 밖 모델러가 열 때 → [내려받기 .sql] 흐리게 + 툴팁 ‘담당 시스템의 DDL만 내려받을 수 있습니다’. 미리보 |
| BH-ddl-025 | BH | P2 | T-P2-703 | 실행 결과 없음 | 출력 전 점검 패널 · 아래 · out.export 역할이 없는 계정(조회 전용 · Admin 등)이 열 때 → [내려받기 .sql] 흐리게 + 툴팁 ‘조회 전용 |
| BH-ddl-026 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 모델 트리 · 트리에서 이 영역의 테이블 선택(또는 주소 ?focus=<엔터티>) → 그 테이블의 DDL 첫 줄이 강조되고 가운데로 스크롤. 지금 범위에 없으면  |
| BH-ddl-027 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | SQL 미리보기 · ?snap=<제출 · 확정 문서>로 열 때 → 그 사본의 모델로 DDL을 만들고, 스키마는 제출 당시 스키마를 쓴다. 완료 문서면 공식(확정본 |
| BH-ddl-028 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · DBMS 비교 · ‘DBMS 비교’ 클릭 / 패널의 닫기(×) 클릭 → DBMS 비교 패널이 열리며 출력 전 점검 패널이 닫힘. 닫기를 누르면 점검 패널 |
| BH-ddl-029 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | DBMS 비교 패널 · 판이 있는 시스템에서 열 때 / 판이 없거나 DB 카탈로그 보기 권한이 없을 때 (C2) → 이 업무 영역을 그 판과 비교 — ‘이 영역  |
| BH-ddl-030 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | DBMS 비교 패널 · 아래 · ‘모델 변경분 ALTER(버전 사이)’ 클릭(판 있음) — 버튼 이름 · 안내가 DB가 아닌 모델 버전 사이 변경분임을 밝힘 (C |
| BH-ddl-031 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | DBMS 비교 패널 · 아래 · ‘DB 카탈로그에서 자세히’ 클릭 (C2) → db-catalog.html?system=<시스템>&src=<원천>&tab=matc |
| BH-ddl-032 | BH | P2 | T-P2-703 | 실행 결과 없음 | 화면 진입 · 기준 · ?snap= · ?src= 없이 열기 → 기본 기준 = 그 영역의 최신 확정본(공식). 확정본이 없으면 작업본 미리보기(띠 ‘… 아직 확정 |
| BH-ddl-033 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 도구줄 · 기준 선택 · 선택 상자 ‘기준’ 바꾸기 → 선택지: ‘vN 확정본 (공식)’ · 이전 확정본마다 ‘vK 확정본 (공식) · <문서>’ 또는 ‘vK 확 |
| BH-ddl-034 | BH | P2 | T-P2-703 | 실행 결과 없음 | 본문 위 기준 띠 · 출력 전 점검 패널 아래 · 기준이 작업본(?src=work) → 띠 ‘미리보기 — 승인 전(비공식). 결재를 거치지 않은 작업본의 DDL입 |
| BH-ddl-035 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 본문 위 기준 띠 · 결재 중 제출 사본을 신청자 · 결재 담당자가 열 때(?snap=<결재 중 문서>) → 띠 ‘검토용 — 결재 중인 제출 사본(<문서>). 신 |
| BH-ddl-036 | BH | P2 | T-P2-703 | 실행 결과 없음 | SQL 미리보기 · 출처 주석 · 화면 열기 · 옵션 변경 → 머리 주석 둘째 줄: 확정본 ‘-- 공식 DDL · 기준 vN 확정본 · 결재 <문서> · 스냅숏  |
| BH-ddl-037 | BH | P2 | T-P2-703 | 실행 결과 없음 | SQL 미리보기 · ALTER · 프리셋 ‘변경분 (ALTER)’ — 직전 확정본에 같은 물리명인데 id가 다른 엔터티 · 속성(지우고 다시 추가)이 있을 때 → |
| BH-ddl-038 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 본문 위 기준 띠 · ?snap=<반려 · 회수 문서> → 띠 ‘<반려됨/회수됨> 제출 사본(<문서>) — 공식 DDL이 아닙니다. 미리보기만 할 수 있습니다.’ |
| BH-ddl-039 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 출력 전 점검 패널 · 아래 · ‘내려받기 .sql’ 클릭 — 연 뒤에 사본 상태(회수 · 반려 · 완료)나 내 권한이 바뀌었을 때 → 내려받지 않고 지금 상태로 |
| BH-ddl-040 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 출력 전 점검(게이트 B) · ALTER 이름 변경 · ‘선택한 테이블’ 범위 + 변경분(ALTER) — 고른 테이블의 새 이름이 범위 밖 테이블의 옛 이름이라  |
| BH-ddl-041 | BH | P4 | T-P2-703, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 출력 전 점검(게이트 B) · ALTER 이름 변경 · 맞바꾸기 · 순환 이름 변경에 쓸 임시 이름 <이름>_TMP$1~99가 대상 스키마에서 모두 쓰일 때 →  |
| BH-ddl-042 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | DDL 미리보기 · 출력 전 점검 · 변경분(ALTER) · 작업본 미리보기(?src=work)를 열 때 → 작업본 DDL · 출력 전 점검 · 변경분(ALTER |
| BH-ddl-043 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 작업본 DDL · 모델에 지운 항목이 있을 때 → 지운 엔터티 · 관계(제자리 지움)는 DDL에 나오지 않음 — 관계의 ON DELETE CASCADE · SET |
| BH-ddl-044 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 작업본 DDL · 논리에서 지웠지만 아직 [물리에 반영]하지 않은 엔터티 · 관계 → 모델 물리 보기와 같은 집합으로 남고 주석 ‘-- 논리에서 지움 — 물리에  |
| BH-ddl-045 | BH | P2 | T-P2-703 | 단위 테스트만(E2E 없음) | 변경분 DDL · 지운 항목에서 되살리거나 다시 가져오기로 원래 id가 돌아왔을 때 → id로 짝지어 DROP/CREATE · 재추가 경고 없이 ALTER 또는  |
| BH-dict-grid-001 | BH | P2 | T-P2-204 | 테스트 없음 | 머리 · 화면을 열 때 · 작성 방식을 바꿀 때 → 제목 옆 배지가 ‘기관 사전 · 신규 작성’ / ‘기관 사전 · 기존 항목 고치기’ / ‘기관 사전 · 바구니 |
| BH-dict-grid-002 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 머리 · [사전 바구니] 클릭(dict.request가 없으면 단추가 없음 — B-02) → dictionary.html?basket=1로 이동(바구니 목록이 먼 |
| BH-dict-grid-003 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 위 안내 · 사전 신청 권한이 없는 계정으로 열 때 → ‘조회 전용 — 사전 신청 권한(<권한표 PERMS의 dict.request 이름>)이 없어 내용을 보기만 |
| BH-dict-grid-004 | BH | P2 | T-P2-204 | 테스트 없음 | 위 안내 · 이전에 쓰다 담지 않은 행이 있는 채 다시 열 때(바구니 표 열기 제외) → ‘이전에 쓰던 {n}행을 불러왔습니다 — 자동 저장(이 브라우저 · {이 |
| BH-dict-grid-005 | BH | P2 | T-P2-204 | 테스트 없음 | 위 안내 · [비우기] 클릭 → 작성 중이던 모든 행 · 고치기 목록 · 바구니 표가 처음 상태로 비워지고 안내가 닫힘. ‘이전에 쓰던 행을 비웠습니다’ 알림 + |
| BH-dict-grid-006 | BH | P2 | T-P2-204 | 테스트 없음 | 작성 방식 · [신규 작성] · [기존 항목 고치기] · [바구니 열기] 클릭 → 고른 방식으로 표가 바뀌고 눌림 표시. 고치기 · 바구니 변경 보기로 바뀔 때  |
| BH-dict-grid-007 | BH | P2 | T-P2-204 | 테스트 없음 | 종류 탭 · 탭을 볼 때 → 1 도메인분류 · 2 단어 · 3 도메인 · 4 용어 · 5 엔터티 용어 · 6 코드 · 코드값 순서 번호와 탭마다 빈 행을 뺀 행  |
| BH-dict-grid-008 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 종류 탭 · 탭 클릭(누르는 순간 전환) · ← → 키 → 그 종류의 표로 바뀜. ← →는 순환 이동 후 그 탭에 포커스. 칸을 떠나며 다시 검사해도 첫 클릭이  |
| BH-dict-grid-009 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 종류 탭 · 단어 · 코드 탭을 열 때 → 단어: ‘형식단어는 Y/N만 씁니다 — 분류 연결은 도메인 그룹 · 분류 화면(또는 1번 도메인분류 탭의 연결 형식단어 |
| BH-dict-grid-010 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 신규 작성 표 · 빈 탭을 열 때 → 빈 행 3개가 생김 |
| BH-dict-grid-011 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 신규 작성 표 · [행 추가] · [5행 추가] 클릭 → 끝에 빈 행 1개 / 5개가 붙고 새 첫 행의 첫 입력 칸에 포커스 |
| BH-dict-grid-012 | BH | P2 | T-P2-204 | 테스트 없음 | 신규 작성 표 · [⌨ 단축키] 클릭 → 단축키 안내(Tab · Shift+Tab 칸 이동, Enter 다음 행 첫 칸, 목록 칸 글자로 고르기, Ctrl+Ent |
| BH-dict-grid-013 | BH | P2 | T-P2-204 | 테스트 없음 | 도메인분류 탭 · 표를 볼 때 → 열: 분류명 · 도메인그룹(사용 그룹, 입력해 고르기) · 연결 형식단어(사전 형식단어 + 단어 탭에서 형식단어 Y로 쓰는 단어 |
| BH-dict-grid-014 | BH | P2 | T-P2-204 | 테스트 없음 | 도메인분류 탭 · 같은 이름 분류 · 빈 형식단어 · 형식단어가 아닌 단어 · 그룹 없음 → ‘같은 이름의 분류가 있음’ / ‘연결 형식단어가 비어 있음’ / ‘ |
| BH-dict-grid-015 | BH | P2 | T-P2-204 | 테스트 없음 | 단어 탭 · 표를 볼 때 → 열: 단어명 · 영문약어명 · 영문명 · 형식단어(Y/N) · 이음동의어 · 금칙어(쉼표로 구분) · 적용 범위 · 설명. 단어 검사 |
| BH-dict-grid-016 | BH | P2 | T-P2-204 | 테스트 없음 | 단어 탭 · 형식단어 Y인데 분류 연결이 없을 때 → 경고 ‘형식단어 — 분류 연결은 도메인 그룹 · 분류 화면(또는 도메인분류 탭의 연결 형식단어)에서 합니다’ |
| BH-dict-grid-017 | BH | P2 | T-P2-204 | 테스트 없음 | 도메인 탭 · 표를 볼 때 → 열: 도메인분류(사용 분류 + 작성 중 ‘(작성 중)’ + 바구니 ‘(바구니)’) · 타입(V · C · N · D · T) · 길 |
| BH-dict-grid-018 | BH | P2 | T-P2-204 | 테스트 없음 | 도메인 탭 · 타입 선택 → D · T면 길이 · 소수점이 비워지고 흐려짐, N이 아니면 소수점이 비워지고 흐려짐. 도메인명 · 물리 타입이 바로 다시 계산됨 |
| BH-dict-grid-019 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 표를 볼 때 → 열: 용어명 · 영문약어명(‘용어명에서 자동’) · 도메인(사전 + 작성 중 + 바구니 도메인 목록에서 입력) · 영문명 · 적용 범 |
| BH-dict-grid-020 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 용어명 입력(0.4초 멈춤) → 행 아래 ‘단어 분석’ 칩: 단어 · 약어(작성 중 단어는 ‘· 작성 중’, 승인 전은 ‘· 승인 전’, 약어가 비면 |
| BH-dict-grid-021 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 분석이 끝났을 때(영문약어명) → 사용자가 직접 약어를 쓰기 전까지 영문약어명 칸이 구성 단어 약어 조합으로 따라 채워짐(이미 포커스한 칸도). 직접 |
| BH-dict-grid-022 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 미등록 조각이 있을 때 → ‘미등록 단어: {조각} — 단어 탭에 같이 작성하세요’ 오류 |
| BH-dict-grid-023 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 작성 중인 단어의 약어가 비었을 때 → ‘작성 중인 단어의 영문약어명이 비어 있음: {단어}’ 경고 |
| BH-dict-grid-024 | BH | P3 | T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 용어 · 엔터티 용어 탭 · 영문약어명이 단어 약어 조합과 다를 때 → ‘영문약어명은 단어 약어 조합 {조합}여야 함’ — 검수 기준의 수준(막힘 · 경고 · 끔 |
| BH-dict-grid-025 | BH | P3 | T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 용어 탭 · 끝 단어가 형식단어가 아닐 때 → ‘형식단어로 끝나지 않음(끝 단어 ‘{단어}’)’ — 검수 기준 수준대로(단어 탭의 형식단어 Y 단어는 형식단어로  |
| BH-dict-grid-026 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 도메인이 비어 있고 분석이 끝났을 때 → 끝 단어의 분류에서 가장 많이 쓰는 도메인을 칸의 흐린 예시로 보이고 경고 ‘추천 도메인 {도메인}(끝 단어 |
| BH-dict-grid-027 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · 도메인이 없거나 사전에 없을 때 → ‘도메인이 비어 있음’ / ‘도메인 ‘{도메인}’이 사전에 없음’ 오류(작성 중 · 바구니 도메인은 있는 것으로  |
| BH-dict-grid-028 | BH | P2 | T-P2-204 | 테스트 없음 | 용어 탭 · [＋ 단어 탭에 추가] 클릭 → 단어 탭의 빈 행(없으면 새 행)에 그 조각이 단어명으로 들어가고 ‘단어 탭에 ‘{단어}’ 행을 추가했습니다 — 영문 |
| BH-dict-grid-029 | BH | P2 | T-P2-204 | 테스트 없음 | 엔터티 용어 탭 · 표를 볼 때 · 엔터티명 입력 → 열: 엔터티명 · 물리명(자동 — 앞 단어 약어 + 끝 엔터티 분류어 접미) · 적용 범위 · 설명. 분석  |
| BH-dict-grid-030 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 탭 · 표를 볼 때 → 열: 코드명(한글) · 영문 코드명 · 도메인(코드 · 여부 · 구분 도메인 목록 — 사전 · 작성 중 · 바구니) · 적용 범위(공 |
| BH-dict-grid-031 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 탭 · 적용 범위를 공통으로 바꿀 때 → 대상 시스템이 비워지고 흐려짐 |
| BH-dict-grid-032 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 탭 · 신규 코드의 도메인이 비었거나 목록에 없을 때 → ‘도메인이 비어 있음’ / ‘도메인 ‘{도메인}’이 사전에 없음 — 코드 · 여부 · 구분 도메인을 |
| BH-dict-grid-033 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 탭 · 시스템 코드인데 대상 시스템이 없을 때 → ‘시스템 코드인데 대상 시스템이 없음’ 오류 |
| BH-dict-grid-034 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 탭 · 코드값에 이름 · 값이 빈 줄이 있을 때 → 코드 행에 ‘이름이 빈 코드값: {값들}’ / ‘값이 빈 코드값이 있음’ 오류 |
| BH-dict-grid-035 | BH | P2 | T-P2-204 | 테스트 없음 | 표 공통 · 목록 칸(입력해 고르기)에 목록에 없는 값을 두고 칸을 떠날 때 → 값은 그대로 두고 칸이 오류로 ‘선택할 수 없는 값 ‘{값}’ — 목록에서 고르세 |
| BH-dict-grid-036 | BH | P3 | T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 표 공통 · 영문약어명 · 영문 코드명 칸을 떠날 때 → 검수 기준이 소문자를 허용하지 않으면 대문자로 바뀜 |
| BH-dict-grid-037 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 표 공통 · 칸을 바꿀 때마다 → 그 행을 사전 화면과 같은 항목 검사로 다시 판정(같은 화면에 쓴 다른 행 · 바구니의 새 분류 · 도메인을 함께 아는 값으로  |
| BH-dict-grid-038 | BH | P2 | T-P2-204 | 테스트 없음 | 표 키보드 · Tab · Shift+Tab → 흐린 칸을 건너뛰며 다음 · 이전 칸으로 이동하고 값을 선택 |
| BH-dict-grid-039 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 표 키보드 · Enter → 다음 행의 같은 열(이 행에서 Tab을 시작한 열)로 이동. 마지막 행이면 신규 작성에서는 새 행을 만들고 그 칸으로. 목록 칸에 친 |
| BH-dict-grid-040 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 표 키보드 · Ctrl+Enter → 신규 작성에서 현재 행 아래에 빈 행을 넣고 첫 칸 포커스(고치기 · 조회 전용에서는 아무 일 없음) |
| BH-dict-grid-041 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 표 키보드 · 빈 행에서 Delete(빈 칸 · 목록 칸) → 신규 작성에서 행이 2개 이상이면 그 빈 행을 지우고 같은 열 칸으로 포커스 |
| BH-dict-grid-042 | BH | P2 | T-P2-204 | 테스트 없음 | 표 키보드 · 목록(선택) 칸에서 글자 한 개 → 그 글자로 시작하는 값으로 바로 바뀜(타입 C · V · N · D · T, 형식단어 Y · N) |
| BH-dict-grid-043 | BH | P2 | T-P2-204 | 테스트 없음 | 행 번호 칸 · 클릭 · Enter · Space → 그 행을 선택 표시(다시 누르면 해제). 코드 탭이면 그 코드의 값이 아래 표에 보임 |
| BH-dict-grid-044 | BH | P2 | T-P2-204 | 테스트 없음 | 행 번호 칸 · Delete · Backspace → 빈 행이면 지우고 다음 번호 칸으로 포커스, 내용이 있으면 ‘내용이 있는 행은 행 끝의 삭제 버튼으로 지우세 |
| BH-dict-grid-045 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 행 작업 · [행 복제] 클릭 → 바로 아래에 같은 값의 새 행(코드값 포함)이 생기고 첫 칸 포커스 |
| BH-dict-grid-046 | BH | P2 | T-P2-204 | 테스트 없음 | 행 작업 · [행 삭제] 클릭 → 행이 지워짐(마지막 행이면 빈 행 하나가 남음). 내용이 있던 행이면 ‘{n}행을 지웠습니다’(바구니 표의 바구니 행이면 ‘ — |
| BH-dict-grid-047 | BH | P2 | T-P2-204 | 테스트 없음 | 행 작업 · 담긴 행 → 행이 잠겨 칸이 흐려지고 상태 ‘담김’, 작업 칸에 [다시 고치기] |
| BH-dict-grid-048 | BH | P2 | T-P2-204 | 테스트 없음 | 행 작업 · [다시 고치기] 클릭 → 같은 항목을 바구니에서 빼고(단어 변경이면 연쇄 용어 행도 정리) 행 잠금을 풂. ‘바구니에서 뺐습니다 — 고친 뒤 다시 담 |
| BH-dict-grid-049 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 붙여넣기 · 탭 · 줄바꿈이 있는 글을 칸에 붙여 넣기 → 그 칸부터 오른쪽 · 아래로 채움(자동 칸 · 담긴 행은 건너뛰고, 행이 모자라면 신규 작성에서 새 행 |
| BH-dict-grid-050 | BH | P2 | T-P2-204 | 테스트 없음 | 붙여넣기 · 목록 칸에 붙인 값 → 형식단어는 y · 예 · o · 형식 · true · 1 → Y, n · 아니오 · x · false · 0 → N, 타입은  |
| BH-dict-grid-051 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 붙여넣기 · 표의 마지막 열을 넘는 값이 있을 때 → 넘친 값은 넣지 않고 안내에 ‘범위를 넘친 {n}칸(‘…’) — 표의 마지막 열을 넘어 넣지 않았습니다’ |
| BH-dict-grid-052 | BH | P2 | T-P2-204 | 테스트 없음 | 붙여넣기 · 고치기 표에서 행이 모자랄 때 → 남는 줄은 넣지 않고 ‘고칠 행이 모자라 넣지 못한 {n}행(‘…’) — 고칠 항목을 먼저 추가하세요’ |
| BH-dict-grid-053 | BH | P2 | T-P2-204 | 테스트 없음 | 붙여넣기 안내 · 문제가 있을 때 / 없을 때 → 문제가 있으면 노란 안내, 없으면 파란 안내. 오류 칸이 있을 때만 [첫 오류로]가 보임 |
| BH-dict-grid-054 | BH | P2 | T-P2-204 | 테스트 없음 | 붙여넣기 안내 · [첫 오류로] 클릭 → 붙인 탭으로 돌아가 붙인 범위의 첫 오류 칸(없으면 표의 첫 오류 칸)으로 스크롤 · 포커스. 오류 칸이 없으면 ‘오류  |
| BH-dict-grid-055 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 붙여넣기 안내 · [붙여넣기 되돌리기] 클릭 → 붙이기 전 상태로 한 번에 되돌리고 안내를 닫음. ‘붙여넣기를 되돌렸습니다’ |
| BH-dict-grid-056 | BH | P2 | T-P2-204 | 테스트 없음 | 붙여넣기 안내 · [× 닫기] 클릭 → 안내만 닫히고 붙인 내용은 그대로 |
| BH-dict-grid-057 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · 코드 탭을 열 때 → 아래에 코드값 표가 보이고 포커스(또는 번호 칸으로 고른)된 코드 행의 값을 보여 줌(처음은 첫 행). 제목 ‘코드값 — {코 |
| BH-dict-grid-058 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · 코드 행이 하나도 없을 때 → ‘위 표에서 코드 행을 고르면 그 코드의 값을 여기서 씁니다’, [값 추가] 흐림 |
| BH-dict-grid-059 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · 값 · 이름 · 순서 · 사용 입력 → 줄마다 바로 검사: ‘값이 비어 있음’, ‘값 {v} 중복’, ‘도메인 {도메인} 길이 {n}자와 다름({m |
| BH-dict-grid-060 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · [값 추가] · 값 행 [삭제] 클릭 → 빈 값 줄이 끝에 붙고 그 값 칸 포커스 / 그 줄이 지워짐(마지막 줄이면 빈 줄 하나 남음). 위 표의  |
| BH-dict-grid-061 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · Tab · Enter · Ctrl+Enter · 빈 줄 Delete · 선택 칸 글자 → 위 표와 같은 규칙으로 이동 · 줄 추가 · 빈 줄 삭제, |
| BH-dict-grid-062 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · ‘01⇥문서’ 같은 줄들을 붙여 넣기 → 그 칸부터 값 · 이름 · 순서 · 사용을 채우고(줄이 모자라면 추가) 값의 앞자리 0은 그대로 보존, 사 |
| BH-dict-grid-063 | BH | P3 | T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드값 표 · 담긴 코드 행 또는 조회 전용일 때 → 값 표가 잠겨 칸이 흐려지고 [값 추가] · 삭제 버튼이 없음 |
| BH-dict-grid-064 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 기존 항목 고치기 · 고치기 방식을 열 때 → 행 추가 막대 대신 찾기 칸(‘이름 · 영문약어명 · 초성 찾기’) · 종류(전체 · 단어 · 용어 · 엔터티 용어 |
| BH-dict-grid-065 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 찾기 입력 · 종류 선택 → 초성 · 여러 단어 · 띄어쓰기 무시 · 짧은 말은 앞부분으로 이름 · 영문약어명을 찾음. 고칠 수 있는 항목( |
| BH-dict-grid-066 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 결과가 50건을 넘을 때 / 없을 때 → 앞 50건만 보이고 ‘{n}건 중 앞 50건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 |
| BH-dict-grid-067 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 결과 행 체크 → [고칠 항목 추가 ({n})]에 고른 수가 보이고, 0이면 흐려짐 |
| BH-dict-grid-068 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 기존 항목 고치기 · [고칠 항목 추가] 클릭 → 고른 항목이 고칠 행으로 들어가고(이미 있는 건 건너뜀) 그 종류 탭으로 이동. ‘{n}건을 고칠 행으로 넣었습 |
| BH-dict-grid-069 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 고칠 행이 없을 때 · 도메인분류 탭 → ‘위에서 검색해 고칠 {종류}를 고르고 [고칠 항목 추가]를 누르세요. 사전 화면의 여러 항목 선택 |
| BH-dict-grid-070 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 기존 항목 고치기 · 고칠 행을 볼 때 · 칸을 바꿀 때 → 열은 종류별 편집 칸(사전 변경 폼과 같음, 코드값은 ‘아래 표’ 개수). 원래 값과 다른 칸은 파란 |
| BH-dict-grid-071 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 고친 값을 검사할 때 → 바뀐 칸(이름을 바꾸면 약어도)에 해당하는 문제만 보이고, 그 항목 자신의 이름 · 동의어와 겹치는 것은 문제로 보 |
| BH-dict-grid-072 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 단어의 이름 · 영문약어명을 바꿀 때 → 행 아래 ‘이 단어를 쓰는 용어 {n}건도 함께 바뀝니다 — 같은 신청에 자동으로 들어갑니다’와 용 |
| BH-dict-grid-073 | BH | P2 | T-P2-204 | 테스트 없음 | 기존 항목 고치기 · 고칠 행의 [× 목록에서 빼기] 클릭 → 그 행이 고치기 목록에서 빠짐 |
| BH-dict-grid-074 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 주소 · ?ids={ID들}로 열기(사전 화면의 여러 항목 선택) → 고치기 방식으로 그 항목들이 고칠 행으로 들어가고 첫 항목 종류 탭이 열림. 고칠 수 없는  |
| BH-dict-grid-075 | BH | P2 | T-P2-204 | 테스트 없음 | 주소 · ?mode=new · ?mode=edit · ?tab={종류}로 열기 → 그 작성 방식 · 종류 탭으로 열림 |
| BH-dict-grid-076 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 아래 막대 · 행 상태가 바뀔 때 → ‘정상 {n} · 경고 {n} · 오류 {n} · 담김 {n}’(담김은 있을 때만, 고치기는 ‘변경 행 · ’, 바구니 표는 |
| BH-dict-grid-077 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 아래 막대 · 담을 행 수 → 버튼 글자 ‘정상 행 바구니에 담기 ({n})’ / ‘변경 행 바구니에 담기 ({n})’ / ‘바구니에 반영 ({n})’(n = 정 |
| BH-dict-grid-078 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 아래 막대 · [정상 행 · 변경 행 바구니에 담기] 클릭 → 6종 전체에서 정상 · 경고 행만 바구니에 담고(신규는 단어 → 분류 → 도메인 → 용어 → 코드  |
| BH-dict-grid-079 | BH | P2 | T-P2-204 | 테스트 없음 | 아래 막대 · 담을 행이 없는데 담기 실행 → ‘담을 행이 없습니다 — 오류 {n}행을 먼저 고치세요’ 또는 ‘담을 행이 없습니다’ 알림 |
| BH-dict-grid-080 | BH | P2 | T-P2-204 | 테스트 없음 | 아래 막대 · [모두 지우기] 클릭 → 신규 작성이면 모든 탭의 작성 행, 고치기면 고치기 목록을 비움. ‘작성 중인 행을 모두 지웠습니다’ / ‘고치기 목록을  |
| BH-dict-grid-081 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 표 · [바구니 열기] 클릭 · ?mode=basket으로 열기 → 바구니의 신규 항목과 이 화면에서 고칠 수 있는 변경 항목을 표로 엶. 안내 ‘바구니  |
| BH-dict-grid-082 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 표 · [추가 항목 {n}] · [변경 항목 {n}] 클릭 → 신규 행 표 / 변경 행 표로 바뀜(추가 항목이 없으면 변경 항목이 처음). 변경 보기에서  |
| BH-dict-grid-083 | BH | P2 | T-P2-204 | 테스트 없음 | 바구니 표 · [다시 불러오기] 클릭 → 반영하지 않은 표의 고침을 버리고 바구니를 다시 읽음. ‘바구니를 다시 불러왔습니다 — 반영하지 않은 표의 고침은 버렸습 |
| BH-dict-grid-084 | BH | P2 | T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 표 · [바구니에 반영] 클릭 → 고친 행은 바구니 항목을 바꾸고, 지우거나 비우거나 바뀐 칸이 없어진 행은 바구니에서 빼고, 오류 행은 바구니 원래 내용 |
| BH-dict-grid-085 | BH | P2 | T-P2-204 | 테스트 없음 | 신규 작성 표 · 바구니에 담긴 새 분류 · 도메인이 있을 때(바구니 표가 아닐 때) → 도메인분류 · 도메인 목록에 ‘(바구니)’로 보이고 도메인 · 용어 검사 |
| BH-dict-history-001 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 화면을 열 때 → 제목 옆 배지에 ‘현재 제정 {n}차 · {시각} 공표’ |
| BH-dict-history-002 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 공표 권한이 있는 계정으로 열 때 → [공표 (미공표 {n}건)]이 보이고, 누르면 dictionary.html#publish로 이동해 공표 창이 열림 |
| BH-dict-history-003 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 공표 권한이 없는 계정으로 열 때 → [공표] 버튼이 숨겨짐 |
| BH-dict-history-004 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 미공표 변경이 0건일 때 [공표] 클릭 → [공표 (미공표 0건)]이 흐리게(aria-disabled) 보이고, 눌러도 이동하지 않고 ‘직전 공표 이후  |
| BH-dict-history-005 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 영구 삭제 권한 또는 감사 로그 보기 권한이 있을 때 → [영구 삭제 로그] 버튼이 보임 |
| BH-dict-history-006 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · 두 권한이 모두 없을 때 → [영구 삭제 로그] 버튼이 숨겨짐 |
| BH-dict-history-007 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 로그 · [영구 삭제 로그] 클릭 → 목록이 영구 삭제 로그로 바뀜: ‘영구 삭제 로그 {n}건 · 수행자·사유·근거 결재 — 항목과 개별 이력은 지워 |
| BH-dict-history-008 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 로그 · [변경 내역으로] 클릭 → 지금 조건의 변경 내역 목록으로 돌아감 |
| BH-dict-history-009 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 머리 · [내려받기 ({n}건)] 클릭 → 지금 필터 결과를 CSV 파일(BOM 포함 · 엑셀에서 열림) ‘표준사전_변경내역_{기간}_{n}건.csv’로 내려받는 |
| BH-dict-history-010 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 도구 막대 · 검색어 입력 → 항목 · 항목 ID · 신청번호 · 처리자를 칸별로 찾아 바로 목록이 바뀜. 검색칸에서 Esc면 검색어를 지움 |
| BH-dict-history-011 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 도구 막대 · 종류 칩(전체 · 추가 · 변경 · 사용 중지 · 공표) 클릭 → 그 변경 구분을 포함하는 행만 보이고 칩이 켜짐 |
| BH-dict-history-012 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 도구 막대 · 기간 선택 → 기본 ‘최근 30일’. ‘최근 7일’ · ‘최근 30일’은 오늘 기준, ‘직전 공표 이후’는 아직 공표되지 않은 변경만, ‘전체 기간 |
| BH-dict-history-013 | BH | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 도구 막대 · 화면 열기 → [기준 시각 비교 (W2)] 자리 표시 버튼은 보이지 않는다(W2에서 진입점과 함께 추가) |
| BH-dict-history-014 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 결과 줄 · 목록이 바뀔 때 → ‘{n}건’(조건이 있으면 ‘{기간 안 건수}건 중 {n}건’) · 기간 이름 · ‘최근 순’ · 조건 칩 · ‘이력은 추가만 되 |
| BH-dict-history-015 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 결과 줄 · 조건 칩 × · [모두 지우기] 클릭 → × 는 그 조건(검색 · 종류)만 지우고, [모두 지우기]는 검색 · 종류를 지우고 기간을 ‘최근 30일’로 |
| BH-dict-history-016 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 주소 · 조건을 바꿀 때 / 그 주소로 열 때 → 검색어(q) · 종류(a) · 기간(per — 30일이면 생략, 전체는 all)이 주소에 남아 같은 목록으로 열 |
| BH-dict-history-017 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 변경 목록 · 목록을 볼 때 → 행마다 반영 시각 · 항목(+ 항목 ID · 사용처 수) · 종류 · 변경 배지(공표는 보라, 사용 중지는 회색, 그 밖은 초록) |
| BH-dict-history-018 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 변경 목록 · 변경 내역이 아예 없을 때 → ‘아직 변경 내역이 없습니다’ · ‘사전 신청이 최종 승인되면 항목별로 쌓입니다.’ |
| BH-dict-history-019 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 변경 목록 · 검색 · 종류 조건에 맞는 행이 없을 때 → ‘필터에 맞는 변경이 없습니다’ + [모두 지우기] |
| BH-dict-history-020 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 변경 목록 · 조건 없이 기간 안에 변경이 없을 때 → ‘{기간} 변경이 없습니다’ + [전체 기간 보기](기간을 ‘전체 기간’으로) |
| BH-dict-history-021 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 테스트 없음 | 주소 · ?pub={차수} 또는 #pub-{차수}로 열기(감사 로그 등에서) → 기간이 ‘전체 기간’으로 열리고 그 공표 행이 강조 · 가운데로 스크롤 · 포커스 |
| BH-dict-history-022 | BH | P3 | T-P2-205, P3:후보 큐 · 공표 | 실행 결과 없음 | 목록 · 영구 삭제 로그 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 항목 이름 · 종류 · 필드별 전후 값 · 처리자 · 삭제 항목  |
| BH-dictionary-001 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 머리 · 화면을 열 때 → 제목 옆 배지에 ‘공통표준 {n}차({판}) · 기관 사전 제정 {n}차 ({월/일} 공표)’가 보임 |
| BH-dictionary-002 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 머리 · 공표 권한이 있는 계정으로 열 때 → [공표] 버튼이 보임 |
| BH-dictionary-003 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 머리 · 공표 권한이 없는 계정으로 열 때 → [공표] 버튼이 숨겨짐 |
| BH-dictionary-004 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · [공표] 클릭 → ‘제정 {n+1}차 공표’ 창이 열리고 직전 공표 이후 승인된 항목을 항목 단위(같은 항목 여러 번 변경은 1개)로 추가 · 변경  |
| BH-dictionary-005 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · 직전 공표 이후 승인된 변경이 없을 때 [공표] 클릭 → 창의 [공표]가 흐려지고 ‘직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다’가 표시됨 |
| BH-dictionary-006 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · 공표 사유가 비어 있을 때 → 창의 [공표]가 흐려지고 ‘사유를 입력해야 합니다’가 표시됨(공백만 입력도 빈 값) |
| BH-dictionary-007 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · 사유를 쓰고 [공표] 클릭 → 기관 사전 차수가 n+1이 되고, 대상 변경 기록과 항목의 제정차수가 n+1로 바뀌며, 변경 내역 맨 위에 ‘제정 {n |
| BH-dictionary-008 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · 창을 연 뒤 다른 DA가 먼저 공표한 상태에서 [공표] 클릭 → 공표하지 않고 ‘그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요’ 오 |
| BH-dictionary-009 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · 창을 연 뒤 새 승인이 반영되어 대상이 바뀐 상태에서 [공표] 클릭 → 공표하지 않고 ‘확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약 |
| BH-dictionary-010 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 공표 창 · [취소] 클릭 또는 Esc → 창이 닫히고 아무것도 바뀌지 않음, 포커스는 연 버튼으로 |
| BH-dictionary-011 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 머리 · 주소 #publish로 열기(변경 내역의 [공표]에서) → 공표 권한이 있으면 공표 창이 자동으로 열리고 주소의 #publish는 지워짐(새로 고쳐도 다 |
| BH-dictionary-012 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 공표 · 신청 · 영구 삭제 · 다른 탭에서 사용자가 바뀐 뒤 [공표] · [신청하기] · [영구 삭제] 실행 → 처리하지 않고 ‘다른 탭에서 사용자가 바뀌었습니 |
| BH-dictionary-013 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 내려받기 메뉴 · [내려받기] 클릭 → 메뉴가 열리고 흐리지 않은 첫 항목에 포커스. 다시 누르거나 바깥 클릭이면 닫힘, Esc면 닫히고 [내려받기]로 포커스.  |
| BH-dictionary-014 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 내려받기 메뉴 · 메뉴를 열 때(현재 검색 결과 항목 설명) → ‘편집용 엑셀 — 현재 검색 결과’ 아래에 ‘기관 {n}건(공통 {m}건은 참고 시트) · 숨김  |
| BH-dictionary-015 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 내려받기 메뉴 · 현재 결과에 기관 항목이 없을 때 → ‘편집용 엑셀 — 현재 검색 결과’가 흐려지고 ‘이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준 |
| BH-dictionary-016 | BH | P3 | T-P2-103, T-P2-204, P3:사전 엑셀 일괄 | 테스트 없음 | 내려받기 메뉴 · ‘편집용 엑셀 — 현재 검색 결과’ 클릭 → 현재 결과의 기관 항목(ID:버전)으로 서버에 기준본이 기록되고 ‘KDA표준사전_검색결과_{날짜-시 |
| BH-dictionary-017 | BH | P3 | T-P2-103, T-P2-204, P3:사전 엑셀 일괄 | 테스트 없음 | 내려받기 메뉴 · ‘편집용 엑셀 — 기관 사전 전체’ 클릭 → 기관 사전 전체로 기준본이 기록되고 ‘KDA표준사전_전체_{날짜-시각}_기준.xlsx — 기관 {n |
| BH-dictionary-018 | BH | P3 | T-P2-103, T-P2-204, P3:사전 엑셀 일괄 | 테스트 없음 | 내려받기 메뉴 · ‘빈 양식’ 클릭 → 기준본 기록 없이 ‘빈양식_표준사전_양식v2.xlsx — 안내·단어·도메인·용어·코드·목록 시트’ 알림 |
| BH-dictionary-019 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 내려받기 메뉴 · 주소 #download로 열기 → 내려받기 메뉴가 자동으로 열리고 주소의 #download는 지워짐 |
| BH-dictionary-020 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 머리 · 더 보기 · [⋯ 더 보기] 클릭 → 메뉴에 ‘사전 엑셀 일괄’(excel-import.html) · ‘변경 내역’(dict-history.html) · |
| BH-dictionary-021 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 머리 · [바구니 · 신청] 클릭 → 상세 패널이 닫히고 바구니 · 신청하기 패널(PN-12)이 열림. 바구니에 항목이 있고 변경 폼이 열려 있지 않으면 바구니  |
| BH-dictionary-022 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 머리 · 바구니에 항목이 있을 때 → [바구니 · 신청] 버튼에 담긴 건수 배지가 보이고, 없으면 배지가 숨겨짐 |
| BH-dictionary-023 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 · 검색어 입력 → 입력할 때마다 목록 · 건수가 바로 바뀌고 전체 보기 · 선택 항목은 풀림. 이름 · 영문약어 · 영문명 · 설명 · 이음동의어 · 금칙 |
| BH-dictionary-024 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 결과 목록 · 이름이 아닌 칸으로 찾았을 때 → 이름 옆에 맞은 곳 배지(약어 · 영문·설명 · 동의어: {값} · 금칙어: {값} · 과거명: {값} ·  |
| BH-dictionary-025 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 검색 결과 목록 · 금칙어로 찾았을 때 → 그 표준이 목록 맨 위로 오고 ‘‘{금칙어}’ 대신 이 표준을 쓰세요’가 빨간 글씨로 보임 |
| BH-dictionary-026 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 · 2글자 이하(초성 · 띄어쓰기 없음) 입력 → 이름 · 약어의 앞부분 일치로만 찾고 결과 줄에 ‘— 2글자 이하는 앞부분 일치로 찾습니다’ |
| BH-dictionary-027 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 · 초성만 입력(예: ㅅㅊㅁ) → 이름의 초성으로 찾고 결과 줄에 ‘‘{검색어}’ 검색 (초성)’ |
| BH-dictionary-028 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 검색 결과 목록 · 검색어가 있을 때 정렬 → 금칙어로 맞은 항목 → 이름 · 약어 정확 일치 → 앞부분 일치 → 포함 순, 같은 순위면 이름이 짧은 것 먼저 |
| BH-dictionary-029 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 결과 줄 · 검색 결과가 1,000건 이상일 때 → ‘· 1,000건 이상 — 검색어를 더 입력하세요’ |
| BH-dictionary-030 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 결과 줄 · 결과가 500건을 넘을 때 → 앞 500행만 그리고 ‘· 앞 500건만 표시 — 검색어나 종류 · 필터로 좁히세요’, 화면 낭독용 건수는 ‘{n}건, |
| BH-dictionary-031 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 결과 줄 · 검색어 · 종류 · 필터 조건이 모두 없을 때 → 기관 사전 최근 변경 8건만 변경일 순으로 보이고 ‘검색어가 없어 기관 사전 최근 변경을 보여 줍니 |
| BH-dictionary-032 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 결과 줄 · [전체 보기] 클릭 → 전체 사전이 보이고 결과 줄에 ‘전체 사전(원본 폐기 · V0 삭제 보관 제외)’, 주소에 all=1 |
| BH-dictionary-033 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 검색 결과 목록 · 검색어 없이 목록을 볼 때 → V0 삭제 보관 항목은 목록에 나오지 않고, 검색어를 넣으면 나옴 |
| BH-dictionary-034 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 · [ⓘ 검색 도움말] 클릭 → ‘이름 · 영문약어 · 영문명 · 이음동의어 · 금칙어 · 과거 이름 · 초성(ㅅㅊㅁ)으로 찾습니다. 2글자 이하는 앞부분  |
| BH-dictionary-035 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 · 목록 · 검색칸에서 ↓ / Enter, 목록 행에서 ↑ ↓ / Enter → 검색칸 ↓는 첫 행으로 포커스, Enter(한글 조합 중 아님)는 첫 행 상 |
| BH-dictionary-036 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 종류 칩 · 전체 · 단어 · 용어 · 도메인 · 코드 클릭 → 그 종류만 보이고 칩에 종류별 전체 건수, 누른 칩은 눌림 상태(aria-pressed)로 포커스 |
| BH-dictionary-037 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 필터 팝오버 · [필터] 클릭 → 상세 필터 창이 열리고 첫 칸에 포커스. 다시 누르기 · 바깥 클릭 · 창 밖으로 포커스 이동 · Esc · [닫기]로 닫힘(E |
| BH-dictionary-038 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 필터 팝오버 · 출처 칩(공통 · 기관) 클릭 → 누른 출처를 켜고 끔. 둘 다 끄려 하면 그대로 켜 두고 ‘출처는 하나 이상 골라야 합니다’ 알림 |
| BH-dictionary-039 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · 상태 칩(신청 중 · 내 신청 중 · 보완 필요 · 사용 중지 · 안 씀(모델에서)) 클릭 → 하나만 고를 수 있고 다시 누르면 해제. ‘신청 중 |
| BH-dictionary-040 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · 도메인 그룹 선택 → 도메인 그룹 · 분류 화면의 그룹 목록에서 고르고 그 그룹 항목만 보임 |
| BH-dictionary-041 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · 적용 범위 선택 → ‘{시스템} 전용 + 기관 공통’은 그 시스템 전용과 기관 공통 항목, ‘시스템 전용만’은 시스템 전용 항목만(코드는 적용 범 |
| BH-dictionary-042 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · 변경일 선택(최근 7일 · 최근 30일) → 오늘 기준 그 기간 안에 바뀐 항목만 보임 |
| BH-dictionary-043 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · 길이 선택(10 이하 · 11~100 · 101 이상) → 도메인 / 형식의 숫자(길이)가 그 구간인 항목만 보임 |
| BH-dictionary-044 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 필터 팝오버 · 도메인 연결 선택(연결됨 · 연결 없음·사전에 없음) → 용어만 대상으로, 도메인이 사전에 있는 용어 / 없는 용어만 보임 |
| BH-dictionary-045 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · ‘원본 폐기 포함’ 체크 → 공통표준 원문에서 폐기된 항목도 보임(기본은 숨김) |
| BH-dictionary-046 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · [필터 초기화] 클릭 → 출처 · 상태 · 그룹 · 적용 범위 · 변경일 · 길이 · 도메인 연결 · 원본 폐기 조건이 모두 처음으로 돌아가고(검 |
| BH-dictionary-047 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 결과 줄 · 조건이 적용되어 있을 때 → 결과 줄에 ‘검색: …’ · ‘출처: …’ · ‘상태: …’ · ‘도메인그룹: …’ 등 조건 칩과 [모두 지우기]. 칩의 |
| BH-dictionary-048 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 결과 줄 · 목록이 바뀔 때 → ‘{n}건’과 상황 문구(최근 변경 · 검색 · 전체 사전 · 필터 결과)가 보이고, 화면 낭독기에 건수만 알림 |
| BH-dictionary-049 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 결과 목록 · 맞는 항목이 없을 때 → ‘‘{검색어}’에 맞는 표준이 없습니다’ · ‘필터를 지우고 다시 찾거나, 없으면 등록 신청하세요.’ + [‘{검색어 |
| BH-dictionary-050 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 검색 결과 목록 · 빈 결과의 [‘{검색어}’ 등록 신청] 클릭 → 상세가 닫히고 바구니 · 신청 패널이 열리며 용어 폼의 용어명에 검색어가 채워짐 |
| BH-dictionary-051 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 결과 목록 · 빈 결과의 [모두 지우기] 클릭 → 검색어 · 종류 · 모든 필터를 지우고 전체 사전을 보여 줌 |
| BH-dictionary-052 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 주소 · 검색 조건 · 선택 항목을 바꿀 때 / 그 주소로 열 때 → 검색어 · 종류 · 출처 · 상태 · 그룹 · 변경일 · 길이 · 도메인 연결 · 적용 범위 |
| BH-dictionary-053 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 저장한 검색 · [저장한 검색] 클릭 → 내 저장 검색 목록(이름 · ‘{n}개 조건’ · [링크] · [지우기])과 이름 칸 · [저장]이 보임. 지금 조건이  |
| BH-dictionary-054 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 저장한 검색 · 이름을 쓰고 [저장] 클릭 → 지금 조건이 목록 맨 위에 저장되고(이름이 비면 ‘{검색어 또는 검색} · {시각}’) 사용자별 최대 20개만 남음 |
| BH-dictionary-055 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 저장한 검색 · 저장한 검색 이름 클릭 → 그 조건으로 목록이 바뀌고 메뉴가 닫히며 선택 항목은 풀림 |
| BH-dictionary-056 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 저장한 검색 · [링크] 클릭 → 그 조건이 담긴 주소를 클립보드에 복사하고 ‘검색 링크를 복사했습니다 — 같은 조건으로 열립니다’ 알림 |
| BH-dictionary-057 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 저장한 검색 · [지우기] 클릭 → 그 저장 검색이 목록에서 빠짐 |
| BH-dictionary-058 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 검색 결과 목록 · 목록을 볼 때(행 표시) → 행마다 상태 배지(유효 · 신청 중 · 보완 필요 · V0 삭제 보관 · 사용 중지, 진행 중 신청이 걸리면 ‘신 |
| BH-dictionary-059 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 결과 목록 · 행 클릭(체크 칸 제외) → 그 항목 상세 패널(PN-11)이 열리고 바구니 패널은 닫히며 행이 선택 표시 · 포커스, 주소에 sel |
| BH-dictionary-060 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 주소 · ?sel={항목 ID}로 열기(전역 검색 Ctrl+K 등) → 그 항목 상세가 바로 열림(지금 목록에 없는 항목이어도). 목록에 없는 ID나 기호가 든  |
| BH-dictionary-061 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 검색 결과 목록 · 행 체크 칸 → 기관 · 승인된(버전 있음) · 진행 중 신청 없음 · 삭제 보관 아님인 항목만 고를 수 있고, 나머지는 흐리게 + 이유(‘공 |
| BH-dictionary-062 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 검색 결과 목록 · 머리 체크 칸 클릭 → 화면에 그린 행(앞 500건) 중 고를 수 있는 것만 모두 고르거나 해제. 일부만 골랐으면 중간 상태, 고를 행이 없으 |
| BH-dictionary-063 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 일괄 처리 막대 · 하나 이상 골랐을 때 → 막대가 보이고 ‘{n}건 선택’(필터로 숨은 고른 항목이 있으면 ‘(필터로 숨은 {m}건 포함)’)과 ‘기관 항목만  |
| BH-dictionary-064 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 일괄 처리 막대 · 그린 행을 모두 골랐는데 필터 결과가 더 많을 때 → [필터에 맞는 전체 {n}건 고르기]가 보이고, 누르면 필터에 맞는 고를 수 있는 항목을 |
| BH-dictionary-065 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · [선택 해제] 클릭 → 고른 항목이 모두 풀리고 막대가 사라짐 |
| BH-dictionary-066 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · [표에서 고치기] 클릭 → 직접 등록 화면 dict-grid.html?mode=edit&ids={고른 ID들}로 이동 |
| BH-dictionary-067 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 일괄 처리 막대 · [변경 담기] 클릭 → 1건이면 그 항목 변경 폼이 열리고, 여러 건이면 dict-grid.html?mode=edit&ids={고른 ID들}로 |
| BH-dictionary-068 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · [같은 값 일괄 변경…] 클릭(공통 칸 없음) → 고른 종류에 공통 편집 칸이 없으면 ‘고른 항목에 공통으로 바꿀 수 있는 칸이 없습니다 —  |
| BH-dictionary-069 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 같은 값 일괄 변경 창 · [같은 값 일괄 변경…] 클릭 → 창이 열리고 ‘{n}건 · {종류들} — 공통 칸만 고를 수 있습니다’, 바꿀 칸은 고른 종류의 공통 |
| BH-dictionary-070 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 같은 값 일괄 변경 창 · 바꿀 칸 · 방식 · 값 · 찾을 글자 입력 → 방식은 이 값으로 바꾸기 · 앞에 붙이기 · 뒤에 붙이기 · 찾아 바꾸기(이때만 ‘찾을 |
| BH-dictionary-071 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 같은 값 일괄 변경 창 · 담을 행이 없을 때 → [바구니에 담기]가 흐려지고 ‘바뀌는 항목이 없습니다’(미리보기에도 ‘바뀌는 항목이 없습니다’) 또는 ‘모든 행 |
| BH-dictionary-072 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 같은 값 일괄 변경 창 · [바구니에 담기] 클릭 → 바뀌는 항목이 변경 행으로 담기거나 이미 담긴 변경 행에 칸이 합쳐지고, 사용 중지 · 삭제로 담긴 항목은  |
| BH-dictionary-073 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 같은 값 일괄 변경 창 · [취소] 클릭 또는 Esc → 창이 닫히고 바구니는 그대로 |
| BH-dictionary-074 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 일괄 처리 막대 · [사용 중지 담기] 클릭 → 고른 항목 중 ‘유효’ 상태만 사용 중지 행으로 담기고 선택이 풀리며 바구니 패널이 열림. ‘사용 중지 {n}건을 |
| BH-dictionary-075 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · [삭제 담기] 클릭 → 고른 항목 중 담을 수 있는 것만 삭제 행으로 담기고(FB-4: 용어는 모델에서 써도 담김, 단어 · 도메인은 쓰는 용 |
| BH-dictionary-076 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · 고른 항목에 참조가 남은 단어 · 도메인 · 코드가 있을 때 → [삭제 담기]에 ‘참조가 남은 단어 · 도메인 · 코드 {n}건은 삭제할 수  |
| BH-dictionary-077 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 일괄 처리 막대 · 사전 신청 권한이 없을 때 → [표에서 고치기] · [변경 담기] · [같은 값 일괄 변경…] · [사용 중지 담기] · [삭제 담기]와 머리 |
| BH-dictionary-078 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 · 항목을 열 때(머리) → 출처 배지(공통 · 기관), 종류 · 상태 배지, 이름, ‘영문약어 · 영문명 · {ID}’, [× 닫기](‘상세 닫기 — |
| BH-dictionary-079 | BH | P3 | T-P2-103, T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 상세 패널 · 공통 항목이 기관 검수 기준의 막는 규칙에 걸릴 때 → 머리에 ‘기관 기준 예외’ 배지, 마우스를 올리면 걸린 규칙 문구 |
| BH-dictionary-080 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 · 공통 항목을 열 때 → ‘공통 표준 — 조회 전용입니다. 기관에서 바꿀 수 없습니다.’ 안내 |
| BH-dictionary-081 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 · 항목을 열 때(속성) → 영문약어명 · 도메인 / 형식 · 허용 값(있을 때) · 이음동의어 · 금칙어 · 과거 이름(있을 때) · 설명 · 항목  |
| BH-dictionary-082 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 · 행정표준코드를 열 때 → ‘행정표준코드 · 소관기관 · 제정’ 안내와 연결 용어 링크(그 용어로 검색), [원문 보기](std-common.html |
| BH-dictionary-083 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 실행 결과 없음 | 상세 패널 · 코드를 열 때 → ‘코드값 {n}’(원문 일부면 ‘원문 일부’ 배지)과 적용 범위 · 대상 시스템 · 코드 타입, 값 · 이름 · 순서 · 상태(사 |
| BH-dictionary-084 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 탭 · 이력 · 연관 · 사용처 · 진행 중 신청 탭 클릭 / ← → Home End → 탭마다 건수, 누른 탭의 내용이 보임(처음은 이력) |
| BH-dictionary-085 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 이력 탭 · 이력 탭을 볼 때 → 버전 · 처리 구분 · 시각, 처리자 · 신청번호 링크(approvals.html?doc=) · 사유, 칸 · 이전 · 이후 표 |
| BH-dictionary-086 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 이력 탭 · 버전의 [이 버전 엑셀] 클릭 → ‘{이름}_{버전}.xlsx — 그 버전의 값’ 알림 |
| BH-dictionary-087 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 실행 결과 없음 | 연관 탭 · 연관 탭을 볼 때 → 단어 → 그 단어를 쓰는 용어, 도메인 → 그 도메인의 용어, 코드 → 같은 도메인의 코드 용어, 용어 → 구성 단어 · 도메인 |
| BH-dictionary-088 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 실행 결과 없음 | 연관 탭 · 연관 항목 이름 클릭 → 그 항목 상세로 바뀜 |
| BH-dictionary-089 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 연관 탭 · 용어의 도메인이 사전에 없을 때 → ‘같은 이름의 도메인 후보: {후보 링크}’ 또는 ‘없음 — 도메인부터 신청하세요’ |
| BH-dictionary-090 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 연관 탭 · [재진단] 클릭 → 연관 항목을 다시 판정하고 ‘재진단했습니다 — 연관 {n}건 중 재검토 {m}건’ 알림 후 연관 탭을 다시 보여 줌 |
| BH-dictionary-091 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 사용처 탭 · 사용처 탭을 볼 때 → 저장된 작업 모델에서 이 항목을 쓰는 위치(모델 › 엔터티 링크 model.html?area&focus)와 컬럼을 최대 8곳 |
| BH-dictionary-092 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 진행 중 신청 탭 · 진행 중 신청이 있는 항목 → ‘{신청번호} 진행 중 — 같은 항목의 새 신청은 막힙니다(MD-10). 신청 내용은 누구나 읽을 수 있습니다 |
| BH-dictionary-093 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 상세 패널 하단 · 사전 신청 권한이 없는 계정(삭제 보관 아닌 항목) → 버튼 없이 ‘조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 |
| BH-dictionary-094 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 상세 패널 하단 · 공통 항목 → ‘공통 표준은 신청할 수 없습니다’ + [복사해서 신규] |
| BH-dictionary-095 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 상세 패널 하단 · 진행 중 신청이 있는 기관 항목 → ‘{신청번호} 진행 중이라 새 신청 불가’ + [복사해서 신규] |
| BH-dictionary-096 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 하단 · 진행 중 신청이 없는 기관 항목 → [삭제 담기] · [복사해서 신규] · [사용 중지 담기](유효 상태일 때만) · [변경 담기] |
| BH-dictionary-097 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 상세 패널 하단 · 참조가 남은 기관 단어 · 도메인 · 코드 → [삭제 담기]가 흐려지고 이유: 단어 · 도메인은 ‘{용어 n개 · 도메인 n개 · 코드 n개} |
| BH-dictionary-098 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 하단 · [사용 중지 담기] · [삭제 담기] 클릭 → 그 항목을 사용 중지 / 삭제 행으로 바구니에 담고(사용 중이면 삭제는 빠짐) 바구니 패널을 열 |
| BH-dictionary-099 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 상세 패널 하단 · [복사해서 신규] 클릭 → 바구니 패널의 같은 종류 폼(용어 · 단어 · 엔터티 용어 · 코드 · 도메인)에 이 항목 값이 채워지고 분석이 돌 |
| BH-dictionary-100 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 하단 · V0 삭제 보관 항목을 영구 삭제 권한으로 열 때 → ‘V0 삭제 보관 — 복원 없음’ + [영구 삭제] |
| BH-dictionary-101 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 상세 패널 하단 · V0 삭제 보관 항목을 영구 삭제 권한 없이 열 때 → 버튼 없이 ‘V0 삭제 보관 — 영구 삭제는 DA만’(권한표 dict.purge = D |
| BH-dictionary-102 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 · 참조가 남은 단어 · 도메인 · 코드의 [영구 삭제] 클릭 → 확인 상자 없이 ‘‘{이름}’은 아직 {모델 n곳 · 용어 n개 …}에서 참조 중이라 |
| BH-dictionary-103 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 · 참조 없는 항목의 [영구 삭제] 클릭 → 상세 위에 ‘영구 삭제 — 되돌릴 수 없습니다. 항목과 개별 이력이 지워지고, 결재 기록과 삭제 로그만 남 |
| BH-dictionary-104 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 · 확인 상자의 [영구 삭제] 클릭 → 항목이 사전에서 지워지고 영구 삭제 로그(시각 · ID · 이름 · 종류 · 수행자 · 사유 · 근거 문서)와  |
| BH-dictionary-105 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 변경 폼 · 상세의 [변경 담기] 클릭 → 바구니 패널에 변경 폼이 열림: ‘{이름} {종류} · {ID} · V{n}’ · ‘바꾸고 싶은 칸만 고치세요 — 바뀐 |
| BH-dictionary-106 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 칸 값을 바꿀 때 → 지금 값과 다른 칸은 테두리로 강조되고 아래 ‘바뀐 칸 {n}개’ / ‘바뀐 칸 없음’ |
| BH-dictionary-107 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 이름 칸을 바꿀 때 → 같은 종류에 같은 이름이 있으면 ‘‘{새 이름}’은 이미 있습니다’, 도메인이면 도메인명 규칙 위반 문구. 아니면 ‘‘{지금  |
| BH-dictionary-108 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 단어의 영문약어명을 바꿀 때 → 그 단어를 쓰는 용어가 있으면 ‘이 단어를 쓰는 용어 {n}건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: {이 |
| BH-dictionary-109 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 변경 폼 · 물리 타입 · 도메인을 바꿀 때 → 사용처가 있으면 ‘사용처 {n}곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토’ |
| BH-dictionary-110 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 형식단어를 바꿀 때 → Y면 ‘형식단어가 되면 도메인분류와 연결할 수 있습니다(도메인 그룹 · 분류 화면)’, N이면 ‘형식단어를 해제하면 이 단어로 |
| BH-dictionary-111 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 바꾼 칸 없이 [바구니에 반영] 클릭 → ‘바뀐 칸이 없습니다’ 알림, 담지 않음 |
| BH-dictionary-112 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 변경 폼 · 코드값에 같은 값이 둘 이상일 때 [바구니에 반영] → ‘코드값 중복: {값들}’ 오류 알림, 담지 않음 |
| BH-dictionary-113 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · 같은 항목이 바구니에 사용 중지 · 삭제로 담겨 있을 때 [바구니에 반영] → ‘‘{이름}’은 이미 바구니에 {사용 중지로/삭제로} 있습니다 — 먼저 |
| BH-dictionary-114 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · [바구니에 반영] 클릭 → 바뀐 칸만 전후 값으로 변경 행에 담기고(같은 항목 변경 행이 있으면 바꿔 씀) 단어 이름 · 약어 변경이면 그 단어를 쓰 |
| BH-dictionary-115 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 변경 폼 · [닫기] 클릭 → 변경 폼이 닫히고 이전에 보던 종류의 입력 폼으로 돌아감(담지 않음) |
| BH-dictionary-116 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · 패널을 열 때(머리) → ‘바구니 · 신청하기’ 제목, [× 닫기](‘바구니 닫기 — 담은 항목은 그대로’), 저장 상태 ‘자동 저장됨  |
| BH-dictionary-117 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · 종류 칩(단어 · 도메인 · 용어 · 엔터티 용어 · 코드 · 코드값) 클릭 → 그 종류의 입력 폼으로 바뀜(처음은 용어) |
| BH-dictionary-118 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · ‘새 항목 적용 범위’ 선택 → 기관 공통 또는 시스템을 골라 새로 담는 단어 · 용어 · 엔터티 용어 · 도메인의 적용 범위가 됨. ‘ |
| BH-dictionary-119 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · ?basket=1로 열거나 머리 [바구니 · 신청]으로 열 때 바구니에 항목이 있으면 → 종류 칩 · 입력 폼이 접히고 ‘바구니 {n}’ |
| BH-dictionary-120 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · ?req=domain으로 열기 → 바구니 패널이 열리고 도메인 폼이 선택됨 |
| BH-dictionary-121 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 용어 폼 · 용어명 입력 → 입력 중에는 ‘분석 중…’과 약어가 비고, 입력을 0.5초 멈추면 분석. 비우면 분석 결과 · 약어가 지워짐 |
| BH-dictionary-122 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 용어 폼 · 분석이 끝났을 때 → 구성 단어를 ‘+’로 잇고 약어를 보여 줌. 정상이면 ‘후보 1’ + ✓, 1음절 분해 의심이면 ‘? 의심 · 1음절’, 사전에 |
| BH-dictionary-123 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 용어 폼 · 분석 결과에 미등록 · 승인 전 단어가 있을 때 → ‘‘{단어}’는 사전에 없는 단어입니다 — 단어부터 신청하세요.’ 또는 ‘‘{단어}’ 단어가 아직 |
| BH-dictionary-124 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 용어 폼 · 분석이 정상으로 끝났을 때(약어) → 읽기 전용 ‘용어 영문약어명’에 구성 단어 약어를 구분자로 이은 값이 채워지고 도움말 ‘구성 단어 약어를 _로  |
| BH-dictionary-125 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 용어 폼 · 분석이 끝났을 때(도메인 추천) → 끝 단어로 도메인을 고름: 일자 → 연월일C8, 명 → 명V100, ID → ID V10, 코드 → 코드C2, 내 |
| BH-dictionary-126 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 용어 폼 · 분석이 안 끝났거나 분해할 수 없을 때 [바구니에 담기] → ‘용어명을 바꾼 뒤 분석이 끝나지 않았거나 분해할 수 없습니다 — 분석 결과를 확인하세요 |
| BH-dictionary-127 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 이름이 비어 있을 때 [바구니에 담기] → ‘{용어명/단어명/엔터티명/코드명}을 입력하세요’ 오류 알림, 그 칸이 오류 표시되고 포커스. 도메인 |
| BH-dictionary-128 | BH | P3 | T-P2-103, T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 입력 폼 공통 · 검수 기준(입력 형식 정책)의 칸 규칙에 걸릴 때 [바구니에 담기] → 첫 막는 규칙 문구로 오류 알림 후 그 칸 포커스 — 예: ‘{칸} {n |
| BH-dictionary-129 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 같은 종류 · 이름이 이미 바구니에 있을 때 [바구니에 담기] → ‘‘{이름}’은 이미 바구니에 있습니다’ 알림, 담지 않음 |
| BH-dictionary-130 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 같은 이름이 사전에 이미 있을 때 [바구니에 담기] → ‘‘{이름}’은 이미 {기관/공통} 사전에 있습니다({ID}) — [변경 담기]를 쓰세요 |
| BH-dictionary-131 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 같은 이름이 다른 진행 중 신청에 있을 때 [바구니에 담기] → ‘‘{이름}’은 {신청번호}에서 신청 중입니다 — 그 신청 내용을 열어 보세요( |
| BH-dictionary-132 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 검사를 통과해 [바구니에 담기] → 바구니에 신규 행으로 담기고(적용 범위가 없으면 ‘새 항목 적용 범위’ 값) 폼이 비워지며 첫 입력 칸에 포 |
| BH-dictionary-133 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 입력 폼 공통 · 폼에 입력하고 담지 않은 채 화면을 떠날 때 → 브라우저의 떠나기 확인이 뜸(담거나 신청하면 확인 없음) |
| BH-dictionary-134 | BH | P3 | T-P2-103, T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 단어 폼 · 단어 폼을 열 때 → 영문약어명 옆에 검수 기준의 길이 · 허용 문자(‘{n}자 이내 · {허용 문자}’ 또는 ‘길이 제한 없음 · …’) |
| BH-dictionary-135 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 단어 폼 · 형식단어 ‘예’ 선택 → ‘형식단어를 도메인분류에 잇는 일은 도메인 그룹 · 분류에서 분류의 ‘연결 형식단어’로 합니다(같은 신청에 함께 담으면 순서 |
| BH-dictionary-136 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 단어명 · 영문약어명 입력(약어 3자 이상) → 앞 4자가 겹치는 다른 단어 약어가 있으면 ‘비슷한 표준이 있습니다: {이름 약어}({출처}). 같은 |
| BH-dictionary-137 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 단어 폼 · 단어명 · 영문약어명 · 이음동의어 · 금칙어 입력 → 막는 규칙에 걸리면 폼 아래 빨간 글씨로 바로 보임(단어명이 있을 때만, 여러 개는 ‘ · ’ |
| BH-dictionary-138 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 영문약어명이 비어 있을 때 [바구니에 담기] → ‘영문약어명이 비어 있음’(입력 중) / ‘영문약어명을 입력하세요’ 오류 알림 후 영문약어명 칸 포커 |
| BH-dictionary-139 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 다른 단어가 쓰는 영문약어명 → 입력 중 ‘약어 {X}를 ‘{단어}’가 씀’, 담을 때 ‘영문약어명 {X}는 다른 단어({단어})가 씁니다 — 다른  |
| BH-dictionary-140 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 단어명이 다른 단어의 금칙어일 때 → ‘금칙어 — ‘{표준 단어}’을(를) 쓰세요’ 막힘 |
| BH-dictionary-141 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 이음동의어 · 금칙어가 다른 단어의 이름 · 동의어 · 금칙어와 같을 때 → ‘동의어 · 금칙어 ‘{값}’가 다른 단어와 겹침’ 막힘 |
| BH-dictionary-142 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 단어 폼 · 같은 이름이 사전 · 진행 중 신청 · 같이 담는 행에 있을 때(입력 중) → ‘같은 이름이 사전에 있음({ID}) — 변경으로’ / ‘{신청번호}에 |
| BH-dictionary-143 | BH | P3 | T-P2-103, T-P2-204, P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 단어 폼 · 영문약어명 저장 → 검수 기준이 소문자를 허용하지 않으면 대문자로 바꿔 담음 |
| BH-dictionary-144 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 도메인 폼 · 도메인 그룹 선택 → 사용 중인 그룹 목록(기본 ‘코드’)에서 고르면 도메인분류 목록이 그 그룹의 사용 분류 + 바구니의 새 분류(‘(바구니)’)로 |
| BH-dictionary-145 | BH | P3 | T-P2-103, T-P2-204, P3:데이터 타입 화면 | 테스트 없음 | 도메인 폼 · 논리 타입 목록 → 데이터 타입 · 축약명의 공통 타입과 지금 시스템 전용 타입(‘{종류} · {시스템} 전용’ 표시)을 보여 줌 |
| BH-dictionary-146 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 논리 타입 선택 → 타입에 따라 길이 · 소수점 칸이 바뀜: 정밀도 · 소수점 타입만 소수점 칸이 켜지고 길이 라벨 ‘정밀도 *’, 길이를 쓰지 않 |
| BH-dictionary-147 | BH | P3 | T-P2-103, T-P2-204, P3:데이터 타입 화면 | 테스트 없음 | 도메인 폼 · 분류 · 타입 · 길이 · 소수점 입력 → ‘자동 생성’ 칸에 도메인명(분류 + 축약명 + 길이[,소수점])과 ‘{시스템}({DBMS})’ 물리 타 |
| BH-dictionary-148 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 자동 생성 이름이 바뀔 때(검사 배지) → 규칙 통과면 ‘중복 없음 · 규칙 통과’(초록), 사전에 있거나 신청 중이면 ‘이미 있음 · 기존 도메인 |
| BH-dictionary-149 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 도메인명 형식이 맞지 않을 때 → ‘도메인명은 분류명 + 축약명(데이터 타입 · 축약명에 등록된 것) + 길이[,소수점] — 예: 금액N15, 금액 |
| BH-dictionary-150 | BH | P3 | T-P2-103, T-P2-204, P3:데이터 타입 화면 | 테스트 없음 | 도메인 폼 · 사용 중지된 타입의 축약명 → ‘축약명 {X}({타입명})는 사용 중지된 타입입니다’ 막힘 |
| BH-dictionary-151 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 도메인 폼 · 길이가 필요한 타입에 길이가 없을 때 → ‘{X} 타입은 길이가 필요’ 막힘 |
| BH-dictionary-152 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 정밀도 · 소수점 타입이 아닌데 소수점이 있을 때 → ‘소수점은 정밀도 · 소수점(p,s) 타입만’ 막힘 |
| BH-dictionary-153 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 길이를 쓰지 않는 타입에 길이가 있을 때 → ‘{X} 타입은 길이를 쓰지 않음’ 막힘 |
| BH-dictionary-154 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 초 아래 자릿수 타입의 길이가 9를 넘을 때 → ‘{X} 타입의 길이는 초 아래 자릿수 0~9’ 막힘 |
| BH-dictionary-155 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 시스템 전용 타입인데 적용 범위가 다를 때 → ‘{X}는 {시스템} 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음’ 막힘 |
| BH-dictionary-156 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 도메인분류가 없을 때 → ‘도메인분류 ‘{분류}’가 없음 — 분류를 같이 작성하세요’ 막힘(같은 바구니의 새 분류는 있는 것으로 봄) |
| BH-dictionary-157 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 분류의 그룹과 고른 그룹이 다를 때 → ‘분류 ‘{분류}’의 그룹은 ‘{그룹}’’ 막힘 |
| BH-dictionary-158 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 보안 속성 선택 → 없음 · 개인정보 · 개인정보 · 암호화(양방향) · 개인정보 · 암호화(단방향) 중 고름, ‘이 도메인을 쓰는 속성이 상속합니 |
| BH-dictionary-159 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 도메인 폼 · 막는 규칙이 있을 때 [바구니에 담기] → 첫 문구로 오류 알림, 담지 않음 |
| BH-dictionary-160 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 엔터티 용어 폼 · 엔터티명 입력(0.4초 멈춤) → 분석 결과에 구성 단어(미등록 ‘{단어}?’ 빨강 · 바구니 ‘(바구니)’ · 승인 전 ‘(승인 전)’)와  |
| BH-dictionary-161 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 엔터티 용어 폼 · 엔터티 분류어로 끝나지 않을 때 → 분석 결과에 ‘엔터티 분류어로 끝나지 않음’ 경고 배지 |
| BH-dictionary-162 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 엔터티 용어 폼 · 사전에 없는 단어가 있을 때 → ‘‘{단어}’는 사전에 없는 단어 — 단어를 같은 바구니에 먼저 담으면 함께 판정합니다’. [바구니에 담기]를 |
| BH-dictionary-163 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 엔터티 용어 폼 · [바구니에 담기] 통과 → 물리명을 약어로, 도메인 ‘엔터티 용어’로 바구니에 담음 |
| BH-dictionary-164 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 적용 범위 선택 → ‘시스템’일 때만 대상 시스템 칸이 켜지고 ‘공통’이면 흐려짐 |
| BH-dictionary-165 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 코드값 · 도메인 · 적용 범위를 바꿀 때 → 코드값이 있으면 바로 검사: 통과면 ‘코드값 {n}개 · 길이 · 중복 정상’(초록), 문제 |
| BH-dictionary-166 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 코드값 줄 입력 → 한 줄에 ‘값 이름’, 끝에 ‘(미사용)’이면 미사용 값, 줄 순서가 순서, 앞자리 0은 그대로 보존 |
| BH-dictionary-167 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 코드값이 없을 때 → ‘코드값을 한 줄에 하나씩 입력하세요’ 막힘 |
| BH-dictionary-168 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 같은 코드값이 둘 이상일 때 → ‘코드값 중복: {값들}’ 막힘 |
| BH-dictionary-169 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 코드값 길이가 도메인 길이와 다를 때 → ‘도메인 {도메인}(길이 {n}자)와 다른 값: {값들}’ 막힘 |
| BH-dictionary-170 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 이름 없는 코드값이 있을 때 → ‘이름이 없는 코드값이 있습니다’ 막힘 |
| BH-dictionary-171 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · 영문 코드명이 비어 있을 때 [바구니에 담기] → ‘영문 코드명을 입력하세요’ 오류 알림 후 그 칸 포커스 |
| BH-dictionary-172 | BH | P3 | T-P2-103, T-P2-204, P3:코드 · 코드값 | 테스트 없음 | 코드 · 코드값 폼 · [바구니에 담기] 통과 → 코드(코드명 · 영문 코드명 · 도메인 · 적용 범위 · 대상 시스템(시스템일 때) · 코드 타입 · 코드값)가 |
| BH-dictionary-173 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 바구니 목록 · 항목이 담길 때 → 단어 → 도메인분류 → 도메인 → 용어 · 엔터티 용어 → 코드 → 변경 · 사용 중지 · 삭제 순으로 자동 정렬되고, 같은  |
| BH-dictionary-174 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 목록 · 신규 행 → ‘신규 · {종류}’ 배지 · 이름, 약어 · 도메인 · ‘{시스템} 전용’(코드는 ‘{약어} · 코드값 {n}개’, 분류는 ‘그룹  |
| BH-dictionary-175 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 목록 · 반려되어 돌아온 행 → 행 아래 ‘반려되어 돌아옴 · {사유}’ 빨간 글씨 |
| BH-dictionary-176 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 목록 · 변경 행 → ‘변경 · {종류}’ 배지, 칸마다 ‘{칸} {이전} → {이후}’, 상태 ‘칸 {n}’. 바꾼 칸이 없으면 ‘바꾼 칸이 없습니다 — |
| BH-dictionary-177 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 목록 · 단어 이름 · 약어 변경에 따라 자동으로 담긴 용어 행 → ‘변경 · 자동’ 배지, ‘단어 ‘{단어}’ 변경에 따름’, 상태 ‘함께 반영’(그 용 |
| BH-dictionary-178 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 바구니 목록 · 사용 중지 · 삭제 행 → ‘{사용 중지/삭제} · {종류}’ 배지와 ‘{사용 중지/삭제} 사유 *’ 입력칸, 사용처 ‘사용처 {n}곳’. 삭제가 |
| BH-dictionary-179 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 목록 · 행의 [× 바구니에서 빼기] 클릭 → 그 행이 바구니에서 빠지고 자동 저장 |
| BH-dictionary-180 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 목록 · 변경 행의 [고치기] 클릭 → 그 행의 값으로 변경 폼이 열림 |
| BH-dictionary-181 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 목록 · 신규 행의 [폼으로 불러와 고치기] 클릭 → 그 행이 바구니에서 빠지고 해당 종류 폼에 모든 값(단어: 약어 · 영문명 · 형식단어 · 동의어 · |
| BH-dictionary-182 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 목록 · 비슷한 약어의 새 단어가 바구니에 있을 때 → 목록 끝에 ‘약어 중복 허용 사유 *’ 칸(‘비슷한 기존 약어가 있습니다’)이 생기고, 비면 [신청 |
| BH-dictionary-183 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 목록 · 바구니가 비었을 때 → ‘위에서 입력하고 [바구니에 담기]를 누르거나, 목록에서 항목을 골라 담으세요’ |
| BH-dictionary-184 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 바구니 목록 · 다른 화면 · 다른 탭에서 바구니가 바뀔 때 → 이 화면의 바구니 목록과 머리 배지가 그 내용으로 따라감(새로 고침 · 다른 화면에서도 같은 바구 |
| BH-dictionary-185 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 신청 사유가 비어 있을 때 → [신청하기]가 흐려지고 ‘신청 사유·중복 사유를 입력해야 올릴 수 있습니다’. 사유는 입력할 때마다 바구니와 함께 자 |
| BH-dictionary-186 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 바구니가 비었을 때 → [신청하기]가 흐려지고 ‘바구니가 비어 있습니다’ |
| BH-dictionary-187 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 바꾼 칸이 없는 변경 행이 있을 때 → [신청하기]가 흐려지고 ‘변경 행에 바꾼 칸이 없습니다 — [고치기]로 값을 바꾸세요’ |
| BH-dictionary-188 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 신청 영역 · 사용 중지 · 삭제 행의 사유가 비었을 때 → [신청하기]가 흐려지고 ‘사용 중지 · 삭제 사유를 입력하세요’ |
| BH-dictionary-189 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 신청 영역 · 참조가 남은 단어 · 도메인 · 코드의 삭제 행이 있을 때 → [신청하기]가 흐려지고 ‘참조가 남은 단어 · 도메인 · 코드는 삭제할 수 없습니다  |
| BH-dictionary-190 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 신청 영역 · 바구니에 항목이 있을 때 → [신청하기] 글자가 ‘{n}건 신청하기’로 바뀜 |
| BH-dictionary-191 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 신청 영역 · 패널을 열 때(결재선) → ‘DA 승인 · 필수 · 템플릿 · DA 역할 {n}명 중 먼저 처리’가 보이고, 기관 설정에서 사전 신청 최종 승인을  |
| BH-dictionary-192 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 바구니 · 신청 패널 · 사전 신청 권한이 없는 계정으로 열 때 → ‘조회 전용 — 사전 신청은 모델러 · DA만 올릴 수 있습니다.’ 안내, 패널 안 버튼 ·  |
| BH-dictionary-193 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 권한 없이 [신청하기]가 실행될 때(방어) → ‘사전 신청 권한이 없습니다 — 모델러 · DA만 올릴 수 있습니다’ 오류 알림, 문서를 만들지 않음 |
| BH-dictionary-194 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · [신청하기] — 막는 문제가 있을 때 → 결재 단계와 같은 검사(checkDictDoc)를 돌려 막히면 빨간 배너 ‘고쳐야 올릴 수 있습니다 — { |
| BH-dictionary-195 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · [신청하기] — 경고만 있을 때(첫 번째 누름) → 노란 배너 ‘경고 {n}건 — 확인했으면 한 번 더 누르세요 (결재 문서에 ‘올릴 때 경고’로  |
| BH-dictionary-196 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 배너의 항목 이름 링크 클릭 → 그 바구니 행으로 스크롤하고 잠시 강조한 뒤 행의 [고치기] 또는 입력칸에 포커스 |
| BH-dictionary-197 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · [신청하기] 통과(경고는 두 번째 누름) → 결재 문서가 만들어짐(제목 ‘{종류들} {첫 항목} 외 {n}건 {등록/변경/등록 · 변경}’, 사유, |
| BH-dictionary-198 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · 같은 항목이 다른 신청에 먼저 들어간 경우 [신청하기] → ‘다른 신청이 먼저 들어왔습니다 — {항목들}. 그 항목을 바구니에서 빼고 다시 신청하세 |
| BH-dictionary-199 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 신청 영역 · [취소] 클릭 → 바구니 패널이 닫히고 담은 항목은 그대로 |
| BH-dictionary-200 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 주소 · ?cand={후보 ID}로 열기(후보 큐에서 전환) → 바구니 패널이 열리고 단어 후보면 단어 폼(단어명 · 약어), 용어 후보면 용어 폼(분석)이 채워 |
| BH-dictionary-201 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 주소 · ?redo={신청번호}로 열기 — 내가 올린 반려 · 회수 문서 → 그 문서의 항목 · 사유로 바구니가 채워지고 패널이 열림. 지금 바구니에 다른 항목이 |
| BH-dictionary-202 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 주소 · ?redo={신청번호}로 열기 — 보완할 수 없는 문서 → ‘{신청번호}는 내가 보완할 수 있는 상태가 아닙니다({상태})’ 알림, 바구니는 그대로 |
| BH-dictionary-203 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 초안 · 바구니가 빈 채 [초안으로 보관] 클릭 → ‘바구니가 비어 있어 보관할 것이 없습니다’ 알림 |
| BH-dictionary-204 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 초안 · [초안으로 보관] 클릭 → 패널 위에 ‘초안 이름’ 상자가 열리고 기본 이름 ‘{첫 항목} 외 {n}건 · {시각}’이 선택됨, ‘보관하면 바구니는 비워 |
| BH-dictionary-205 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 초안 · 초안 상자의 [보관] 클릭 → 바구니 항목과 사유가 초안으로 저장되고(이름이 비면 ‘이름 없는 초안’) 바구니 · 사유가 비워짐. ‘초안으로 보관했습니다 |
| BH-dictionary-206 | BH | P2 | T-P2-103, T-P2-204 | 단위 테스트만(E2E 없음) | 초안 · [초안 {n}] 클릭 → 초안 목록(이름 · {n}건 · 시각, [불러오기] · [바구니에 합치기] · [지우기])이 열림. 없으면 ‘보관한 초안이 없습 |
| BH-dictionary-207 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 초안 · [불러오기] 클릭 → 지금 바구니에 항목이 있으면 ‘자동 보관 · {시각}’ 초안으로 보관하고, 고른 초안의 항목 · 사유로 바구니를 바꾼 뒤 그 초안은 |
| BH-dictionary-208 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 초안 · [바구니에 합치기] 클릭 → 초안 항목을 지금 바구니에 더하고 같은 항목은 건너뜀(변경끼리는 칸별로 합침). ‘초안 ‘{이름}’에서 {n}건을 합쳤습니다 |
| BH-dictionary-209 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 초안 · [지우기] 클릭 → 그 초안이 지워지고 ‘초안을 지웠습니다’ 알림 |
| BH-dictionary-211 | BH | P3 | T-P2-103, T-P2-204, P3:사전 엑셀 일괄 | 실행 결과 없음 | 빈 사전 안내 · ?empty=1로 열기(설치 직후 — 기관 사전이 빔) → 공통표준만 보이고 ‘기관 사전이 비어 있습니다 — 설치 직후 상태(예시 · 저장 안  |
| BH-dictionary-213 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 목록 · 빈 결과 · 상세 · 초안/저장 검색 메뉴 · 토스트 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 주소 q(빈 결과 문구 ·  |
| BH-dictionary-214 | BH | P2 | T-P2-103, T-P2-204 | 실행 결과 없음 | 검색 결과 목록 · 목록을 볼 때(상태 이름) → 생애 상태는 저장 값 ‘사용 · 미사용’을 화면에서 ‘유효 · 사용 중지’로 보여 주고(배지 · 칩 · 상세 · |
| BH-dictionary-215 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 검색 결과 목록 · ‘사용 여부’ 열을 볼 때 → 모델 사용처 수는 시드 숫자가 아니라 저장된 작업 모델을 읽어 계산(usageOf) — 사용처 탭 숫자 · 목록 |
| BH-dictionary-216 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 상세 패널 하단 · 모델에서 쓰는 기관 용어의 [삭제 담기] 클릭 → 확인 창 ‘모델에서 쓰는 용어 삭제’: 작업본 {n}(영역 › 엔터티, 5개까지) · 결재  |
| BH-dictionary-217 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 · 모델에서 쓰는 V0 삭제 보관 용어의 [영구 삭제] 클릭 → 막지 않고 영구 삭제 확인 상자를 엶 — 경고 문구에 ‘이 용어는 아직 작업본 {n}곳 |
| BH-dictionary-218 | BH | P3 | T-P2-103, T-P2-204, P3:후보 큐 · 공표 | 테스트 없음 | 영구 삭제 · 단어 · 도메인 · 코드의 영구 삭제 확인 상자에서 [영구 삭제] — 그사이 참조가 생김 → 실행 직전 최신 모델 · 사전 참조를 다시 보고 ‘그사 |
| BH-dictionary-219 | BH | P2 | T-P2-103, T-P2-204 | 테스트 없음 | 필터 팝오버 · ‘제정 차수’ 고르기 · 주소 ?fcha= → ‘{n}차에 제정’ 항목만 보임(공통은 원본의 제정차수, 기관은 공표 차수, 숫자가 없는 ‘(폐기) |
| BH-domain-groups-001 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 머리 · 화면을 열 때 → 제목 옆 배지 ‘공통 그룹 {n} · 기관 그룹 {m}’ |
| BH-domain-groups-002 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 머리 · [사전 바구니] 클릭(dict.request가 없으면 단추가 없음 — B-02) → dictionary.html?basket=1로 이동. 버튼에 바구니  |
| BH-domain-groups-003 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 머리 · 그룹 관리 권한이 있을 때 / 없을 때 → 있으면 [＋ 그룹 추가]가 보이고, 없으면 보이지 않음(역할 없음 = 숨김, 29 R-17 · F-40) |
| BH-domain-groups-004 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 머리 · 사전 신청 권한이 있을 때 / 없을 때 → 있으면 [＋ 분류 추가 신청]이 보이고, 없으면 보이지 않음(역할 없음 = 숨김, 29 R-17 · F-40) |
| BH-domain-groups-005 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 · 분류 표 · 표를 볼 때 → 그룹 행: 펼침 단추 · 그룹명 · 설명 · 출처 · 상태(신청 분류가 있으면 ‘+신청 {n}’) · 분류 수 · 도메인 수 |
| BH-domain-groups-006 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 · 분류 표 · 그룹의 펼침 단추 클릭 · 그룹 행에서 → / ← → 그 그룹의 분류 행을 펼치거나 접고 포커스 유지. 분류가 없는 그룹은 단추가 자리만 차 |
| BH-domain-groups-007 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 도구 막대 · [모두 펼치기] · [모두 접기] 클릭 → 모든 그룹을 펼침 / 접음. 검색어가 있거나 상태 ‘신청 중 · 바구니’ 필터면 항상 펼쳐 보임 |
| BH-domain-groups-008 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 도구 막대 · 검색어 입력 → 그룹명 · 설명이 맞으면 그 그룹의 분류를 모두 보이고, 아니면 분류명 · 연결 형식단어 · 설명으로 찾음(초성 · 여러 단어 ·  |
| BH-domain-groups-009 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 도구 막대 · 출처 칩(전체 · 공통 · 기관) · 상태 칩(전체 상태 · 유효 · 사용 중지 · 신청 중 · 바구니) 클릭 → 조건에 맞는 그룹 · 분류만 보임 |
| BH-domain-groups-010 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 결과 줄 · 목록이 바뀔 때 → 조건이 없으면 ‘그룹 {n}개 · 분류 {m}개 · 신청 중 · 바구니 분류 {k}개 · 변경 · 사용 중지 신청 중 · 바구니  |
| BH-domain-groups-011 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 · 분류 표 · 맞는 그룹 · 분류가 없을 때 → ‘필터에 맞는 그룹 · 분류가 없습니다’ + [모두 지우기] |
| BH-domain-groups-012 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 · 분류 표 · 바구니 · 신청의 새 분류가 없는 그룹을 가리킬 때 → ‘그룹을 찾을 수 없음’ 행과 ‘이 분류가 가리키는 그룹({그룹})이 없습니다 — 바 |
| BH-domain-groups-013 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 주소 · 조건 · 선택을 바꿀 때 / 그 주소로 열 때 → 검색어(q) · 출처(src) · 상태(st) · 선택한 그룹 · 분류(sel)가 주소에 남아 같은 화 |
| BH-domain-groups-014 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 · 분류 표 · 다른 화면 · 탭에서 바구니가 바뀔 때 → 표 · 상세 · 바구니 배지가 다시 그려짐 |
| BH-domain-groups-015 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 그룹 행 클릭 → 오른쪽 상세: 출처 · ‘도메인 그룹’ · 상태 배지, 그룹명, ID, 설명 · 분류 {n}개(유효 {m}) · 도메인 · 용어  |
| BH-domain-groups-016 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 공통 그룹을 열 때 → ‘공통 표준(행안부) — 그룹 자체는 조회 전용입니다. 이 그룹 아래에 기관 분류는 신청할 수 있습니다(정책).’ 안내, [ |
| BH-domain-groups-017 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 도메인 목록 → 사전에 있는 도메인은 dictionary.html?sel={ID} 링크, 시드 이름만 있는 도메인은 흐린 이름과 ‘흐린 이름은 목업 |
| BH-domain-groups-018 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 그룹 관리 권한 없이 열 때 → [수정] · [사용 중지](또는 [다시 사용]) 없이 ‘조회 전용 — 도메인 그룹 직접 관리는 DA만 할 수 있습니 |
| BH-domain-groups-019 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 사용 중인 분류가 있는 기관 그룹 → [사용 중지]가 흐려지고 ‘사용 중인 분류 {n}개({이름들})가 있어 사용 중지로 바꿀 수 없습니다 — 분류 |
| BH-domain-groups-020 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 신청 중 · 바구니 분류가 가리키는 기관 그룹 → [사용 중지]가 흐려지고 ‘신청 중 · 바구니 분류 {n}개({이름들})가 이 그룹을 가리킵니다’ |
| BH-domain-groups-021 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상세 · 사용 중지 그룹 → [사용 중지] 대신 [다시 사용] |
| BH-domain-groups-022 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · [그룹 추가] · 상세 [수정] 클릭 → ‘도메인 그룹 추가’ / ‘도메인 그룹 수정 — {그룹명}’ 창: ‘결재 없이 바로 반영됩니다 |
| BH-domain-groups-023 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 분류 · 도메인이 묶인 그룹을 수정할 때 → 그룹명 칸이 흐려지고 ‘분류 {n}개 · 도메인 {m}개가 이 그룹 이름으로 묶여 있어 이 |
| BH-domain-groups-024 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 그룹명 · 설명 · 변경 사유 중 빈 칸이 있을 때 → [저장]이 흐려지고 ‘그룹명 · 설명 · 변경 사유를 입력해야 저장할 수 있습니 |
| BH-domain-groups-025 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 설명 입력 → ‘{n}/500’ 글자 수, 500자를 넘으면 빨강 |
| BH-domain-groups-026 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 다른 그룹과 같은 이름(대소문자 무시) → ‘같은 이름의 그룹 ‘{이름}’이 있습니다’ 막힘, [저장] 흐림 |
| BH-domain-groups-027 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 그룹명에 < 또는 > → ‘그룹명에 < > 를 쓸 수 없습니다’ 막힘 |
| BH-domain-groups-028 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 설명이 500자를 넘을 때 → ‘설명은 500자 이내 — 지금 {n}자’ 막힘 |
| BH-domain-groups-029 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 수정에서 이름 · 설명이 그대로일 때 → ‘바뀐 내용이 없습니다’ 막힘 |
| BH-domain-groups-030 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 추가에서 [저장] 클릭 → 기관 · 사용 그룹이 생기고 변경 기록(‘그룹 추가’ · 사유 · 시각 · 처리자)과 감사 로그에 남음. 새 |
| BH-domain-groups-031 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 추가 · 수정 창 · 수정에서 [저장] 클릭 → 이름 · 설명이 바뀌고 변경 기록 ‘그룹 수정(이름 {이전} → {이후} · 설명)’과 감사 로그에 남음.  |
| BH-domain-groups-032 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 창 · 상태 창 · [저장] 실행 때 권한이 없거나 다른 탭에서 사용자가 바뀐 경우 → 저장하지 않고 ‘도메인 그룹 직접 관리 권한(DA)이 필요합니다’ 또 |
| BH-domain-groups-033 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상태 창 · 상세 [사용 중지] · [다시 사용] 클릭 → ‘그룹 사용 중지 — {그룹명}’ / ‘그룹 다시 사용 — {그룹명}’ 창. 사용 중지는 ‘사용  |
| BH-domain-groups-034 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 상태 창 · [저장] 클릭 → 그룹 상태가 사용 중지 / 유효로 바뀌고 변경 기록 · 감사 로그에 남음, ‘도메인 그룹 ‘{이름}’ → {사용 중지/유효}’ |
| BH-domain-groups-035 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 그룹 창 · 상태 창 · [취소] 클릭 또는 Esc → 창이 닫히고 바뀌지 않음 |
| BH-domain-groups-036 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 분류 행 클릭 → 상세: 출처 · ‘도메인분류’ · 상태 · 신청 표시 배지, 분류명, ‘{그룹} 그룹 · {ID} · V{n}’, 도메인 그룹(공 |
| BH-domain-groups-037 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 공통 분류를 열 때 → ‘공통표준 원문(행안부) — 기관에서 바꾸거나 사용 중지로 돌릴 수 없습니다. 바꾸려면 공통표준 관리에서 새 판으로 신청합니 |
| BH-domain-groups-038 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 변경 · 사용 중지가 진행 중이거나 바구니에 담긴 분류 → ‘신청 중 — {신청번호}에서 {작업} 결재 중입니다. 결재가 끝날 때까지 새로 담을 수 |
| BH-domain-groups-039 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 기관 분류 하단 버튼 → [변경 담기] · [사용 중지 담기]. 못 하는 이유가 있으면 흐려지고 이유가 함께 보임: 사용 중지 분류 ‘사용 중지 분 |
| BH-domain-groups-040 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 바구니에 사용 중지로 담긴 분류의 [변경 담기] → 흐려지고 ‘바구니에 사용 중지로 담겨 있습니다 — 바구니에서 빼야 변경을 담을 수 있습니다’ |
| BH-domain-groups-041 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 도메인이 쓰는 분류의 [사용 중지 담기] → 흐려지고 ‘도메인 {n}개({이름들} 외)가 이 분류를 써서 사용 중지로 바꿀 수 없습니다’ |
| BH-domain-groups-042 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 상세 · 바구니에 담긴 분류의 [사용 중지 담기] → 흐려지고 ‘이미 바구니에 사용 중지로 담겨 있습니다’ 또는 ‘바구니에 변경으로 담겨 있습니다 — 바구니 |
| BH-domain-groups-043 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · [변경 담기] 클릭 → 상세 안에 ‘분류 변경 — 바구니에 담기’ 폼: ‘바뀐 칸만 담깁니다(초록 칸). 도메인 신청과 같은 결재(DA → 최종 |
| BH-domain-groups-044 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 도메인이 쓰는 분류 → 분류명 칸이 흐려지고 ‘도메인 {n}개(…)의 이름이 분류명으로 시작해 분류명은 바꿀 수 없습니다(연결 형식단어 · 도메 |
| BH-domain-groups-045 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 연결 형식단어 목록 → 사전 형식단어 + 바구니의 형식단어 Y 단어 + 지금 단어를 ‘— 이 분류(현재)’ · ‘— 분류 ‘{분류}’에 연결됨’ |
| BH-domain-groups-046 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 칸 값을 바꿀 때 → 바뀐 칸은 초록 바탕 · ‘바뀜’ 표시, 분류명 도움말이 ‘도메인명 = 분류명 + 타입 + 길이 — 예: {새 이름}C8’ |
| BH-domain-groups-047 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 바뀐 칸이 없을 때 → ‘바뀐 칸이 없습니다’(바구니에 변경이 있으면 ‘바뀐 칸이 없습니다 — 담긴 변경을 빼려면 바구니에서 지우세요’) 막힘 |
| BH-domain-groups-048 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 분류명을 비우거나 다른 분류와 같은 이름 → ‘분류명이 비어 있습니다’ / ‘같은 이름의 분류 ‘{이름}’이 있습니다’ / ‘같은 이름의 분류  |
| BH-domain-groups-049 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 분류 추가 창 · 분류명이 숫자나 영문 대문자로 끝날 때 → ‘분류명이 숫자나 영문 대문자로 끝나면 축약명과 붙어 도메인명 해석이 어긋날 수 있 |
| BH-domain-groups-050 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 연결 형식단어를 비우거나 바꿀 때 → 비우면 ‘연결 형식단어를 고르세요’ 막힘. 다른 분류에 이미 연결된 단어면 ‘‘{단어}’은 이미 분류 ‘{ |
| BH-domain-groups-051 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · 결재 검사와 같은 규칙 → ‘공통 분류는 기관에서 바꿀 수 없음’, ‘도메인이 쓰는 분류는 이름을 바꿀 수 없음(도메인명이 분류명으로 시작)’, |
| BH-domain-groups-052 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 폼 · [바구니에 담기] 클릭 → 실행 때 다시 확인(못 담게 됐으면 그 이유로 오류 알림 후 폼을 닫음). 바구니에 같은 분류 변경이 있으면 바꿔 쓰 |
| BH-domain-groups-053 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 변경 · 사용 중지 폼 · [취소] 클릭 → 폼이 닫히고 [변경 담기]로 포커스 |
| BH-domain-groups-054 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 사용 중지 폼 · [사용 중지 담기] 클릭 → ‘분류 사용 중지 — 바구니에 담기’ 폼: ‘반영되면 이 분류로 새 도메인을 만들 수 없고, 형식단어 {단어} |
| BH-domain-groups-055 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 사용 중지 폼 · 폼의 [사용 중지 담기] 클릭 → 실행 때 다시 확인(막히면 이유로 오류 알림). 사용 중지 행이 바구니에 담기고 ‘분류 ‘{이름}’의 사 |
| BH-domain-groups-056 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 신청 · 바구니 분류 상세 · 흐린 새 분류 행 클릭 → 상세: ‘기관’ · ‘도메인분류’ · ‘바구니’ / ‘신청 중’ 배지, 이름, ‘내 바구니에 담김 — 아 |
| BH-domain-groups-057 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 상세 · [× 닫기] 클릭 → 상세가 닫히고 선택 · 열린 폼이 풀리며 [분류 추가 신청]이 다시 강조, 주소의 sel이 지워짐 |
| BH-domain-groups-058 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · [분류 추가 신청] 클릭 → ‘도메인분류 추가 신청’ 창: ‘분류는 도메인과 같은 결재로 등록됩니다. 바구니에 담아 도메인 신청과 함께 올리면  |
| BH-domain-groups-059 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · 분류명이 비어 있을 때 → [바구니에 담기]가 흐려지고 ‘분류명을 입력하세요’ |
| BH-domain-groups-060 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · 분류명 · 그룹 · 형식단어 · 설명 입력 → 분류명 도움말이 ‘도메인명 = 분류명 + 타입 + 길이 — 예: {이름}C8, {이름}V100’로 |
| BH-domain-groups-061 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · 분류 규칙(사전 화면 · 직접 등록과 같은 항목 검사) → ‘같은 이름의 분류가 있음’, ‘{신청번호}에서 같은 이름을 신청 중’, ‘같이 작성 |
| BH-domain-groups-062 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · 사전 신청 권한이 없을 때 → [＋ 분류 추가 신청]이 숨겨져 추가 창을 열 수 없음. 창이 열린 채 권한이 바뀌면 [바구니에 담기]에서 ‘사전 |
| BH-domain-groups-063 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · [바구니에 담기] 클릭 → 분류 추가 행이 바구니에 담기고 창이 닫히며 선택이 풀림. 표의 그룹 아래 ‘바구니’ 행이 생기고 ‘분류 ‘{이름}’ |
| BH-domain-groups-064 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 분류 추가 창 · [취소] 클릭 또는 Esc → 창이 닫히고 담지 않음 |
| BH-excel-import-001 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 단계 막대 · 화면 열기 · 단계 이동 → 6단계(방식·종류 · 업로드 · 열 매핑 · 검증·비교 · 결과 검토·보정 · 신청) 중 지금 단계는 강조(aria-c |
| BH-excel-import-002 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 단계 막대 · 지난 단계 버튼 클릭 → 그 단계로 돌아가고 단계 제목에 포커스. ‘검증·비교’ 단계와 검증 중(4단계)에는 돌아가기 버튼이 없음 |
| BH-excel-import-003 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 가져오는 방식 · 카드 ‘편집용 파일 다시 올리기’ 클릭(기본 선택) → 숨김 열(항목 ID·버전·기준본)로 바뀐 것만 찾는 왕복 방식 선택. 2단계  |
| BH-excel-import-004 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 가져오는 방식 · 카드 ‘새 항목 등록 (빈 양식)’ 클릭 또는 주소 ?mode=init → 초기 적재 방식 선택 — 예시 행이 새 항목만(‘신규(초기 |
| BH-excel-import-005 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 가져오는 방식 · 이미 임시 저장된 묶음에서 다른 방식 카드 클릭 → 방식이 바뀌지 않고 토스트 ‘이미 저장된 묶음은 방식을 바꿀 수 없습니다 — 새  |
| BH-excel-import-006 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 종류 · 종류 버튼(표준단어 · 표준도메인 · 표준용어 · 코드값) 클릭 → 선택 표시(aria-pressed)와 설명 문구가 바뀌고, 빈 양식 파일명 |
| BH-excel-import-007 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 종류 · 단어 · 도메인 · 코드값 종류 선택 → 추가 검사 안내 배너 표시 — 단어: ‘영문약어명 중복(W-DUPABBR)·비슷한 약어(W-SIMAB |
| BH-excel-import-008 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 종류 · 파일을 이미 고른 뒤 종류 변경 → 고른 파일이 해제되고 토스트 ‘종류를 {종류}로 바꿨습니다 — 그 양식 파일을 다시 선택하세요’. 고친 내 |
| BH-excel-import-009 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 종류 · 저장된 묶음(이어서 작업)에서 다른 종류 클릭 → 종류가 바뀌지 않고 토스트 ‘{묶음 ID}는 {종류} 묶음이라 종류를 바꿀 수 없습니다 —  |
| BH-excel-import-010 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 종류 · 주소 ?kind=단어/도메인/용어/코드 로 열기 → 그 종류가 선택된 채 열림. 이어서 작업하는 묶음은 묶음의 종류가 주소보다 우선 |
| BH-excel-import-011 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 끌어 놓기 띠 · 띠 클릭 · Enter/Space · [파일 선택] 클릭 → 운영체제 파일 선택 창이 열림(XLSX · XLS · CSV만 보임) |
| BH-excel-import-012 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 끌어 놓기 띠 · 파일을 띠에 끌어 놓기 → 위에서 고른 방식 · 종류로 바로 2단계로 넘어가 파일을 받음(파일 검사 규칙은 2단계와 같음) |
| BH-excel-import-013 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 링크 ‘편집용 엑셀 (사전에서)’ 클릭 → dictionary.html#download 로 이동 |
| BH-excel-import-014 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 버튼 ‘빈 양식’ 클릭 → 고른 종류의 빈 양식 ‘빈 양식_{시트}_양식v2.xlsx’ 내려받기(안내·목록 시트 포함). 목업은 같은 문구의 토스트로  |
| BH-excel-import-015 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 최근 업로드 · 화면 열기 → 볼 수 있는 업로드 묶음(내 것 + excel.viewall이면 전체) 최근 4개를 업로드 · 파일(종류 · 행 수) · |
| BH-excel-import-016 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 최근 업로드 · 행의 버튼 ‘이어서 작업’ 또는 링크 ‘보기’ 클릭 → 내가 올린 임시 저장 · 보완 묶음은 [이어서 작업] → excel-import |
| BH-excel-import-017 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 최근 업로드 · 볼 수 있는 업로드가 없을 때 → ‘최근 업로드가 없습니다’ |
| BH-excel-import-018 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 1단계 · 최근 업로드 · 링크 ‘업로드 이력 전체’ 클릭 → uploads.html 로 이동 |
| BH-excel-import-019 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 1단계에서 버튼 ‘파일 올리기’ 클릭 → 2단계(업로드)로 이동. 1단계에서 [이전]은 흐리게 |
| BH-excel-import-020 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 끌어 놓기 상자 · 상자 클릭 · Enter/Space · [파일 선택] 클릭 · 파일 끌어 놓기 → 파일 선택 창이 열리거나 놓은 파일을 받음 |
| BH-excel-import-021 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 파일 검사 · XLSX · XLS · CSV가 아닌 파일 선택 → 파일 카드 숨김, 오류 배너 ‘올릴 수 없습니다 — ‘{파일명}’ · XLSX · X |
| BH-excel-import-022 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 파일 검사 · 20MB 넘는 파일 선택 → 오류 배너 ‘올릴 수 없습니다 — {크기} · 상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄 |
| BH-excel-import-023 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 파일 검사 · 10만 행 넘는 파일 올림 → 오류 배너 ‘올릴 수 없습니다 — {n}행 · 상한 10만 행을 넘었습니다(파일 {크기}). 시트를 나누거 |
| BH-excel-import-024 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 파일 카드 · 올바른 파일 선택 → 파일 카드(형식 배지 · 파일명 · 크기)와 기준본 배너 표시, 토스트 ‘‘{파일명}’ 올림 — {크기} · …’, |
| BH-excel-import-025 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 끌어 놓기 · 파일 여러 개를 한 번에 끌어 놓기 → 토스트 ‘파일 {n}개 중 첫 파일만 올립니다 — 한 번에 한 파일’ 후 첫 파일만 받음 |
| BH-excel-import-026 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 페이지 전체 · 파일을 페이지 위로 끌기(1·2단계) → 끌어 놓기 상자가 강조되고 상자 위에서는 실선 강조. 1·2단계 밖에서는 놓기 커서가 ‘없음’ |
| BH-excel-import-027 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 페이지 전체 · 3단계 이후에 파일 끌어 놓기 → 파일을 받지 않고 토스트 ‘파일은 1 · 2단계에서 올립니다 — [파일 바꾸기]로 돌아가세요’ |
| BH-excel-import-030 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 2단계 · 파일 카드 · 버튼 ‘바꾸기’ 클릭 → 파일 카드가 사라지고 다시 고를 수 있음. 저장된 묶음에 보정·선택이 있으면 토스트 ‘새 파일은 새 업로드 묶음 |
| BH-excel-import-031 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 2단계에서 파일을 고르지 않았을 때 → [열 매핑 확인] 흐리게, 안내 ‘파일을 선택하세요’ |
| BH-excel-import-032 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 3단계 · 열 매핑 · 3단계 진입 → 파일명 · ‘필수 항목 n/n 연결’ · 종류별 안내와 함께 머리글 이름 기준 자동 연결 표(파일 머리글 · 예시 값 ·  |
| BH-excel-import-033 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 3단계 · 열 매핑 · ‘확인 필요’ 열의 선택(‘(가져오지 않음)’ · ‘설명에 덧붙이기’) 변경 → 그 열의 처리 방식이 바뀜(목업은 선택만 바뀌고 결과에 반 |
| BH-excel-import-034 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 3단계 · 열 매핑 · 버튼 ‘파일 바꾸기’ 클릭 → 2단계로 돌아감 |
| BH-excel-import-035 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 3단계에서 버튼 ‘검증 시작’ 클릭 → 4단계로 넘어가 검증·비교 진행 시작 |
| BH-excel-import-036 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 4단계 · 검증·비교 · 검증 진행 중(자동) → 진행 막대(%) · ‘{n} / {N}행 확인 · {p}% · {단계}’ 문구 · 단계 표시(입력 형식 → 업무 |
| BH-excel-import-037 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 4단계 · 검증·비교 · 검증 완료(자동) → 5단계로 넘어가고 토스트 ‘검증·비교 완료 — {ID}로 임시 저장했습니다’. 새 업로드 묶음(임시 저장)이 생기고 |
| BH-excel-import-038 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 4단계 · 검증·비교 · 버튼 ‘취소’ 클릭 → 검증을 멈추고 3단계로 돌아감, 토스트 ‘검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)’ |
| BH-excel-import-039 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 4단계 진행 중 → [이전] · [다음] 흐리게, 안내 ‘검증이 끝나면 결과 검토로 넘어갑니다’ |
| BH-excel-import-040 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 저장 표시 · 5단계에서 고칠 때마다(자동) → 묶음에 자동 임시 저장되고 ‘{ID} · 임시 저장 HH:MM’ 표시, 머리 배지 ‘기관 사전 · 표 |
| BH-excel-import-041 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 상태 칩 · 칩(전체 · 오류 · 충돌 · 후보 선택 · 신규 · 변경) 클릭 → 그 상태의 행만 표에 보이고 칩이 눌린 상태로 포커스 유지. 각 칩에 |
| BH-excel-import-042 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 상태 칩 · 선택 ‘더보기…’에서 상태(동일 · 같은 내용 결재 중 · 다른 내용 결재 중 · 선행 승인 · 빠짐) 고르기 → 그 상태로 거르고 선택  |
| BH-excel-import-043 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 칩 ‘방금 바꾼 행만’ 클릭 → 마지막 작업이 바꾼 행만 보이도록 켜고 끔. 바꾼 행이 없으면 토스트 ‘아직 바꾼 행이 없습니다’(칩 흐리 |
| BH-excel-import-044 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 고친 뒤(자동) → ‘마지막 작업: {작업} · {시각}’ 표시, 마우스를 올리면 최근 6개 작업 |
| BH-excel-import-045 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 버튼 ‘되돌리기 (n)’ 클릭 → 가장 최근 작업을 되돌리고 토스트 ‘되돌렸습니다 — {작업} · 남은 작업 n개’. 나중에 입력한 사용  |
| BH-excel-import-046 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 단축키 Ctrl+Z (글 입력 칸 · 창 밖) → [되돌리기]와 같은 동작. 입력 칸에 포커스가 있거나 창이 열려 있으면 동작하지 않음 |
| BH-excel-import-047 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 조회 전용일 때 [되돌리기] · [찾아 바꾸기] · [자동 수정 제안] 보기 → 흐리게(aria-disabled) + 툴팁 ‘조회 전용 — |
| BH-excel-import-048 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 버튼 ‘찾아 바꾸기’ 클릭 또는 단축키 Ctrl+H → 찾아 바꾸기 창이 열리고 찾을 값 칸에 포커스(지난 검색어는 선택된 채) |
| BH-excel-import-049 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 버튼 ‘오류 가이드 (전체 n행)’ 클릭 → 화면 필터와 관계없이 전체 오류 행 + 확인 필요 행(경고 · 후보 미선택 · 보류 · 충돌) |
| BH-excel-import-050 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 오류도 확인 행도 없을 때 [오류 가이드] 클릭 → 토스트 ‘남은 오류도 확인할 행도 없습니다 — 내려받을 가이드가 없습니다’ |
| BH-excel-import-051 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 버튼 ‘보정본 (CSV)’ 클릭 → 파일의 모든 행(기준본 범위 밖 · 빠짐 포함, 상태 열로 구분) + 숨김 열(항목 ID · 버전 ·  |
| BH-excel-import-052 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도구 줄 · 필터를 걸어 내려받은 기준본으로 올렸을 때(자동) → ‘기준본 {ID} 범위({범위}) 밖 n행은 비교·신청에서 뺐습니다’ 안내. 빠짐 판 |
| BH-excel-import-053 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 오류 막대 · 오류가 있을 때(자동) → ‘처음 오류 n →’ 진행 · ‘오류 n’ · 규칙별 버튼(규칙 코드 · 이름 · 건수) 표시 |
| BH-excel-import-054 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 오류 막대 · 규칙 버튼 클릭 → 그 규칙의 오류 행만 보이고 다시 누르면 해제, 버튼 포커스 유지 |
| BH-excel-import-055 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 오류 막대 · 오류가 하나도 없을 때(자동) → ‘오류 없음 · 처음 오류 n → 0’ 과 ‘남은 확인: 경고 확인 n · 후보 미선택 n · 충돌 n |
| BH-excel-import-056 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 오류 막대 · 버튼 ‘다음 오류 F8’ 클릭 또는 단축키 F8 (창이 닫혀 있을 때) → 다음 오류 행을 선택하고 고칠 칸(없으면 패널의 [제안 적용] |
| BH-excel-import-057 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 오류 막대 · 버튼 ‘자동 수정 제안 n건 미리보기’ 클릭 → 지금 보이는 자동 수정 대상 행으로 미리보기 창이 열림. 보이는 대상이 없으면 토스트 ‘ |
| BH-excel-import-058 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 결과 표시(자동) → 행마다 원본 행 · 상태 배지(신규 · 변경 · 동일 · 같은 내용 결재 중 · 다른 내용 결재 중 · 버전 충돌 · |
| BH-excel-import-059 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 행 클릭 · Enter → 행이 선택 표시되고 오른쪽 행 상세 패널이 그 행으로 바뀜 |
| BH-excel-import-060 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 필터에 맞는 행이 없을 때 → 표에 ‘이 조건의 행이 없습니다’, 패널에 ‘이 조건에 맞는 행이 없습니다 — 필터를 바꾸세요’ |
| BH-excel-import-061 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 결과 표시(자동) → 범례 ‘녹색 신청 · 회색 제외 · 파랑 같은 내용 결재 중 · 주황 확인·선택·보류 · 붉은색 오류 · 경고(신청  |
| BH-excel-import-062 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 현재 사전과 다른 칸 · 화면에서 고친 칸(자동) → 옛 값에 취소선 + 새 값 표시(화면 읽기에는 ‘현재 사전 X, 파일 값’ / ‘파일 |
| BH-excel-import-063 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 오류 행의 오류 칸(자동) → 붉은 칸 + 툴팁 ‘{규칙}: {사유}’, 화면 읽기 ‘{행}행 {칸} — 오류 {규칙}: {사유} · En |
| BH-excel-import-064 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 결과 표 · 칸 고치기 · 오류 칸을 고친 뒤 Enter 또는 칸 벗어나기 — 통과 → 결재 재검사와 같은 규칙으로 행을 다시 판정해 상태 갱신, 임시 |
| BH-excel-import-065 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 칸을 비우고 확정 → 저장하지 않고 ‘빈 값은 쓸 수 없습니다’ |
| BH-excel-import-066 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 단어 · 용어 이름이 검수 기준 이름 규칙(차단)에 어긋남 / 도메인 · 코드 이름에 공백 → 저장하지 않고 검수 기준 문구 또는  |
| BH-excel-import-067 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · X-ZERO 오류 행의 설명을 0으로 시작하지 않게 입력 → ‘앞자리 0이 없습니다 — 0012처럼 0을 살려 입력하세요’ |
| BH-excel-import-068 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 도메인 · 타입 칸에 N·C·V·D·T 밖의 값 → ‘데이터 타입은 N·C·V·D·T 중 하나’ |
| BH-excel-import-069 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 도메인 · 길이 칸이 숫자 또는 숫자,숫자가 아님 → ‘길이는 숫자 또는 숫자,숫자(예: 18,2)’ |
| BH-excel-import-070 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 도메인 · 도메인명을 분류+타입+길이와 다르게 입력 → ‘도메인명은 분류+타입+길이({계산 값})로 계산합니다’ |
| BH-excel-import-071 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 검증 · 단어 · 영문약어명이 검수 기준(차단)에 어긋남 → 저장하지 않고 검수 기준 문구 표시 |
| BH-excel-import-072 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 · 고친 값이 검증에 실패 → 값은 칸에 남지만 저장하지 않음 — 칸 붉게(aria-invalid), 표 위 알림 ‘{행}행 {칸} ‘{값} |
| BH-excel-import-073 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 칸 고치기 · 편집 중 Esc → 칸이 파일 값으로 돌아가고 알림이 사라짐 |
| BH-excel-import-074 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 토스트 · 고친 뒤 토스트의 [실행 취소] 클릭 → 마지막 작업이면 되돌림. 이미 되돌렸으면 ‘이미 되돌린 작업입니다’, 뒤에 다른 작업이 있으면 ‘이 작업 뒤에 |
| BH-excel-import-075 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 도메인 · 분류 · 타입 · 길이를 고침 → 도메인명과 영문약어명 끝(_{타입}{길이})이 자동으로 다시 계산되어 고친 칸으로 표시 |
| BH-excel-import-076 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 용어 · 용어명을 고침(사전 이름과 다름) → 다시 분해해 약어를 다시 계산. 미등록 단어면 오류 T-UNKWORD ‘미등록 단어: … — 단어부터 등 |
| BH-excel-import-077 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 판정 · 검증 · 고치기 · 제안 적용 · 자동 수정 · 찾아 바꾸기 · 다시 검증 뒤(자동) → 한 판정 규칙: 결재 재검사가 막을 행은 신규/변 |
| BH-excel-import-078 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 코드값 행 판정 · 코드값 행 검증(자동) → 코드 도메인 길이와 다르면 CV-LEN ‘코드값 ‘{값}’는 n자리 — 도메인 {도메인}은 m자리’, 같 |
| BH-excel-import-079 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 행 선택 → 머리 ‘{행}행 · {이름}’ · 상태 배지 · ‘처리: 등록 신청/변경 신청/제외/보류/선택/보정/무시’. 값 비교 3 |
| BH-excel-import-080 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 버전 충돌 · 충돌 행에서 라디오 ‘현재 값 유지’ / ‘파일 값으로 변경 신청’ 선택 → 칸 단위 3방향 비교(내려받은 값 · 현재 |
| BH-excel-import-081 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 결재 중 · 같은 내용/다른 내용 결재 중 행 선택 → 배너 ‘{신청} 진행 중 — 같은 내용이라 제외합니다.’ 또는 ‘고친 값은 보 |
| BH-excel-import-082 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 후보 선택 · 분해 후보 라디오 선택 → 고른 후보로 신청 대상에 들어감. 1음절 의심 후보를 고르면 토스트 ‘1음절 분해는 의심 — |
| BH-excel-import-083 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 선행 승인 · 선행 승인 필요 행 선택 → 배너 ‘다른 신청({신청})의 새 단어 ‘{단어}’가 아직 승인 전입니다. 이 행은 보류되 |
| BH-excel-import-084 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 오류 · 오류 행 선택 → ‘무엇이 틀렸나 · {규칙}’, 사유와 문제 목록, ‘고치는 법 · {규칙별 안내}’, ‘표에서 붉은 칸( |
| BH-excel-import-085 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 오류 · 검수 기준 규칙(P-CHARS · P-FORM · W-ABBRLEN · T-ABBRLEN · T-ABBR · W-ABBRFM |
| BH-excel-import-086 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 수정 제안 · 제안이 있는 오류 행 선택 후 [제안 적용] 클릭 → 제안 카드(전 → 후, ‘검사: {판정}’ 미리보기) 내용대로 고 |
| BH-excel-import-087 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · X-DUPID · 버튼 ‘ID 지우고 새 항목으로’ 클릭 → 항목 ID를 지우고 새 항목으로 다시 판정, 토스트 ‘{행}행을 새 항목 |
| BH-excel-import-088 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · X-NAMEDUP · 버튼 ‘기존 항목({ID}) 변경으로’ 클릭 → 그 항목 변경으로 바꿔 다시 판정, 토스트 ‘{행}행을 기존 항 |
| BH-excel-import-089 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 파일에서 빠짐 · 라디오 ‘무시’ / ‘사용 중지 신청’ 선택 → 기본 무시(사전 그대로). 사용 중지 신청을 고르면 ‘사용 중지 사 |
| BH-excel-import-090 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 파일에서 빠짐 · 사용 중지 사유 입력 → 사유가 행에 저장(임시 저장)되고 되돌리기를 해도 유지 |
| BH-excel-import-091 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 경고가 있는 행 선택 → 경고 배너(경고 문구 + 규칙 안내, 예: 도메인 변경 — 사용 중 컬럼 재검토 알림) |
| BH-excel-import-092 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 5단계 · 행 상세 패널 · 조회 전용일 때 행 선택 → 배너 ‘조회 전용 — {사유}. 고치기·선택은 할 수 없습니다.’, 패널의 입력 · 버튼 모두 흐리게,  |
| BH-excel-import-093 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 5단계 표시 중(자동) → 안내 ‘오류 n행은 신청에서 빠집니다 · F8 다음 오류’ / ‘오류 없음 · {남은 확인}’ / ‘조회 전용 — {사유} |
| BH-excel-import-094 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 하단 바 · 조회 전용으로 5 · 6단계 → [신청 준비] · [신청] 버튼 숨김 |
| BH-excel-import-095 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 미리보기 창 · 창 열림 → 부제 ‘지금 표에 보이는 오류 행 중 자동으로 고칠 수 있는 n건입니다. 그중 m건은 고쳐도 검사를 통과하지 못해 고르지  |
| BH-excel-import-096 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 미리보기 창 · 규칙 칩 클릭(대상 규칙이 2개 이상일 때만 보임) → 그 규칙의 대상만 표시, 칩 포커스 유지 |
| BH-excel-import-097 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 미리보기 창 · 행 체크박스 · 머리 체크박스(보이는 대상 모두) 변경 → 고른 행이 바뀌고 머리 체크박스는 전부/일부(중간 상태)/없음 표시 |
| BH-excel-import-098 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 미리보기 창 · 고른 행 수 변화(자동) → 적용 버튼 문구 ‘n건 적용(다른 규칙 m건 포함)’, 하나도 없으면 ‘적용할 행을 고르세요’ + 흐리게 |
| BH-excel-import-099 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 미리보기 창 · 버튼 ‘n건 적용’ 클릭 → 창이 닫히고 고른 행을 고쳐 다시 판정. 2건 이상이면 ‘방금 바꾼 행만’ 보기로 전환. 토스트 ‘자동 수 |
| BH-excel-import-100 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 자동 수정 · 찾아 바꾸기 창 · 버튼 ‘취소’ 또는 Esc → 아무것도 바꾸지 않고 창이 닫히며 연 버튼으로 포커스가 돌아감 |
| BH-excel-import-101 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 창 열림 → 범위 문구 ‘지금 표에 보이는 n행이 대상입니다(필터 적용 중). 결재 중·충돌·파일에서 빠짐 m행은 바꾸지 않습니다. {계산 칸 |
| BH-excel-import-102 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 찾을 값 · 바꿀 값 입력 → 바뀔 칸 미리보기(행 · 칸 · 지금 값(찾은 글자 강조) · 바뀔 값 · 검사)와 요약 ‘n칸(m행)을 바꿉니 |
| BH-excel-import-103 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 칸 선택 · ‘칸 전체가 같을 때만’ · ‘대소문자 구분’ 변경 → 범위 줄 ‘범위: {칸} · 칸 전체 일치/일부 일치 · 대소문자 구분/무 |
| BH-excel-import-104 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 건너뜀 · 짝짓기 키 칸(항목 ID 있는 행의 이름 · 사전 코드값)이 맞음 → 그 칸은 ‘건너뜀 · 짝짓기 키라 바꾸지 않음’ |
| BH-excel-import-105 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 건너뜀 · 바꾼 값이 칸 형식 검사(빈 값 · 이름 규칙 · 타입 · 길이 등)에 실패 → ‘건너뜀 · {검사 문구}’ |
| BH-excel-import-106 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 건너뜀 · 두 바꿈이 유일해야 하는 값(이름 · 단어 약어 · 같은 코드의 코드값)으로 겹침 → ‘건너뜀 · 바꾼 값끼리 겹침’ |
| BH-excel-import-107 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 건너뜀 · 바꾸면 행이 결재 재검사에 막힘 → 정상 행은 ‘건너뜀 · 바꾸면 오류 · {사유}’, 이미 오류인 행은 ‘건너뜀 · 아직 오류 · |
| BH-excel-import-108 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 바뀔 칸이 200칸을 넘음 → 앞 200칸만 보여 주고 ‘앞 200칸만 보여 줍니다 — 나머지 n칸도 같은 규칙으로 바뀝니다. 칸이나 필터로  |
| BH-excel-import-109 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 찾을 값 칸에서 Enter → 아무것도 바꾸지 않음(일괄 변경은 버튼으로만) |
| BH-excel-import-110 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 찾아 바꾸기 창 · 버튼 ‘n칸 바꾸기’ 클릭 → 바꿀 칸이 없으면 ‘바꾸기’ 흐리게. 누르면 창이 닫히고 바꾼 뒤 다시 판정, 여러 행이면 ‘방금 바꾼 행만’  |
| BH-excel-import-111 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 요약 · 6단계 진입 → 요약표: 신청 대상(등록·변경) · 사용 중지 신청 · 보류 · 오류로 제외 · 후보 미선택으로 제외(있을 때) · 변경 |
| BH-excel-import-112 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 6단계 진입 → 바구니 안내 배너(‘[바구니로 보내기]는 신청할 행을 내 바구니에 담습니다…’) |
| BH-excel-import-113 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · DA 역할도 가진 사용자가 6단계 진입 → 자기 승인 안내 — 허용이면 ‘DA 역할도 있어 이 문서를 직접 승인하면 자기 승인입니다(사유 필수 · 감사 |
| BH-excel-import-114 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 대상에 경고 행이 있을 때 → 체크박스 ‘경고 n건을 확인했습니다 — {행}행 {이름}: {경고} · …’ 표시. 체크 전에는 [신청] 막힘 +  |
| BH-excel-import-115 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 사유 · 신청 사유가 비었거나 공백뿐 → [신청] 흐리게 + ‘사유를 입력해야 합니다’, 칸 aria-invalid. 라벨에 ‘1~1,000자’  |
| BH-excel-import-116 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 결재선 · 6단계 진입 → 결재선 미리보기 ‘신청(나 · 지금) → DA 승인(필수) → 최종 승인(기관 담당자 · 기관 설정 사용 중)’. 사전 신청 |
| BH-excel-import-117 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 막힘 · 검증 뒤 검수 기준 · 사전이 바뀐 묶음 → [신청] 막힘 + ‘검증 뒤 기준이 바뀌었습니다 — [다시 검증] 후 신청하세요’ |
| BH-excel-import-118 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 막힘 · 사용 중지 신청 행에 사유가 없음 → [신청] 막힘 + ‘사용 중지 신청 행의 사유를 입력하세요(결과 검토 단계)’ |
| BH-excel-import-119 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 막힘 · 신청 대상 + 사용 중지가 0건 → [신청] 막힘 + ‘신청할 행이 없습니다’ |
| BH-excel-import-120 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 하단 바 · 버튼 ‘바구니로 보내기’ 클릭 → 신청 대상 행을 바구니 항목(출처 ‘엑셀 {파일} · {ID} {행}행’)으로 담고 토스트 ‘바구니에 n |
| BH-excel-import-121 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 하단 바 · 버튼 ‘n건 신청’(코드값: ‘n행(결재 항목 m) 신청’) 클릭 → 결재 문서(사전 · 엑셀 일괄)가 만들어지고 approvals.htm |
| BH-excel-import-122 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 · 화면을 연 사이 검수 기준 · 사전이 바뀐 뒤 [신청] → 신청하지 않고 토스트 ‘검증한 뒤 검수 기준이 vX → vY로(또는 사전이) 바뀌었 |
| BH-excel-import-123 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 · [신청] 시 결재 재검사에서 막힐 항목이 있음 → 신청하지 않고 그 행을 오류로 돌려 5단계 오류 필터로 열고 토스트 ‘결재 재검사에서 막힐  |
| BH-excel-import-124 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 6단계 · 신청 · [신청] 시 진행 중인 다른 신청과 겹침 → 토스트 ‘진행 중인 다른 신청과 겹치는 행이 있습니다 — {항목}. 결과 검토에서 그 행을 다시  |
| BH-excel-import-125 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 저장 · 신청 · 다른 탭에서 이 묶음을 신청 · 변경한 뒤 저장 또는 신청 → 저장 · 신청하지 않고 토스트 ‘{ID}가 다른 탭에서 바뀌었습니다({상태}) — |
| BH-excel-import-126 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 저장 · 신청 · 바구니 · 다른 탭에서 사용자가 바뀐 뒤 저장 · 신청 · 바구니로 보내기 → 처리하지 않고 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 { |
| BH-excel-import-127 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 이어서 작업 배너 · 주소 ?resume={내 임시 저장 · 보완 묶음} → 5단계로 바로 열리고 배너 ‘{ID} · {파일} 이어서 작업 — {신청} {단계}: |
| BH-excel-import-128 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 이어서 작업 배너 · 주소 ?resume={결재 중 · 반영 완료 묶음} → 배너 ‘{ID} · {파일} — {신청} {단계}. 신청된 묶음은 조회 전용입니다(결 |
| BH-excel-import-129 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 이어서 작업 배너 · 주소 ?resume={다른 사람이 올린 묶음} → 배너 ‘{ID} — {이름}이 올린 묶음이라 열람만 할 수 있습니다.’ 조회 전용 |
| BH-excel-import-130 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 이어서 작업 배너 · 주소 ?resume= · ?verify= 에 없는 ID · 볼 수 없는 ID · 빈 값 → 1단계로 열리고 배너 ‘{ID} 업로드를 찾을 수 |
| BH-excel-import-131 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 반영본 확인 배너 · 주소 ?verify={최종 승인된 묶음} — 현재 사전과 모두 같음 → 5단계로 열리고 성공 배너 ‘반영본 재업로드 확인 — {ID}의 반영 |
| BH-excel-import-132 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 반영본 확인 배너 · 주소 ?verify= — 현재 사전과 다른 행이 있음 → 경고 배너 ‘n행이 현재 사전과 다릅니다 — 반영 뒤 사전이 다시 바뀌었습니다. 왕 |
| BH-excel-import-133 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 반영본 확인 배너 · 주소 ?verify={아직 반영 안 된 묶음 · 제출 행 상세가 없는 묶음} → ‘{ID}는 아직 반영 완료된 묶음이 아닙니다({단계}) — |
| BH-excel-import-135 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 조회 전용 배너 · 사전 신청 권한 없는 사용자가 새 업로드로 열기 → 배너 ‘조회 전용 — {이름}님 역할은 사전 신청 권한이 없어 검증 결과 보기까지만 할 수 |
| BH-excel-import-136 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 다시 검증 배너 · 검증 뒤 검수 기준 · 사전이 바뀐 내 묶음을 열기 → 배너 ‘다시 검증하세요 — 이 묶음을 검증한 뒤 검수 기준이 vX → vY로(또는 사전 |
| BH-excel-import-137 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 다시 검증 배너 · 버튼 ‘다시 검증’ 클릭 → 신규 · 변경 · 보류 · 오류 행을 현재 기준으로 다시 판정(고친 값 유지), 배너 사라짐, 토스트 ‘현재 기준 |
| BH-excel-import-139 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 이어서 작업 배너 · 다음 단계 · 주소 ?resume={결재 중 · 반영 완료 묶음} 또는 ?verify={반영 완료 묶음} — 이 시스템 model.edit가 |
| BH-excel-import-140 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 머리 · 화면 열기 → 화면 제목 · 탭 제목 ‘사전 엑셀 일괄’(모델 엑셀 가져오기(정의서)와 구분 — B-4) |
| BH-home-001 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 머리 · 홈 열기 → 제목 ‘홈’ 옆에 오늘 날짜 ‘M/D(요일)’ |
| BH-home-002 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 머리 · 오른쪽 · 링크 ‘공통표준 {n}차({판})’ 클릭 → std-common.html로 이동(툴팁 ‘공통표준 · 행정표준코드 화면 열기’). 판은 공통표준 |
| BH-home-003 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 머리 · 오른쪽 · 링크 ‘기관 사전 제정 N차’ 클릭 → dict-history.html로 이동, N은 마지막 공표 차수 |
| BH-home-004 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 긴급 배너 · 내 차례 결재 중 기한(SLA) 넘긴 것이 있을 때 → 맨 위 빨간 배너 ‘기한 넘긴 결재 N건’ + [결재함 열기](approvals.html?b |
| BH-home-005 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 긴급 배너 · 내 차례 기한 넘김은 없고 보완 필요한 내 신청이 있을 때 → 배너 ‘보완 필요한 내 신청 N건’ + 1건이면 [{신청번호} 열기](approval |
| BH-home-006 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 긴급 배너 · 위 둘이 없고 Admin이며 기관 전체 기한 넘긴 결재가 있을 때 → 배너 ‘기관 전체 기한 넘긴 결재 N건’ + [오래 머무는 결재 보기](#st |
| BH-home-007 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 처리할 일이 하나 이상일 때 → 표(할 일 · 건수 · 가장 오래 · 상태 · 바로 가기)에 건수 0보다 큰 항목만, 급한 순서로. 가장 오래 없 |
| BH-home-008 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 오늘 할 일 · 처리할 일이 모두 0건일 때 → 섹션이 한 줄로 접히고 ‘처리할 일이 없습니다’(툴팁 ‘문제 없음: …’) |
| BH-home-009 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · admin.confirm 권한 + 내가 확인할 관리 변경 요청이 있을 때 → ‘관리 변경 확인 요청’ N건 · 상태 ‘7일 안 확인’ ·  |
| BH-home-010 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · DA · 기관 담당자 또는 나에게 위임한 사람이 있을 때 → ‘결재 대기 · 내 차례’ N건 · 가장 오래 일수 · 기한 넘김 있으면 ‘기 |
| BH-home-011 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · DA일 때 → ‘후보 큐 · 판단 대기’ N건 · [후보 큐](candidates.html) |
| BH-home-012 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · DA이고 재검사 실패 이력이 있는 진행 중 문서가 있을 때 → ‘재검사 실패 · 신청자 보완’ N건 · ‘실패’ · 첫 문서 번호 링크 |
| BH-home-013 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · Admin일 때 — 역할 요청 → ‘역할 요청’ N건, 있으면 첫 요청자 이름(settings.html?user=…), 없으면 ‘사용자·역 |
| BH-home-014 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 오늘 할 일 · 행 · Admin일 때 — 7일 안 만료 계정 → ‘7일 안 만료 계정’ N건 · ‘{이름} D-n · …’ · [사용자 · 역할](setting |
| BH-home-015 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · Admin이고 내가 낸 관리 변경이 확인 대기일 때 → ‘기관 담당자 확인 대기 · 내 신청’ N건 · [확인 요청] |
| BH-home-016 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · Admin이고 결재할 사람이 없는 시스템이 있을 때 → ‘결재 공백 — 처리할 사람이 없는 시스템’ N건 · 시스템 이름 · [사용자 ·  |
| BH-home-017 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · Admin일 때 — 기관 전체 기한 넘김 → ‘기한 넘긴 결재 · 기관 전체’ N건 · ‘{SLA}일 넘김’ · [오래 머무는 결재](#s |
| BH-home-018 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · 내 계정 사용 기한이 14일 이하로 남았을 때 → ‘내 계정 사용 기한 D-n ({날짜})’ · 진행 중 내 신청 수 · ‘남은 일: 진행 |
| BH-home-019 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · 역할이 없거나 감리만 있을 때 → 조회만: ‘조회 — 표준 사전’(사전 항목 수 · [표준 사전]). 감리: ‘감리 — 끝난 결재 문서’( |
| BH-home-020 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · 모델러일 때 — 미준수 → ‘미준수 · 내 업무 영역’ 미준수 수 · 첫 미준수 영역의 [표준 맞추기](standardize.html?ar |
| BH-home-021 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · 모델러이고 작업 중 영역에 끝나지 않은 연결 신청이 있을 때 → ‘확정 전 완료할 연결 신청’ N건 · 첫 신청 번호 링크 |
| BH-home-022 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오늘 할 일 · 행 · 반려 · 회수된 내 신청 → ‘보완 필요 · 내 신청’ N건 · ‘반려·회수’ · 첫 문서 링크(없으면 [내 신청]) |
| BH-home-023 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 표 그려짐 → 영역 · 시스템(DBMS) · 단계(검토 · 확정 태그, 그 밖은 작업 · 표준 맞추기 · 확정 신청 전) · 준수율 · 미준수(없으 |
| BH-home-024 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 모델러로 볼 때 → 담당 시스템의 영역만 표시. 다른 역할은 전체 영역 |
| BH-home-025 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 보여 줄 영역이 없을 때 → ‘담당 업무 영역이 없습니다.’ |
| BH-home-026 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 다음 행동 · 영역 상태별 → 검토 중 → 결재 문서 번호 링크 + 기한 넘김이면 빨간 일수, 아니면 ‘{단계} N일’ / 확정 → [다음 버전 시 |
| BH-home-027 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 준수율 · 준수율 계산 → 정수 % + 막대, 목표선(기관 목표, 기본 90%) 표시, 목표 미만이면 막대가 경고 색. 편집 중 영역은 끝난 연결  |
| BH-home-028 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 표 아래 → ‘막대의 세로 눈금은 목표 준수율 N%입니다. 준수율은 검수 기준 v{판}로 계산합니다’ + 꺼 둔 규칙이 있으면 그 안내 |
| BH-home-029 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 링크 ‘시스템 홈’ 클릭 → system.html로 이동 |
| BH-home-030 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 현황 · DA · 기관 담당자 · Admin으로 볼 때 → 표(항목 · 값 · 기준 · 판정): 표준 준수율(목표 N%, ‘N%p 부족’/‘충족’) · 기한 넘긴 |
| BH-home-031 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 현황 · 항목 링크 클릭 → 표준 준수율 · 확정된 업무 영역 → #areas, 기한 넘긴 결재 · 기관 전체 → #stale, 진행 중 결재 → DA · 기관  |
| BH-home-032 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 현황 · 왼쪽 칸 폭이 좁을 때 → ‘기준’ 열이 숨고 기준이 값 아래 작은 글씨로 접힘 |
| BH-home-033 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 신청 · 진행 중 · 보완 필요 신청이 있을 때 → 표(신청번호 · 단계 · 머문 일)에 보완 필요가 먼저, 진행 중만 머문 일수. 번호 툴팁은 제목, 누르면 |
| BH-home-034 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 신청 · 진행 중인 신청이 없을 때 → ‘진행 중인 신청이 없습니다.’ |
| BH-home-035 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 신청 · 완료 신청이 있을 때 → ‘완료 N건: ’ + 최근 3건 번호 끝 4자리 링크 |
| BH-home-036 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 신청 · 링크 ‘전체’ 클릭 → approvals.html?box=mine으로 이동 |
| BH-home-037 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 후보 · 모델러이고 내가 등록한 후보가 있을 때 → 후보 이름(candidates.html?c=…) · 종류 · 상태(등록 완료 / 판단 대기 / 그 밖 진행 |
| BH-home-038 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 흐름 · DA · 기관 담당자 · Admin으로 볼 때 → 가로 막대 ‘DA 승인 대기 · 최종 승인 대기 · 완료 · 반려·회수’ 건수(대기 단계는 평균  |
| BH-home-039 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 흐름 · 대기 단계 평균 머문 일수가 SLA 이상일 때 → 가장 느린 단계 막대 강조 + 머리에 ‘병목 {단계} N.N일’ 태그 |
| BH-home-040 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 막힘 사유 · 반려 · 재검사 실패 사유와 진행 중 사전 신청 검사 문제가 있을 때 → 유형별 묶음 상위 5개를 문서 수 순으로, 실제 문구와 문서 번호 링크(최 |
| BH-home-041 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 막힘 사유 · 막힌 신청이 없을 때 → ‘막힌 신청이 없습니다.’ |
| BH-home-042 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 막힘 사유 · 링크 ‘검수 기준’ 클릭 → rules.html로 이동 |
| BH-home-043 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 오래 머무는 결재 · DA · 기관 담당자 · Admin으로 볼 때 → 진행 중 결재 상위 5건(번호 · 단계 · 일수, 기한 넘김은 빨간 태그), 없으면 ‘진행 |
| BH-home-044 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 사전 변경 · 최근 6주 · DA · 기관 담당자 · Admin으로 볼 때 → 주별 사전 변경 수 막대 6개, 공표가 있던 주는 강조 + ‘공표’. [변경 내역] |
| BH-home-045 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 내 결재 · 기한 넘김 · model.edit 권한이 없을 때 → 맨 앞 섹션: 내 차례(+Admin은 기관 전체 기한 넘김) 최대 5건 — 문서 · 제목(넘치면 |
| BH-home-046 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 내 결재 · 기한 넘김 · 5건을 넘을 때 / 하나도 없을 때 → ‘나머지 N건 결재함에서 보기’ 링크 / ‘내 차례 결재와 기한 넘긴 결재가 없습니다.’ |
| BH-home-047 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 내 결재 · 기한 넘김 · 섹션 아래 → ‘모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.’ |
| BH-home-048 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 모델 트리 · model.edit 없고 사용자가 트리 접기를 고른 적 없을 때 → 왼쪽 모델 트리가 접힌 채 시작. 한 번 펼치거나 접으면 그 선택을 따름 |
| BH-home-049 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사전 구축 순서 · DA이고 닫은 적 없을 때 → 안내 카드 ‘사전 구축 순서’: 도메인그룹(‘즉시 저장’) → 분류(‘신청 후 반영’) → 단어 · 도메인 ·  |
| BH-home-050 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사전 구축 순서 · 버튼 ‘다시 보지 않기’ 클릭 → 카드가 사라지고 토스트 ‘사전 구축 순서 안내를 닫았습니다’, 사용자별로 기억해 다시 보이지 않음 |
| BH-home-051 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 배치 · 대표 역할별 화면 구성 → 모델러: 왼쪽 오늘 할 일 · 업무 영역, 오른쪽 내 신청 · 내 후보. DA: 왼쪽 오늘 할 일 · 구축 순서 · 업무 영역 |
| BH-home-052 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 업무 영역 · 다음 행동 · 엔터티가 없는 영역 — 편집 권한(model.edit)이 없는 사용자 → [모델 엑셀 가져오기] · [모델 시작]을 숨기고 ‘모델 없 |
| BH-home-053 | BH | P4 | T-P1-09, P4:사업 · 두 사람 확인 | 테스트 없음 | 할 일 카드(Admin) · 다른 사용자의 이름 · 부서 수정 요청이 있을 때 → ‘이름 · 부서 수정 요청 {n}’ 카드, 바로가기는 첫 요청자의 설정 › 사용 |
| BH-import-001 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 머리 경로 · 화면 열기 → 경로 첫 칸에 현재 시스템 이름(system.html로 이동) |
| BH-import-002 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 머리 · 가져올 형식 · ‘엑셀 정의서’ 클릭 → import-excel.html(들어온 영역이 있으면 ?area=)로 이동. ‘DDL’이 눌린 상태로 표시 |
| BH-import-003 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 머리 아래 배너 · 모델러 역할이 없는 사용자가 열 때 → ‘조회 전용 — DDL 가져오기는 모델러 역할만 할 수 있습니다.’, [가져오기] 흐리게(읽기 · 미리 |
| BH-import-004 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 머리 아래 배너 · 모델러이지만 현재 시스템이 담당 시스템이 아닐 때 → ‘조회 전용 — 내 담당 시스템에 <시스템>이/가 없어 가져오기를 할 수 없습니다. 담당 |
| BH-import-006 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 입력 · 도구줄 · ‘.sql 파일 선택’ 클릭 후 파일 고르기 / ‘예시 불러오기’ · ‘잘못된 예시’ 클릭 → 고른 .sql(.ddl · .txt) 파 |
| BH-import-007 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 입력 · 도구줄 · ‘읽기’ 클릭 → 버튼이 잠깐 진행 중 표시 후 DDL 칸 내용을 읽어 오른쪽 미리보기를 다시 그린다 |
| BH-import-008 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 규칙 · DDL을 읽을 때 → CREATE TABLE 블록마다 테이블(스키마 접두 무시, 여는 괄호 뒤 ‘-- 주석’은 테이블 논리명, 없으면 물리명), 컬 |
| BH-import-009 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 규칙 · 컬럼 형식으로 읽을 수 없는 줄 → 오류 행 ‘<테이블>: 읽을 수 없는 줄 — <줄 앞 40자>’를 미리보기 아래에 빨간 행으로 표시(테이블은 읽 |
| BH-import-010 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 규칙 · CREATE TABLE 문이 하나도 없을 때 → 오류 행 ‘CREATE TABLE 문을 찾지 못했습니다’, 상태 배지 ‘읽기 실패’, [가져오기]  |
| BH-import-011 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 미리보기 · 머리 · 읽기 결과 → 상태 배지: 테이블 없이 오류만 ‘읽기 실패’, 테이블과 오류 ‘일부 경고’, 오류 없음 ‘읽음’. 오른쪽에 ‘테이블 N |
| BH-import-012 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 미리보기 · 표 · 읽기 결과 → 테이블마다 ‘물리명 · 논리명 · 컬럼 수 · PK(체크/—) · FK 수 · 점검(정상 / PK 없음)’. PK 없는 테 |
| BH-import-013 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 읽기 결과가 바뀔 때 → 테이블이 있으면 버튼 이름 ‘N개 테이블 가져오기’ + 주 버튼으로 강조(읽기 버튼은 보통으로), 없거나 권한이 없으면 |
| BH-import-014 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 가져올 위치 · ‘새 업무 영역’ / ‘기존 업무 영역에 추가’ 선택 → 새 업무 영역이면 ‘새 업무 영역 이름 *’ 칸이 보이고 영역 선택은 흐리게, 기존이면  |
| BH-import-015 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 가져올 위치 · 기존 업무 영역 · 화면 열기 → 영역마다 ‘이름 · v버전’, 작업 중이 아닌 영역은 흐리게 + ‘(편집 불가)’. 들어온 영역(?area=)이 |
| BH-import-016 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 새 업무 영역 이름을 비우고 ‘가져오기’ → 토스트(오류) ‘새 업무 영역 이름을 입력하세요’, 이름 칸으로 초점. 같은 이름 중복 검사는 이  |
| BH-import-017 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 기존 영역이 실행 순간 편집할 수 없는 상태일 때 ‘가져오기’ → 토스트(오류) ‘그 업무 영역은 지금 편집할 수 없습니다’, 가져오지 않음 |
| BH-import-018 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 다른 탭에서 로그인 사용자가 바뀐 뒤 ‘가져오기’ → 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세 |
| BH-import-019 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 새 업무 영역으로 ‘N개 테이블 가져오기’ 클릭 → 그 이름으로 업무 영역(v1 작업 버전)을 만들고 standardize.html?area=< |
| BH-import-020 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · 기존 업무 영역으로 ‘N개 테이블 가져오기’ 클릭 → 고른 영역 작업 버전에 가져온 테이블 · 관계를 덧붙여 저장(기존 배치 오른쪽, 수정 번호 |
| BH-import-021 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 가져오기 · 모델 생성 규칙 · 가져온 구조로 모델을 만들 때 → 테이블 분류는 _M → 기본, _D → 내역, 그 밖 → 코드 계열(K). 3열 격자로 배치.  |
| BH-import-022 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 아래 고정 줄 · ‘취소’ 클릭 → model.html(들어온 영역이 있으면 ?area=)로 이동 |
| BH-import-023 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 읽기 미리보기 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → DDL 주석에서 읽은 테이블 논리명 · 읽을 수 없는 줄의 원문 · 업무 영 |
| BH-import-024 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 미리보기 · 테이블 줄 · 지운 테이블과 물리명이 같을 때 → ‘지운 테이블은 원래 엔터티로 되살립니다’ 안내 + 라디오 ‘원래 엔터티로 되살려 DDL 값 |
| BH-import-025 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 미리보기 · 테이블 줄 · 같은 물리명 테이블이 이미 있을 때 → ‘건너뜀 — 이미 있음’ + [파일과 다른 점 n] — 추가만 하고 기존 테이블은 바꾸지 |
| BH-import-026 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 가져오기 완료 화면 · 가져오기 이력 · [가져오기] → 엑셀과 같은 규칙 — ‘가져오기 직전’ 시점 · 묶음 id · 완료 화면(추가 · 되살림 · 건너 |
| BH-import-027 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | DDL 가져오기 완료 화면 · 가져오기 이력 · [가져오기 취소] → 그 묶음이 만든 것만 지운 항목으로(확정 전 언제든 · 다른 편집 뒤에도), 감사 ‘DDL  |
| BH-import-028 | BH | P5 | P5:DDL 가져오기 | 테스트 없음 | 대상 시스템 · 삭제 · 사용 중지된 시스템이거나 요청한 시스템과 다른 시스템으로 열렸을 때 → 가져오기 · 가져오기 취소 막음 + ‘요청한 시스템(X)은 … — |
| BH-import-excel-001 | BH | P2 | T-P2-303 | 실행 결과 없음 | 머리 경로 · 화면 열기 → 경로에 현재 시스템 이름, 누르면 system.html?system=<코드>. 화면 제목 · 탭 제목 ‘모델 엑셀 가져오기(정의서)’ |
| BH-import-excel-002 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | 머리 · 가져올 형식 · ‘DDL’ 클릭 → import.html(들어온 영역이 있으면 ?area=)로 이동. ‘엑셀 정의서’가 눌린 상태로 표시 |
| BH-import-excel-003 | BH | P2 | T-P2-303 | 실행 결과 없음 | 단계 표시줄 · 단계가 바뀔 때 → ‘파일 · 가져올 위치 · 검사 · 미리보기 · 완료’ 중 현재 단계 강조(aria-current=step), 지난 단계는 체 |
| BH-import-excel-004 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | 아래 고정 줄 · ‘취소’ 클릭 → model.html(들어온 영역이 있으면 ?area=)로 이동. ④ 완료에서는 숨김. [이전]은 ① · ④에서 숨김, [다음] |
| BH-import-excel-005 | BH | P3 | T-P2-303, P3:사전 엑셀 일괄 | 테스트 없음 | ① 파일 · 양식 내려받기 · ‘양식 내려받기 (.xlsx)’ 클릭 → ‘테이블설계_양식_<시스템코드>.xlsx’ 내려받기: ‘테이블 설계’ 시트(14열 머리글  |
| BH-import-excel-006 | BH | P2 | T-P2-303 | 테스트 없음 | ① 파일 · 오류 배너 · 엑셀 처리 라이브러리를 불러오지 못했을 때 양식 내려받기 · 파일 올리기 → 화면 위 오류 배너 ‘엑셀 라이브러리를 불러오지 못했습니다 |
| BH-import-excel-007 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ① 파일 · 올리기 영역 · 영역 클릭 또는 초점 상태에서 Enter · Space → 파일 고르기 창(.xlsx만)이 열린다. 고른 파일을 읽는다 |
| BH-import-excel-008 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ① 파일 · 올리기 영역 · 파일 끌어 오기 · 놓기 → 끌어 오는 동안 영역 강조, 벗어나면 해제. 놓으면 첫 파일을 읽는다 |
| BH-import-excel-009 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 파일 · 검증 · .xlsx가 아닌 파일 → 오류 배너 ‘‘<파일>’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’ |
| BH-import-excel-010 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 파일 · 검증 · 10MB를 넘는 파일 → 오류 배너 ‘‘<파일>’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요’ |
| BH-import-excel-011 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ① 파일 · 읽기 · 파일 읽는 중 → 영역 안 상태 문구 ‘‘<파일>’ 읽는 중…’. 읽는 사이 다른 파일을 고르면 늦게 끝난 앞 파일 결과는 버린다 |
| BH-import-excel-012 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ① 파일 · 읽기 · 파일을 읽지 못하거나 엑셀로 해석할 수 없을 때 → 읽기 실패면 ‘‘<파일>’을(를) 읽지 못했습니다 — 파일을 닫고 다시 고르세요’, 해석 |
| BH-import-excel-014 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 파일 · 읽기 성공 · 파일을 읽었을 때 → ② 가져올 위치로 이동, 제목 옆 ‘— <파일 이름>’. 새 업무 영역 이름 칸이 비었거나 자동값이면 파일 이름에 |
| BH-import-excel-015 | BH | P3 | T-P2-303, P3:사전 엑셀 일괄 | 테스트 없음 | ① 읽기 규칙 · 시트 · 통합 문서를 읽을 때 → ‘ERD’ · ‘작성가이드’ · ‘검사 요약’ 시트(머리글에 테이블 물리명 없으면)와 빈 시트는 건너뛴다. 머 |
| BH-import-excel-016 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 읽기 규칙 · 시트 · ‘인덱스’ 시트가 있을 때 → 경고 ‘인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요’ |
| BH-import-excel-017 | BH | P3 | T-P2-303, P3:사전 엑셀 일괄 | 테스트 없음 | ① 읽기 규칙 · 머리글 · 필수 열(테이블 물리명 · 컬럼 물리명 · 컬럼 논리명 · 컬럼 타입)이 없는 시트 → 빠진 열마다 오류 ‘필수 열 ‘<열>’이 없습 |
| BH-import-excel-018 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 읽기 규칙 · 예전 양식 · 표준용어 · 원천 열이 있는 예전 18열 양식 → 경고 ‘예전 양식으로 읽었습니다 — 테이블 물리명이 빈 행은 바로 위 테이블에  |
| BH-import-excel-019 | BH | P2 | T-P2-303 | 실행 결과 없음 | ① 읽기 규칙 · 읽을 데이터 행이 하나도 없을 때 → 오류 ‘테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요’ |
| BH-import-excel-020 | BH | P2 | T-P2-303 | 실행 결과 없음 | ② 가져올 위치 · ‘새 업무 영역’ / ‘기존 업무 영역’ 선택 → 새 업무 영역이면 ‘업무 영역 이름 *’ 칸, 기존이면 업무 영역 선택과 안내 ‘추가만 —  |
| BH-import-excel-021 | BH | P2 | T-P2-303 | 실행 결과 없음 | ② 가져올 위치 · 기존 업무 영역 목록 · 화면 열기 → 영역마다 ‘이름 · v버전’, 결재 중 · 확정본 · 편집 권한 없는 영역은 흐리게 + ‘(결재 중)’ |
| BH-import-excel-022 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ② 가져올 위치 · 경고 배너 · 들어온 영역이 잠겨 있거나 편집 권한이 없을 때 → 경고 ‘들어온 영역 ‘<이름>’은(는) <이유>이라 올릴 수 없습니다 — 새 |
| BH-import-excel-023 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ② 가져올 위치 · 편집할 수 있는 영역이 하나도 없을 때 → ‘기존 업무 영역’ 선택지 흐리게 + ‘편집할 수 있는 업무 영역이 없습니다’ |
| BH-import-excel-024 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ② 가져올 위치 · 새 이름 · 이름을 비우고 ‘다음: 검사 · 미리보기’ → 칸 아래 ‘이름을 입력하세요’, 칸 오류 표시 · 초점, 단계 이동 없음 |
| BH-import-excel-025 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ② 가져올 위치 · 새 이름 · 이 시스템에 같은 이름(보관함 포함)이 있을 때 ‘다음’ → 칸 아래 ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함 |
| BH-import-excel-026 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ② 가져올 위치 · 기존 영역 · 고른 영역을 지금 올릴 수 없을 때 ‘다음’ → ‘이 업무 영역은 지금 올릴 수 없습니다’, 영역 선택으로 초점 |
| BH-import-excel-027 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | ② 가져올 위치 · ‘다음: 검사 · 미리보기’ 클릭(통과) → ③으로 이동해 고른 위치 기준으로 검사, ‘문제’ 탭으로 연다(오류 없이 다른 영역 참조가 있으면 |
| BH-import-excel-028 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | 아래 고정 줄 · ‘이전’ 클릭 → ③에서는 ②로, ②에서는 ①로 돌아간다 |
| BH-import-excel-029 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 테이블 · 새 양식에서 테이블 물리명이 빈 행 → 오류 ‘테이블 물리명은 모든 행에 반복해서 씁니다’ |
| BH-import-excel-030 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 테이블 · 테이블 물리명이 대소문자만 다른 행 → 오류 ‘‘A’과 ‘B’이 대소문자만 다릅니다’. 두 테이블 모두 테이블 탭 ‘중복 — 등록 불 |
| BH-import-excel-031 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 테이블 · 같은 테이블인데 논리명 · 설명이 첫 행과 다를 때(새 양식은 빈칸도 비교) → 경고 ‘‘<표>’의 논리명이 N행(‘<값>’)과 다릅 |
| BH-import-excel-032 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 컬럼 · 컬럼 물리명이 빈 행 → 오류 ‘컬럼 물리명이 비어 있습니다’ |
| BH-import-excel-033 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 컬럼 · 같은 테이블에 컬럼 물리명이 겹칠 때(대소문자 무시) → 오류(막음) ‘컬럼명 <표>.<컬럼> — N행 · M행 중복(물리명 일치)’. |
| BH-import-excel-034 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 컬럼 · 컬럼 논리명 · 컬럼 타입이 빈 행 → 오류 ‘컬럼 논리명이 비어 있습니다’ / ‘컬럼 타입이 비어 있습니다’(필수 칸 — 막음) |
| BH-import-excel-035 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 길이 · 길이 · 소수점 자리수가 숫자가 아니거나, 길이가 필요한 타입에 길이가 없을 때 → 경고 ‘길이 · 소수점 자리수가 숫자가 아닙니다 — |
| BH-import-excel-036 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 타입 · 시스템 데이터타입 매핑에 없는 타입 → 경고 ‘‘<타입>’은(는) 이 시스템(<DB>)의 데이터타입 매핑에 없는 타입입니다 — 그대로  |
| BH-import-excel-037 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 이름 · 컬럼 · 테이블 물리명이 DB 이름 길이를 넘거나 예약어일 때 → 경고 ‘N자를 넘습니다(<DB> 이름 길이)’(Oracle · Tib |
| BH-import-excel-038 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · PK · 필수 · PK · 필수 칸이 Y/빈칸(예 · O · 1 · TRUE · YES / N · 아니오 · X · 0 · FALSE · NO  |
| BH-import-excel-039 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | ③ 검사 규칙 · PK · PK 컬럼이 없는 테이블 → 경고 ‘<표>에 PK가 없습니다’ |
| BH-import-excel-040 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 참조 · 참조 테이블 · 참조 컬럼 중 하나만 적은 행 → 경고 ‘참조 테이블과 참조 컬럼을 함께 입력하세요 — 관계 없이 컬럼만 가져옵니다(모 |
| BH-import-excel-041 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 참조 · 참조 테이블을 이 파일 · 대상 영역(병합) · 같은 시스템 다른 영역 어디서도 못 찾을 때 → 경고 ‘참조 테이블 ‘<표>’이 이 파 |
| BH-import-excel-043 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 참조 · 참조 컬럼이 부모에 없거나 PK가 아닐 때 → 경고 ‘참조 컬럼 ‘<컬럼>’이 ‘<부모>’에 없습니다 — 관계 없이 컬럼만 가져옵니다( |
| BH-import-excel-044 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 참조 · FK 컬럼과 부모 PK의 타입 계열(문자 · 숫자 · 일시)이 다르거나, 어느 한쪽 계열을 판정할 수 없을 때(미인식 타입) → 경고  |
| BH-import-excel-045 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 참조 · 복합 PK 부모의 키를 일부만 참조할 때 → 경고 ‘‘<부모>’의 PK N개 중 일부만 참조합니다(빠진 키: <키 목록>) — 관계 없 |
| BH-import-excel-046 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 다른 영역 참조 · 부모가 같은 시스템 다른 영역에만 있을 때 → 그 영역 확정본에 있으면 참조 관계 후보(기본 ‘참조로 가져오기’ 체크). 확 |
| BH-import-excel-047 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 엔터티 추가 관계 · 기존 영역(추가만)에서 관계의 자식이 ‘이미 있음’이거나 부모가 대상 영역 기존 엔터티일 때 → 자식이 이미 있으면 관계  |
| BH-import-excel-048 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 관계 유형 · 관계를 만들 때 → 자기 참조는 ‘재귀’(비식별 · 없어도 된다, 논리명이 ‘상위’로 시작하면 역할명 ‘상위’), FK가 모두 P |
| BH-import-excel-049 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 실행 결과 없음 | ③ 검사 · 머리 · 검사가 끝났을 때 → 상태 배지 ‘막는 오류 있음 — 가져올 수 없음’ / ‘등록 불가 N — 빼고 추가’(기존 영역에서 이미 있음 · 오류 |
| BH-import-excel-050 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 검사 · 요약 카드 · 다른 영역 참조가 있을 때 ‘다른 영역 참조 N — 고르기’ 클릭 → ‘관계’ 탭으로 바뀌고 탭에 초점 |
| BH-import-excel-051 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 단위 테스트만(E2E 없음) | ③ 검사 · 탭 · 탭 클릭 또는 ← → Home End → ‘문제 N · 테이블 N · 관계 N’(기존 영역이면 ‘추가 계획’ 추가) 탭 전환, 화살표로 이동하 |
| BH-import-excel-052 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 실행 결과 없음 | ③ 검사 · 문제 탭 · 탭 열기 → 오류 → 추가 안 함 → 경고 순, 같은 구분 안에서는 행 순으로 ‘구분 · 시트 · 행 · 열 · 내용’. 구분 = 오류( |
| BH-import-excel-053 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | ③ 검사 · 문제 탭 · ‘행 보기’ 클릭 → 그 엑셀 행의 채워진 값(‘열 이름 값’)이 아래에 펼쳐지고 버튼이 ‘접기’로 바뀜. 다시 누르면 접힘 |
| BH-import-excel-054 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 단위 테스트만(E2E 없음) | ③ 검사 · 테이블 탭 · 탭 열기 → 테이블마다 ‘물리명 · 논리명 · 컬럼 수 · PK · 참조 수 · 점검’. 점검 = ‘이미 있음 — 추가 안 함’(빨강  |
| BH-import-excel-055 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 검사 · 관계 탭 · 탭 열기 → ‘부모(다른 영역 › / 대상 영역 › 표시) → 자식 · FK 컬럼(자식→부모) · 유형 · 선택성 · 처리’. 처리 =  |
| BH-import-excel-056 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 검사 · 관계 탭 · 다른 영역 참조 행의 ‘참조로 가져오기’ 체크 변경 → 선택을 기억한 채 다시 검사해 요약 · 경고 · ‘만들 관계’ 수가 바뀌고 관계  |
| BH-import-excel-057 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 · 추가 계획 탭 · 기존 영역(추가만)을 골랐을 때 → ‘추가 계획 — <영역> vN’: ‘추가할 테이블 N(목록)’, ‘이미 있음 — 추가 안 함 N |
| BH-import-excel-060 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 아래 고정 줄 · 모델러가 담당 시스템이 아니거나 모델러가 아닐 때 → [가져오기] 흐리게 + 빨간 안내 ‘모델러가 담당 시스템에서만 가져올 수 있습니다’ |
| BH-import-excel-061 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 실행 결과 없음 | ③ 아래 고정 줄 · 전체를 막는 오류가 1건 이상일 때(새 업무 영역은 모든 오류, 기존 영역은 파일 자체 오류 — 필수 머리글 없음 · 데이터 없음) → [가 |
| BH-import-excel-062 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 아래 고정 줄 · 새 업무 영역인데 area.create 권한이 없을 때 → [가져오기] 흐리게 + ‘업무 영역을 만들 권한이 없습니다’ |
| BH-import-excel-063 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 아래 고정 줄 · 막는 오류 없이 경고 · 빠지는 테이블만 있을 때 → [가져오기] 사용 가능 + ‘이미 있는 테이블 N개 · 오류 · 중복 테이블 M개는 빼 |
| BH-import-excel-064 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | ③ 검사 · 머리 · ‘검사 결과 표시된 엑셀 내려받기’ 클릭 → ‘<원본 이름>_검사결과.xlsx’ 내려받기: 모든 시트를 그대로 두고 데이터 시트 끝에 ‘검사 |
| BH-import-excel-065 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | ① 읽기 규칙 · 검사 결과 파일을 다시 올릴 때 → ‘검사 요약’ 시트는 건너뛰고, 원래 시트만 다시 검사한다. 내려받기 파일 이름에 ‘_검사결과’가 겹쳐 붙지 |
| BH-import-excel-066 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 검사 · 머리 · ‘다른 파일 올리기’ 클릭 → 읽은 내용 · 검사 결과를 비우고 ①로 돌아가 올리기 영역에 초점 |
| BH-import-excel-068 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 아래 고정 줄 · 새 업무 영역으로 ‘가져오기’ 클릭(통과) → 누르는 순간 미리보기를 다시 돌려(시스템 테이블명 — 작업본 + 유효 확정본 포함) 막는 오류 |
| BH-import-excel-069 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 아래 고정 줄 · 실행 순간 이름이 겹치거나 만들 권한이 없을 때 → ②로 돌아가 ‘이름이 겹치거나 만들 권한이 없습니다’ |
| BH-import-excel-070 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 아래 고정 줄 · 기존 영역으로 ‘가져오기’ 클릭(통과) → 누르는 순간 다시 판정해 추가 대상 · 제외 대상 · 부모 연결 집합을 이전 미리보기와 비교하고( |
| BH-import-excel-071 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 아래 고정 줄 · 다른 탭에서 로그인 사용자가 바뀐 뒤 ‘가져오기’ → 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리 |
| BH-import-excel-072 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 테스트 없음 | 가져오기 · 모델 생성 규칙 · 가져온 구조로 모델을 만들 때 → 엔터티 · 속성 id는 물리명으로 만들지 않고 newId('e') · newId('a')로 새로 |
| BH-import-excel-073 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 실행 결과 없음 | ④ 완료 · 가져오기가 끝났을 때 → ‘가져왔습니다 — <영역> vN 작업 중’ + ‘<새 업무 영역 / 추가만> · 테이블 N개 추가 · 이미 있어 추가 안 함 |
| BH-import-excel-074 | BH | P5 | T-P2-303, P5:DDL 가져오기 | 실행 결과 없음 | ④ 완료 · ‘표준 맞추기’(주 버튼) / ‘모델 열기’ 클릭 → standardize.html?area=<영역>&from=import&imp=<가져오기 기록 i |
| BH-import-excel-075 | BH | P2 | T-P2-303 | 실행 결과 없음 | ④ 완료 · 가져오기 취소 · ‘가져오기 취소’ 첫 클릭 → 버튼이 ‘취소 확인’으로 바뀌고 ‘한 번 더 누르면 업무 영역 ‘<이름>’을(를) 지웁니다’(기존 영 |
| BH-import-excel-076 | BH | P2 | T-P2-303 | 실행 결과 없음 | ④ 완료 · 가져오기 취소 · ‘취소 확인’ 클릭 → 새 영역이면 영역을 지우고, 기존 영역이면 가져오기 전 내용으로 되돌린다. 감사 로그 ‘모델 엑셀 가져오기  |
| BH-import-excel-077 | BH | P2 | T-P2-303 | 실행 결과 없음 | ④ 완료 · 가져오기 취소 · 취소 시점에 사용자 변경 · 편집 권한 회수 · 잠금 · 확정 신청 진행 중 → 버튼 흐리게 + ‘권한 · 결재 상태가 바뀌어 되돌 |
| BH-import-excel-078 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ④ 완료 · 가져오기 취소 · 가져온 뒤 다른 편집(수정 번호 · 작업 버전 변경)이 있었을 때 → 버튼 흐리게 + ‘가져온 뒤 다른 편집이 있어 되돌릴 수 없습 |
| BH-import-excel-079 | BH | P2 | T-P2-303 | 실행 결과 없음 | 주소 · 주소 열기(?name=<이름>) — 시스템 홈 새 영역 창에서 옴 → ‘새 업무 영역’이 선택되고 이름 칸에 그 이름이 채워진다(파일을 읽어도 유지) |
| BH-import-excel-080 | BH | P4 | T-P2-303, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | ③ 검사 규칙 · 엔터티명 중복 · 저장될 엔터티명(테이블 논리명, 비어 있으면 물리명)이 다른 테이블과 같을 때(대소문자 무시) → 오류(막음) ‘엔터티명 <논 |
| BH-import-excel-081 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 테이블 물리명 중복 · 같은 테이블 물리명이 다른 테이블 행 뒤에 또는 다른 시트에 다시 나올 때 → 오류(막음) ‘테이블명 <물리명> — N행 |
| BH-import-excel-082 | BH | P4 | T-P2-303, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | ③ 검사 규칙 · 속성명 중복 · 같은 테이블 안에 저장될 속성명(컬럼 논리명, 비어 있으면 물리명)이 겹칠 때(대소문자 무시) → 오류(막음) ‘속성명 <테이블 |
| BH-import-excel-083 | BH | P4 | T-P2-303, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | ③ 검사 규칙 · 이미 있음(엔터티 추가) · 기존 영역(추가만)에서 엑셀 테이블의 저장될 논리명(비어 있으면 물리명) 또는 물리명이 같은 시스템 어느 업무 영역 |
| BH-import-excel-084 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 · 이미 있음 안내 띠 · 이미 있는 테이블이 1개 이상일 때 → 경고 띠 ‘이미 있는 테이블 N개는 추가하지 않고, 나머지만 추가합니다. 기존 <엔터티 |
| BH-import-excel-085 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 검사 · 이미 있음 안내 띠 · ‘다시 검사’ 클릭 → 파일을 다시 고르지 않고 같은 파일을 지금 모델 상태로 다시 판정(다른 탭에서 삭제한 엔터티는 ‘이미  |
| BH-import-excel-086 | BH | P2 | T-P2-303 | 단위 테스트만(E2E 없음) | ③ 아래 고정 줄 · 기존 영역에서 전체를 막는 오류는 없지만 추가할 테이블이 하나도 없을 때 → [가져오기] 흐리게 + ‘추가할 테이블이 없습니다 — 모두 이  |
| BH-import-excel-087 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 엔터티 추가 제외 · 기존 영역(추가만)에서 파일 안 오류(필수 칸 빈 행 등) · 중복(엔터티명 · 테이블 물리명 · 속성명 · 컬럼 물리명  |
| BH-import-excel-088 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 아래 고정 줄 · 저장 직전 모델 규칙 · ‘가져오기’ 클릭 — 결과 모델에 modelInvariants(엔터티 안 컬럼 물리명 중복 · 테이블명/엔터티명 중 |
| BH-import-excel-089 | BH | P3 | T-P2-303, P3:사전 엑셀 일괄 | 테스트 없음 | ① 파일 · 사전 준비도 · 화면 열기 → 띠 ‘사전(공통표준 + 기관): 단어 n(기관 n) · 용어 n(기관 n) · 결재 중인 단어 · 용어 추가 n’(DA |
| BH-import-excel-090 | BH | P2 | T-P2-303 | 테스트 없음 | ③ 검사 · 표준 예상 · 검사가 끝났을 때(가져올 컬럼이 있으면) → 띠 ‘사전 기준 표준 예상 n%(가져올 컬럼 N개 중 m개가 사전 용어) · 사전에 없는  |
| BH-import-excel-091 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 시스템 테이블명(처음 업로드) · 새 업무 영역에서 엑셀 테이블 물리명이 같은 시스템 다른 업무 영역 엔터티의 물리명과 같을 때 — 각 영역의  |
| BH-import-excel-092 | BH | P2 | T-P2-303 | 실행 결과 없음 | ③ 검사 규칙 · 시스템 엔터티명(처음 업로드) · 새 업무 영역에서 엑셀 테이블의 저장될 논리명이 같은 시스템 다른 업무 영역 엔터티 이름(지금 이름 · 원래  |
| BH-import-excel-093 | BH | P2 | T-P2-303 | 실행 결과 없음 | 미리보기 · 테이블 줄 · 이 영역에서 지운 테이블 · 확정본에만 있는 테이블과 물리명이 같을 때 → 라디오 ‘원래 엔터티로 되살려 파일 값으로 채우기 · 권장’ |
| BH-import-excel-094 | BH | P2 | T-P2-303 | 실행 결과 없음 | 미리보기 · 테이블 줄 · 같은 물리명 테이블이 작업본에 이미 있을 때 → 중립 배지 ‘건너뜀 — 이미 있음’ + [파일과 다른 점 n] 펼치기(같으면 ‘파일과  |
| BH-import-excel-095 | BH | P2 | T-P2-303 | 실행 결과 없음 | 미리보기 · 첫 업로드 · 막는 오류 · 중복이 있는 테이블이 있을 때 → [막힌 테이블만 빼고 가져오기] 선택지 — 고르면 막힌 테이블은 ‘제외 n — 빼고 추 |
| BH-import-excel-096 | BH | P2 | T-P2-303 | 실행 결과 없음 | 가져오기 실행 · [가져오기] → 쓰기 전에 ‘가져오기 직전’ 시점을 작업본 기록에 남기고, 만든 엔터티 · 속성 · 관계 · 보기에 가져오기 묶음 id를 달아  |
| BH-import-excel-097 | BH | P2 | T-P2-303 | 실행 결과 없음 | 완료 화면 · 가져오기 이력 · 완료 화면 또는 이력의 [가져오기 취소] → ‘[가져오기 취소]는 이 버전을 확정 신청하기 전이면 언제든 됩니다 — 다른 편집 뒤 |
| BH-import-excel-098 | BH | P2 | T-P2-303 | 실행 결과 없음 | 완료 화면 · 새 영역으로 가져온 경우 · [새 영역 가져오기 취소](그 영역에 다른 편집이 없을 때) → 영역째 ‘삭제됨(30일 보관)’으로 옮기고 완료 카드  |
| BH-import-excel-099 | BH | P2 | T-P2-303 | 테스트 없음 | 대상 시스템 · 영역 고르기 · 삭제(30일 보관) · 영구 삭제 · 사용 중지된 시스템이거나, 주소의 요청 시스템이 다른 시스템으로 바뀌어 열렸을 때 → 가져오 |
| BH-login-004 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 단위 테스트만(E2E 없음) | 배너 · 주소에 ?fail=1(SSO 실패로 돌아옴) → 빨간 배너 ‘SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.’ |
| BH-login-018 | BH | P2 | T-P1-08, T-P2-406 | 단위 테스트만(E2E 없음) | 로그인 성공 · 세션 만료 복귀 · ?expired=1&from=<화면>으로 로그인 → 원래 화면으로 돌아가 보관한 편집 내용을 이어서 작업 |
| BH-login-019 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | SSO · 인증 모드가 SSO 겸용일 때 → ID · 비밀번호 폼 아래 ‘또는’ 구분선 + 버튼 ‘사내 SSO로 로그인 {프로토콜}’(예: SAML 2.0) |
| BH-login-020 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | SSO · 인증 모드가 SSO 전용일 때 → 안내 ‘기관 통합 인증(SSO)으로 로그인합니다.’, ID · 비밀번호 폼 숨김, SSO 버튼이 주 버튼, 그 아래  |
| BH-login-022 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | SSO · 버튼 ‘사내 SSO로 로그인’ 클릭 → IdP 인증으로 이동 후 IdP가 확인한 계정으로 로그인 — 목업은 토스트 ‘SSO 인증 화면으로 이동합니다(목 |
| BH-login-023 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | SSO · IdP가 확인한 계정이 사용 중지 → ‘사용이 중지된 계정입니다. 관리자에게 문의하세요’ |
| BH-login-024 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | 비상 로그인 · 버튼 ‘SSO 장애 · 관리자 비상 로그인’ 클릭 → 버튼이 숨고 ID · 비밀번호 폼이 보이며 맨 위에 ‘비상 로그인 사유 *’ 칸(예시 ‘예: |
| BH-login-025 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | 비상 로그인 · 검증 · 사유 비우고 [로그인] → ‘비상 로그인 사유를 입력하세요’, 사유 칸 포커스 |
| BH-login-026 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | 비상 로그인 · 검증 · SSO 전용 모드에서 Admin이 아닌 계정(또는 비상 모드 아님)으로 ID 로그인 → ‘지금은 SSO 로그인만 허용됩니다. 비상 로그인 |
| BH-login-027 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | 비상 로그인 · Admin 비상 로그인 성공 → 감사 로그 ‘관리자 비상 로그인’(사유) + 다른 Admin 전원에게 공지 알림 ‘관리자 비상 로그인 — {이름} |
| BH-login-029 | BH | P4 | P4:SSO · 메일 · 기한 만료 | 테스트 없음 | 비밀번호 변경 폼 · 비밀번호를 바꾼 지 설정 일수(기본 90일)가 지남 → 변경 폼 표시 — ‘비밀번호를 바꾼 지 N일이 지났습니다. 새 비밀번호를 정하세요.’ |
| BH-login-038 | BH | P2 | T-P2-205 | 테스트 없음 | 로그인 성공 뒤 이동 · 로그인 성공 · 안전한 from 없음 · 시작 화면 설정 = ‘최근 업무 영역’ → 최근 업무 영역이 있으면 model.html?area |
| BH-login-041 | BH | P2 | T-P1-08, T-P2-205 | 테스트 없음 | 로그인 성공 뒤 이동 · 로그인 성공 · 안전한 from 없음 · 시작 화면 설정 = ‘결재함’ → approvals.html 로 이동 |
| BH-model-001 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 주소 model.html?area=<사용 중인 영역> 열기 → 그 업무 영역의 작업 버전 모델이 열림 — area가 없거나 모르는 값이면 내가  |
| BH-model-002 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 주소 · 진입 · 조회 범위 밖 시스템의 영역 열기(model.view 없음) → error.html?code=403으로 바뀜 — 필요한 것 ‘이 시스템 조회 범 |
| BH-model-003 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 사용 중지한(보관함) 영역 열기 → 조회 전용으로 열리고 토스트 ‘사용 중지한 업무 영역입니다 — 조회 전용 · 다시 쓰려면 시스템 홈 보관함에 |
| BH-model-004 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?snap=<이 영역의 모델 확정 문서> 열기 → 신청 시점 사본을 조회 전용으로 보여 줌 — 버전 배지 ‘v<n> 확정본’ 또는 ‘v<n> 제 |
| BH-model-005 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?snap=<다른 영역의 모델 문서> 열기 → 그 문서의 영역 주소(model.html?area=<영역>&snap=<문서>)로 바뀜 |
| BH-model-006 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?snap=이 없는 문서 · 모델 문서가 아님 · 빈 값 → 작업본을 대신 보여 주지 않고 캔버스가 비며 버전 배지 ‘열 수 없음’, 위험 배너 |
| BH-model-007 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 주소 · 진입 · 제출 사본(?snap=)을 그 문서를 볼 수 없는 사람이 열기 — 결재 중 · 반려 · 회수 모두 → 없는 문서(BH-model-006)와 같은 |
| BH-model-008 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 주소 · 진입 · 검토 중인 영역을 신청자 · 결재선이 아닌 사람이 열기 → 마지막 확정본을 조회 전용으로 보여 주고 버전 배지 ‘v<기준> 확정본’(확정본이 없 |
| BH-model-009 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?focus=<엔터티 id>(&attr=<속성 순번>) 열기 → 그 엔터티가 선택되어 캔버스 가운데로 오고 우측 패널이 열림, attr이 있으면 |
| BH-model-010 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?sys=1 열기(시스템 홈 [시스템 전체 ERD]) → 시스템 전체 ERD(영역 묶음 보기)가 바로 열림 |
| BH-model-011 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?view=<보기 id> 열기 또는 다시 열기 → 그 다이어그램 보기로 열림 — 주소에 없으면 이 영역에서 마지막으로 연 보기(사용자 브라우저  |
| BH-model-012 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · ?mode=P/A 열기 또는 다시 열기 → 물리/통합 보기로 열림(전환 안내 토스트 없이) — 주소에 없으면 이 사용자 · 영역에서 마지막으로  |
| BH-model-013 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 처음 열림(사용자가 화면을 움직이기 전) → 배율 100%로 다이어그램 왼쪽 위가 캔버스 왼쪽 위(도구 막대 · 안내 띠 아래)에 오도록 놓임  |
| BH-model-014 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 표준 맞추기 · 용어 자동분석에서 [모델에 반영] 후 도착(같은 영역 · 같은 버전 · 편집 가능) → 고른 행만 처리 방식대로 반영(용어 적용 |
| BH-model-015 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 표준 맞추기 결과를 가지고 도착했지만 다른 영역 · 다른 버전 · 편집 불가 → 반영하지 않고 위험 토스트 ‘… 결과를 반영하지 않았습니다 —< |
| BH-model-016 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 열 때 — 연결된 용어 신청이 끝났을 때(승인/반려 · 회수) → 승인된 속성은 표준, 반려 · 회수된 속성은 다시 ‘조합 가능’으로 돌아가고  |
| BH-model-017 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 열 때 — 기다리던 단어 후보가 승인됐을 때 → 후보를 기다리던 속성이 ‘조합 가능’이 되고 토스트 ‘후보 ‘<단어>’ 승인 — 속성 <n>건을 |
| BH-model-018 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 열 때 — 닫힌 탭이 남긴 입력 중 속성이 있을 때 → 새로 입력하던 행은 버리고 이름을 고치던 행은 원래 값으로 되돌려 모델에 남기지 않음 |
| BH-model-024 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 경로 ‘<시스템>’ 링크 클릭 → system.html(시스템 홈)로 이동 |
| BH-model-025 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 주소 열기 → 머리에 영역 이름(제목 · 브라우저 제목 ‘모델 · <영역> · NeoDB 목업’)이 나오고 영역 이름 · 배지가 좁아서 잘리면 마우스를  |
| BH-model-026 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 영역 화면 메뉴 · ‘모델 · 표준 맞추기 · DDL · 산출물’ 클릭 → 같은 영역의 그 화면으로 이동(제출 사본을 보는 중이면 DDL · 산출물도 그 |
| BH-model-027 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 영역 화면 메뉴 · 모델을 편집할 때마다 → ‘표준 맞추기’ 항목의 숫자 배지가 준수율 막대의 미준수 수와 같은 값으로 바로 바뀜(0이면 숨김) |
| BH-model-028 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 버전 배지 · 주소 열기 → 작업 중이면 ‘v<n> 작업 중’, 툴팁 ‘v<기준> 확정본 기준’ 또는 ‘확정본 없음 — 첫 작업 버전’ — 검토 중이면  |
| BH-model-029 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 저장 상태 · 편집 한 건이 저장소에 써진 뒤 → 첫 그림부터 ‘저장됨(서버) · HH:MM’(이 영역의 보관본이 있으면 ‘ · 보관본 있음’). 편집이 |
| BH-model-030 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 저장이 실패했을 때(저장 공간 부족 등) → 편집은 화면에 남고 이 브라우저에 복구 사본으로 보관 — 상태 ‘브라우저에 보관됨 · 서버 저 |
| BH-model-031 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 저장 상태 · [다시 시도] 클릭 — 성공 → 다시 저장하고 토스트 ‘저장했습니다’, 상태 ‘저장됨(서버) · HH:MM’, 복구 사본 지움 |
| BH-model-032 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 저장 시 — 다른 탭이 같은 버전을 먼저 저장했을 때 → 서버에 쓰지 않고 이 브라우저에 복구 사본으로 보관(app.js recoveryS |
| BH-model-033 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 저장 시 — 다른 탭에서 이 버전이 확정 신청 · 확정됐을 때 → 쓰지 않고 토스트 ‘v<n>은 다른 탭에서 <확정 신청됐습니다/확정됐습니 |
| BH-model-034 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 저장 시 — 다른 탭에서 편집 권한이 회수됐을 때 → 서버에 쓰지 않고 이 브라우저에 복구 사본으로 보관(app.js recoverySav |
| BH-model-035 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 저장 시 — 영역이 다른 곳에서 삭제 · 사용 중지됐을 때 → 서버에 쓰지 않고 이 브라우저에 복구 사본으로 보관(app.js recove |
| BH-model-036 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 저장 상태 · 중복 속성 해소 창이 열린 동안 → 저장하지 않고 상태 ‘저장 대기 · 중복 속성 확인 중’ — 확정하거나 취소하면 한꺼번에 저장 |
| BH-model-037 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 저장 상태 · 잠김 · 조회 전용으로 열림 → 확정이면 ‘v<n> 확정본 · 조회 전용’, 검토 중이면 ‘검토 중 · 조회 전용’, 편집 권한이 없으면  |
| BH-model-038 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 접속자 · 주소 열기 → 나(검은 원) · 함께 편집 중인 사람(색 원) · 조회 중인 사람(흐린 원) 아바타와 ‘<n>명 접속 · <m>명 편집’, 각 |
| BH-model-039 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · ⋯ 더 보기 · [⋯] 클릭 → 메뉴가 열리고 첫 항목에 포커스 — 다시 누르거나 바깥 클릭 · Esc면 닫히고(Esc는 [⋯]로 포커스 복귀) |
| BH-model-040 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · ⋯ 더 보기 · ‘모델 엑셀 가져오기’ 클릭 → import-excel.html?area=<영역>으로 이동 |
| BH-model-041 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · ⋯ 더 보기 · ‘DDL 가져오기’ 클릭 → import.html?area=<영역>으로 이동(가져오기의 [취소]가 이 화면으로 돌아오고 ‘기존 영역에 추 |
| BH-model-042 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · ⋯ 더 보기 · ‘이미지로 내보내기’ 클릭 → ⋯ 메뉴가 닫히고 내보내기 메뉴가 열림 |
| BH-model-043 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · ⋯ 더 보기 · ‘v<기준> 확정본과 비교’ 클릭 → 확정본과 지금 작업본을 비교해 토스트 ‘v<기준> 확정본 대비: 엔터티 +<n> −<n>, 속성 + |
| BH-model-044 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · ⋯ 더 보기 · 확정본이 없는 영역(첫 작업 버전) → ‘확정본과 비교’ 항목이 메뉴에 없음 |
| BH-model-045 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · ⋯ 더 보기 · ‘v<기준> 확정본 보기’ 클릭(확정 문서가 있을 때만 보임) → model.html?area=<영역>&snap=<확정 문서>로 이동해  |
| BH-model-046 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · [내보내기 ▾] 클릭 → 메뉴가 열리고/닫힘 — 메뉴 밖 클릭 · Esc · [취소]면 닫힘 |
| BH-model-047 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · ‘범위’(보이는 영역 · 전체) · ‘형식’(PNG · SVG · PDF) 버튼 클릭 → 누른 버튼 하나만 켜짐 |
| BH-model-048 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · ‘공식 산출물’ 확인란 켜기(확정본이 있는 영역) → 표제란 미리보기(‘<시스템> › <영역> · <논리/물리/논리 · 물리 통합> E |
| BH-model-049 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · 확정본이 없는 영역 → ‘공식 산출물’ 확인란이 비활성, 설명 ‘이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다’ |
| BH-model-050 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · [내보내기] 클릭 — out.export 있음 → 메뉴가 닫히고 토스트 ‘<공식 산출물(v<n> 확정본 배치·표제란) ><범위> · < |
| BH-model-051 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · [내보내기] — 담당 시스템이 아닌 모델러 → 내보내지 않고 토스트 ‘담당 시스템의 ERD만 내보낼 수 있습니다’ |
| BH-model-052 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · [내보내기] — 내보내기 역할이 없을 때 → 내보내지 않고 토스트 ‘ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 |
| BH-model-053 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 내보내기 메뉴 · ‘[산출물]’ 링크 클릭 → outputs.html?area=<영역>(제출 사본이면 &snap=)으로 이동 — 테이블 정의서 · 준수검 |
| BH-model-054 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 모델 검증의 막음(표준 미준수 · 정의/설명 없음 · 식별자 없음)이 있을 때 → 버튼에 막음 수 배지 ‘확정 신청 <n>’, 툴팁 ‘ |
| BH-model-055 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 막음이 0일 때 클릭(경고는 남아 있어도 됨) → 우측에 ‘모델 확정 신청’ 패널이 열림 |
| BH-model-056 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 담당 시스템이 아닌 모델러 → 버튼이 흐리게(aria-disabled), 툴팁 ‘담당 시스템이 아니라 확정 신청할 수 없습니다’, 누르 |
| BH-model-057 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 모델러 역할이 없을 때 → 버튼이 흐리게, 툴팁 ‘확정 신청은 모델러 역할만 할 수 있습니다’, 누르면 같은 문구 토스트 |
| BH-model-058 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 검토 중 — 내가 신청자일 때 → 버튼이 [회수]로 바뀌고 누르면 ‘확정 신청 회수 · <문서>’ 창이 열림 |
| BH-model-059 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 검토 중 — 신청자가 아닐 때 → [확정 신청] 버튼이 숨겨짐 |
| BH-model-060 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 확정본(작업 중인 다음 버전 없음) → 버튼이 [v<n+1> 작업 시작](주 버튼)으로 바뀜 |
| BH-model-061 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · [v<n+1> 작업 시작] 클릭 → 다음 작업 버전을 열고 다시 열리며 알림 ‘v<n+1> 작업 버전을 시작했습니다 — v<n> 확정본 |
| BH-model-062 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · [v<n+1> 작업 시작] — 편집 권한 없음 · 역할이 바뀜 → 시작하지 않고 이유 토스트(‘모델 편집은 모델러 · 업무 담당자 역할 |
| BH-model-063 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 이전 버전 확정본 사본(?snap=)을 보는 중이고 더 새 작업 버전이 있을 때 → 버튼이 [v<n> 작업 버전 열기]로 바뀌고 누르면 |
| BH-model-064 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 준수율 막대 · 편집할 때마다(자동 계산) → 준수율 = (표준 + 예외 + 신청 중) ÷ (엔터티 + 비대상 아닌 속성, 참조 엔터티 제외)을 내림한 %, ‘미 |
| BH-model-065 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 준수율 막대 · ‘미준수 <n>’ 클릭 → 미준수 속성이 있는 첫 엔터티로 이동 · 선택하고 토스트 ‘미준수 속성이 있는 ‘<엔터티>’으로 이동했습니다’ — 없으 |
| BH-model-066 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 준수율 막대 · ‘예외 <n>’ · ‘비대상 <n>’ 클릭 → standardize.html?f=ex/na&area=<영역>으로 이동 |
| BH-model-067 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 준수율 막대 · ‘후보 대기 <n>’ 클릭 → candidates.html로 이동 — 숫자는 이 업무 영역에서 나온(발생 위치가 이 영역인) 처리 대기 후보 수 |
| BH-model-068 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 준수율 막대 · ‘모델 검증 막음 <n> · 경고 <n>’ 클릭 → 모델 검증을 다시 계산하고 우측에 ‘모델 검증’ 패널이 열림 — 막음 수는 [확정 신청] 배지 |
| BH-model-069 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 준수율 막대 · 엔터티 선택 · 해제 → 오른쪽 끝 글자가 ‘선택: <엔터티>’ / ‘선택 없음’으로 바뀜 |
| BH-model-070 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 캔버스 왼쪽 ‘사전’ 탭 · 사전 패널 [접기] 클릭 → 왼쪽 열(모델 트리)의 [사전] 탭이 열리고 검색창에 포커스(사전 패널은 트리 |
| BH-model-071 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 검색창 입력 → 용어명 또는 약어(대문자로 비교)에 맞는 표준 · 신청 중 용어를 바로 거름, 처음 80건만 그리고 더 있으면 ‘<n> |
| BH-model-072 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 맞는 용어가 없을 때 → ‘‘<검색어>’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.’ |
| BH-model-073 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 목록 항목 표시 → 항목마다 용어명 · 출처 배지(공통 · 기관 · ‘신청 중 · <문서>’) · 개인정보 배지, 둘째 줄에 ‘약어 · |
| BH-model-074 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · ‘용어 · 단어 · 도메인’ 칩 클릭 → 누른 칩 하나만 켜짐 — 목록 종류가 바뀌는지는 목업에서 확인 필요(목업 목록은 용어만 거름) |
| BH-model-075 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 용어를 캔버스의 엔터티 위로 끌기 → 끄는 동안 캔버스가 놓기 상태가 되고 마우스 아래 엔터티가 강조 |
| BH-model-076 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 용어를 엔터티 위에 놓기 → 그 엔터티에 용어의 이름 · 물리명 · 타입 · 도메인 · 보안 속성을 가진 속성이 추가되고 선택 · 우측 |
| BH-model-077 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · 용어를 엔터티가 아닌 곳에 놓기 → 추가하지 않고 토스트 ‘엔터티 위에 놓으세요’ |
| BH-model-078 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 사전 패널(PN-32) · [후보 등록] — 검색창이 비었을 때 → 토스트 ‘후보로 올릴 단어를 검색창에 입력하세요’ |
| BH-model-079 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 사전 패널(PN-32) · [후보 등록] — 조회 전용 · 예시 화면 → 등록하지 않고 편집 불가 이유 토스트 |
| BH-model-080 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 사전 패널(PN-32) · [후보 등록] — 검색어 입력 → 검색어를 단어 후보로 등록(선택한 엔터티의 미등록 · 조합 속성이 발생 위치)하고 토스트 ‘‘<단어> |
| BH-model-081 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [바구니에 담기] — 검색창이 비었을 때 → 토스트 ‘담을 용어를 검색창에 입력하세요’ |
| BH-model-082 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [바구니에 담기] — dict.request 없음 → 토스트 ‘사전 신청 권한이 없습니다 — [후보 등록]을 쓰세요’ |
| BH-model-083 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [바구니에 담기] — 이미 사전에 있는 용어 → 토스트 ‘‘<용어>’은 이미 사전에 있습니다 — 끌어다 놓아 쓰세요’ |
| BH-model-084 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [바구니에 담기] — 새 용어 → 용어를 분해해 약어 · 분류어 기준 도메인을 붙여 용어 ‘추가’ 신청으로 바구니에 담고 토스트 ‘‘< |
| BH-model-085 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:사전 엑셀 일괄 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [사전 엑셀 일괄] 클릭 → excel-import.html로 이동 |
| BH-model-086 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 사전 패널(PN-32) · [용어 자동분석] 클릭 → 엔터티가 선택돼 있으면 term-wizard.html?area=<영역>&from=model&ents=<엔터티 |
| BH-model-087 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · [선택] 클릭 또는 V → 선택 도구가 켜지고 다른 도구 · 관계 종류 메뉴 · 안내가 풀림 |
| BH-model-088 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · [엔터티] 클릭 또는 E → 엔터티 도구가 켜지고 안내 ‘엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소’, 포커 |
| BH-model-089 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · [관계] 클릭 또는 R(선택한 엔터티 없음) → 관계 도구가 켜지고 관계 종류 메뉴가 열림, 안내 ‘부모 엔터티를 클릭하세요 · Esc 취소’ |
| BH-model-090 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 관계 도구가 켜진 채 [관계] 다시 클릭 → 관계 종류 메뉴가 열리고/닫힘 |
| BH-model-091 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 관계 종류 메뉴 · ‘1:N 비식별 · 1:N 식별 · 1:1 · M:N’ 선택 → 버튼 글자가 고른 종류로 바뀌고 그 항목이 켜짐, 관계 도구 유 |
| BH-model-092 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 도구 막대 · 관계 종류 메뉴 · ‘배타 관계 묶기’ 선택 → 배타 도구가 켜지고 안내 ‘같은 부모에서 나간 관계선 2개를 차례로 클릭하세요 · Esc 취소’ |
| BH-model-093 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · [메모] 클릭 또는 M → 메모 도구가 켜지고 안내 ‘메모를 놓을 곳을 클릭하세요’ |
| BH-model-094 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 편집 도구 사용 — 실행 시점 확인에 걸릴 때 → 도구가 켜지지 않고(선택 도구 유지) 편집 불가 이유 토스트 |
| BH-model-095 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 편집 역할(모델러 · 업무 담당자)은 있지만 이 영역을 편집할 수 없을 때(담당 시스템 밖 · 사용 중지 영역) → 엔터티 · 관계 · 메모 · 자 |
| BH-model-096 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 편집 역할(PERMS model.edit = 모델러 · 업무 담당자)이 아예 없을 때 — 역할이 하나도 없는 사용자 포함 → 편집 도구(엔터티 ·  |
| BH-model-097 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 검토 중 · 확정본 · 제출 사본을 볼 때 → 편집 도구가 흐리게 표시되고 눌리지 않음 |
| BH-model-098 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 보기 · [다이어그램] · [표] 클릭 → [표]는 표 보기(PN-31G)를 열고 [다이어그램]은 닫음, 눌린 상태가 둘 사이에서 바뀜 |
| BH-model-099 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 논리/물리/통합 · [논리] 클릭 또는 Alt+1 → 논리 캔버스(논리명 · 물리명)로 바뀌고 선택한 엔터티(없으면 화면 가운데)가 제자리에 머묾, |
| BH-model-100 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 논리/물리/통합 · [물리] 클릭 또는 Alt+2 — 처음이고 게이트 A 경고가 있을 때 → 바로 바꾸지 않고 우측에 ‘모델 검증’ 패널이 게이트  |
| BH-model-101 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 도구 막대 · 논리/물리/통합 · [물리] — 경고가 없거나 이미 점검을 본 뒤 → 물리 캔버스(테이블 ERD · 시스템 컬럼)로 바뀌고 토스트 ‘물리 캔버스 — |
| BH-model-102 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 논리/물리/통합 · [통합] 클릭 또는 Alt+3 → 게이트 A 창 없이 통합 보기로 바뀜 — 한 줄 ‘논리명 │ 물리명 │ 타입’, 논리 배치를  |
| BH-model-103 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 논리/물리/통합 · Alt+1/2/3 — 입력 칸 · 시스템 전체 ERD에서 → 보기를 바꾸지 않음 |
| BH-model-104 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 도구 막대 · 논리/물리/통합 · Alt+1 · Alt+2 누름 → 모델 트리 열의 [모델] · [사전] 탭도 함께 바뀜(트리의 Alt+1/2와 겹침)(목업에서  |
| BH-model-105 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:DDL 가져오기 · 영역 이동 · 통합 보기 고도화 | 단위 테스트만(E2E 없음) | 도구 막대 · [자동 배치] 클릭 → 확인 창 ‘계층 자동 배치’ — ‘엔터티 위치를 계층에 맞춰 다시 놓습니다. 접속 중인 2명(…)의 화면도 같이 바뀝니다.  |
| BH-model-106 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:DDL 가져오기 · 영역 이동 · 통합 보기 고도화 | 단위 테스트만(E2E 없음) | 도구 막대 · 자동 배치 확인 후 → 버튼이 ‘배치 계산 중…’으로 비활성, 토스트 ‘자동 배치 계산 중 — 엔터티 <n>개 · 별도 작업자에서 계산해 편집은 막 |
| BH-model-107 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:DDL 가져오기 · 영역 이동 · 통합 보기 고도화 | 단위 테스트만(E2E 없음) | 도구 막대 · 자동 배치 계산 중 [취소] · 보기 전환 → 위치를 바꾸지 않고 토스트 ‘자동 배치를 취소했습니다 — 위치는 그대로입니다’ 또는 ‘보기가 바뀌어  |
| BH-model-108 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · [시스템 전체] 클릭 → 캔버스 대신 영역 묶음 보기 — 띠 ‘시스템 전체 ERD · 조회 전용 — <시스템>의 모든 업무 영역. …’, 영역 카드 |
| BH-model-109 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 시스템 전체 ERD · 영역 카드 두 번 클릭 또는 ‘열기’ 링크 → 그 업무 영역의 모델 화면으로 이동 |
| BH-model-110 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 시스템 전체 ERD · 공통 카드 ‘부서기본 · 공통코드기본’ [참조로 가져오기] → 참조 엔터티(조회 전용)를 이 영역에 넣고 캔버스로 돌아가 선택, 토스트 ‘ |
| BH-model-111 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 시스템 전체 ERD · 이미 이 영역에 같은 엔터티가 있을 때 참조 가져오기 → 토스트 ‘이미 이 영역에서 참조 중입니다’ 또는 ‘이 업무 영역에 ‘<엔터티>’이 |
| BH-model-112 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 시스템 전체 ERD · 편집 시도(편집 키 · 트리 끌어 놓기) → 토스트 ‘시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요’(끌어 놓기 |
| BH-model-113 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 시스템 전체 ERD · 휠 · Ctrl+휠 · 확대 막대 · 맞춤 · 미니맵 → 같은 확대 막대로 카드 묶음을 이동 · 확대(30~200%), 미니맵에 카드와 지 |
| BH-model-114 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 다이어그램 보기 · 보기 선택 목록 열기 → 이 영역의 보기마다 ‘<이름> · <엔터티 수>’, 편집할 수 있으면 맨 끝에 ‘＋ 새 보기…’ |
| BH-model-115 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 다이어그램 보기 · 다른 보기 고르기 → 그 보기에 배치된 엔터티만 그 보기의 위치로 그리고 전체 맞춤, 보기에 없는 선택은 풀림, 이 영역의 마지 |
| BH-model-116 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 다이어그램 보기 · 배치된 엔터티가 없는 보기를 열 때 → 캔버스에 ‘‘<보기>’ 보기가 비어 있습니다 — 왼쪽 트리에서 엔터티를 이 캔버스로 끌어 |
| BH-model-117 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 다이어그램 보기 · ‘＋ 새 보기…’ 고르기 → 캔버스 위 작은 창 ‘새 보기’(이름 기본 ‘보기 <n>’) — [만들기]하면 선택한 엔터티 하나( |
| BH-model-118 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 도구 막대 · 되돌리기 · [되돌리기] 클릭 또는 Ctrl+Z → 내 편집 한 건을 되돌리고 선택을 풀며 토스트 ‘내 편집 1건을 되돌렸습니다 · 다른 사람의 편 |
| BH-model-119 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 도구 막대 · 다시 실행 · [다시 실행] 클릭 또는 Ctrl+Y · Ctrl+Shift+Z → 되돌린 편집을 다시 실행하고 토스트 ‘되돌린 편집을 다시 실행했습 |
| BH-model-120 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 토스트 [실행 취소] · 편집 토스트의 [실행 취소] 클릭 → 그 편집이 아직 마지막이면 되돌림 — 그 뒤에 다른 편집이 있으면 되돌리지 않고 ‘이후에 다른 편집 |
| BH-model-121 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 안내가 2건 이상일 때 → 맨 위 안내 한 줄만 보이고 나머지는 접힘(접힌 줄은 툴팁에 전체 글), [외 <n>건] 버튼 — 누르면 모두 펼치 |
| BH-model-122 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 안내가 1건이고 글이 잘릴 때 → [자세히] 버튼이 나타나 펼칠 수 있음 |
| BH-model-123 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 잠금 · 검토 중 영역을 열 때 → 정보 띠 ‘검토 중 · <문서> (<단계>) — 확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입 |
| BH-model-124 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 잠금 · 확정본을 열 때 → 띠 ‘v<n> 확정본 · <문서> — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요 |
| BH-model-125 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 단어 승인 대기 · 단어 후보를 기다리는 속성이 있을 때(편집 가능) → 경고 띠 ‘단어 승인 대기 <n> — 단어 ‘<단어>’ 후보 <상태> |
| BH-model-126 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 단어 승인 대기 · 띠의 속성 이름 클릭 → 그 속성 하나에 대한 ‘표준 예외로 유지’ 창이 열림 |
| BH-model-127 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 조회 전용 · 담당 시스템이 아닌 모델러가 열 때 → 띠 ‘조회 전용 — 내 담당 시스템(<목록/없음>)에 <시스템>이 없습니다.’ + ‘담당 |
| BH-model-128 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 조회 전용 · 모델러가 아닌 사람이 열 때 → 캔버스 위 띠는 없고 머리 저장 상태 ‘조회 전용’(이유 툴팁)과 흐린/숨긴 도구로만 알림 |
| BH-model-129 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 안내 띠 · 연결 끊김 · 서버 연결이 끊겼을 때 → 위험 띠 ‘연결 끊김 — 서버에 저장되지 않은 편집은 이 브라우저에 복구 사본으로 보관합니다(마이페이 |
| BH-model-130 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 안내 띠 · 연결 끊김 · [다시 연결] 클릭 → 띠가 사라지고 접속자 표시 복귀. 끊긴 동안 편집이 없으면 ‘다시 연결했습니다 — 끊긴 동안 내 편집이  |
| BH-model-131 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 게이트 A · 물리 · 통합 보기일 때 → 경고 띠 ‘게이트 A · 경고 <n> — 미매핑 <n> · 타입 미정 <n>. 진행은 막지 않습니다 |
| BH-model-132 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 게이트 A · [다음 미매핑으로] 클릭(통합 보기에서만 보임) → 물리명 · 타입이 빠진 다음 엔터티(위→아래, 왼→오른쪽 순, 끝나면 처음으 |
| BH-model-133 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 게이트 A · 통합 보기에 물리 메모가 있을 때 → 띠에 [물리 메모 <n> — 물리에서 보기] 버튼이 보이고 누르면 물리 보기로 전환(처음이 |
| BH-model-134 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 게이트 A · [점검 보기] 클릭 → 모델 검증 패널이 게이트 A 안내와 함께 열림 — 아래 버튼 글자는 통합에서 ‘물리 보기로 열기’, 그  |
| BH-model-135 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 안내 띠 · 크기 경고 · 엔터티가 300개를 넘을 때 → 경고 띠 ‘엔터티 <n>개 — 업무 영역 권장 상한 300개를 넘었습니다. 계속 편집할 수 있지 |
| BH-model-136 | BH | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 캔버스 안내 띠 · 논리 변경 대기 · 물리 · 통합 보기 — 물리에 반영 안 된 논리 변경이 있을 때 → 띠 ‘논리 변경 <n>건 대기 — 물리에 자동 반영하지 |
| BH-model-137 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 엔터티 클릭(선택 도구) → 그 엔터티가 선택 표시되고 우측 패널이 엔터티 패널로 열림, 모델 트리도 같은 엔터티를 따라 선택, 최근 본 엔터티로 기록 |
| BH-model-138 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 빈 곳 클릭 → 선택이 풀리고(우측 패널은 영역 요약) 끌면 화면 이동 |
| BH-model-139 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 빈 곳 · 엔터티 몸통을 끌기 / 조회 전용에서 엔터티 끌기 → 화면이 따라 움직임(엔터티는 움직이지 않음, 글자 선택 안 됨) |
| BH-model-140 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 머리(제목 줄) 끌기 → 엔터티가 8px 격자에 맞춰 움직이고 관계선이 따라옴 — 놓으면 위치가 저장되고 되돌리기 한 건 |
| BH-model-141 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 통합 보기에서 엔터티를 처음 옮길 때 → 토스트 ‘통합에서 옮긴 위치는 논리 배치에도 반영됩니다 · 물리 배치는 그대로입니다’(사용자당 한 번) |
| BH-model-142 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 휠 · 트랙패드 → 화면 이동, Ctrl+휠은 마우스 위치 중심 확대 · 축소(15~200%) |
| BH-model-143 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 빈 곳 두 번 클릭(편집 가능 · 선택 도구) → 그 자리에 새 엔터티를 놓고 이름 입력 칸이 열림 |
| BH-model-145 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 · 함께 편집 · 다른 사람이 편집 중인 엔터티 → 엔터티에 ‘<이름> 편집 중’ 태그와 색 테두리, 미니맵에 같은 색, 우측 패널에 ‘<이름>가 이 엔터 |
| BH-model-146 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 · 함께 편집 · 다른 사람이 속성을 추가했을 때 → 캔버스에 그 속성이 새 항목 표시로 바로 나타나고 토스트 ‘<이름>가 ‘<엔터티>’에 ‘<속성>’을  |
| BH-model-149 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 엔터티 도구로 빈 곳 클릭 → 그 자리에 엔터티를 만들고 제목에 이름 입력 칸(엔터티 용어 제안 목록, 예시 ‘산출물검수기본’)이 열림, |
| BH-model-150 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 엔터티 도구에서 Enter → 보이는 영역 가운데의 빈 자리(겹치면 대각선으로 비켜)에 새 엔터티를 놓고 이름 입력 칸이 열림 |
| BH-model-151 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 사전 엔터티 용어로 이름 입력 후 Enter → 물리명이 용어 약어로 채워지고 식별자 입력 행이 열림, 토스트 ‘엔터티 용어 ‘<이름>’ |
| BH-model-152 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 새 엔터티 · 신청 중 엔터티 용어로 이름 입력 후 Enter → 물리명은 비운 채 식별자 행이 열리고 토스트 ‘‘<이름>’는 엔터티 용어 신청 중입니 |
| BH-model-153 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 사전에 없는 이름 입력 후 Enter → 엔터티를 만들고 식별자 행이 열리며 토스트 ‘‘<이름>’ 엔터티를 만들었습니다 — 식별자를 입력 |
| BH-model-154 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 이름을 비우거나 Esc(또는 ‘새엔터티’ 그대로) → 엔터티 추가를 취소하고 토스트 ‘엔터티 추가를 취소했습니다’ |
| BH-model-155 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 새 엔터티 · 통합 보기에서 이름 입력 → 입력 칸 옆에 ‘물리 → <분해한 약어>’ 미리보기(비었으면 ‘물리명은 이름에서 만듭니다’) |
| BH-model-156 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 새 엔터티 · 이름 확정 직전 — 다른 탭에서 버전이 신청되는 등 편집 불가가 됐을 때 → 이름을 반영하지 않고(새 엔터티는 제거) 이유 토스트 |
| BH-model-157 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 이름 · 제목 두 번 클릭 · 선택 후 F2 → 제목이 이름 입력 칸으로 바뀌고 전체 선택됨 — 참조 엔터티면 ‘‘<이름>’은(는) 공통 영역의 |
| BH-model-158 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 이름 · 새 이름 입력 후 Enter 또는 칸 밖 클릭 → 이름이 바뀌고 토스트 ‘이름을 바꿨습니다 · 엔터티 용어를 다시 확인합니다’ — 같은 |
| BH-model-159 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 이름 · 이름 입력 중 Esc → 원래 이름으로 돌아감 |
| BH-model-160 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 입력 공통 · 한글 조합 중 Enter · Esc → 입력기 조합에만 쓰이고 이름 확정 · 취소로 처리되지 않음 |
| BH-model-161 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 속성 입력 · 엔터티 선택 후 Enter(또는 패널 [속성 추가] · Alt+Enter · Insert) → 그 엔터티 끝에 입력 행(‘속성명 입력 · |
| BH-model-162 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 속성 입력 · 속성 행 두 번 클릭 → 그 속성의 이름 입력 칸이 열림(기존 값 유지) |
| BH-model-163 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · 입력 칸에 글자 입력 → 입력을 포함하는 용어 30개까지(이름 · 출처 배지 · 도메인 · 약어 · 개인정보), 정확히 같은 용어가 없으면 |
| BH-model-164 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · ↑ · ↓ → 목록의 모든 행(추가 행 포함) 사이를 움직임 |
| BH-model-165 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:개인정보 보호조치(R5) | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · 용어 고르기(Enter · 클릭) → 속성에 용어의 이름 · 물리명 · 타입 · 도메인 · 상태(신청 중이면 문서 연결) · 보안 속성이  |
| BH-model-166 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 자동완성 · FK 속성의 이름을 용어로 바꿀 때 → 이름은 바뀌어도 타입 · 도메인 · 부모 짝은 부모를 따르고 토스트 끝에 ‘· FK라 타입·도메인은 |
| BH-model-167 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 자동완성 · PK 속성의 이름을 바꿔 물리명 · 타입이 달라질 때 → 자식 FK 컬럼도 같은 물리명 · 타입 · 도메인으로 맞추고 토스트 ‘자식 FK  |
| BH-model-168 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · ‘비슷한 용어 <n>개 보기’ 고르기 → 입력의 두 글자 조각이 겹치는 용어 20개까지로 목록이 바뀌고 ‘← ‘<입력>’ 포함 용어로 돌아 |
| BH-model-169 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · ‘＋ ‘<입력>’ 그대로 입력’ 고르기(또는 맞는 용어 없이 Enter) → 입력한 이름 그대로 미등록 단어 상태로 저장, 토스트 ‘용어  |
| BH-model-170 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 자동완성 · ‘단어 후보 등록 — ‘<단어>’’ 고르기 → 속성은 입력한 대로 남고 그 단어가 후보로 등록되며 속성이 후보를 기다림, 토스트 ‘‘<단어 |
| BH-model-171 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · 새 속성을 Enter로 확정 → 다음 속성 입력 행이 바로 이어서 열림 — Shift+Enter면 이어 열지 않음, 이름 고치기는 이어 열 |
| BH-model-172 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · 입력 중 Esc → 새 행이면 버리고, 이름 고치기면 원래 값으로 되돌림(되돌리기 기록도 남기지 않음) |
| BH-model-173 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자동완성 · 이름을 바꾸지 않고 확정 → 아무것도 바뀌지 않고 되돌리기 기록도 남지 않음 |
| BH-model-174 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 자동완성 · 확정 직전 실행 시점 확인에 걸릴 때 → 입력을 되돌리고(새 행은 삭제) 이유 토스트 |
| BH-model-175 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 엔터티 표시 · 엔터티 그리기(논리) → 머리에 분류(K/M/A) · 논리명 · 물리명, PK 묶음(키 구역 + 줄 앞 작은 고정폭 ‘PK’ 글자 —  |
| BH-model-176 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 엔터티 표시 · 미준수 속성이 있는 엔터티 → 머리에 ‘미준수 <n>’ 배지(툴팁 ‘미준수 속성 <n>개’) |
| BH-model-177 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 표시 · 물리 보기 → 테이블 ERD — 한 줄 6칸(PK/FK · 컬럼명 · 타입 · 길이 · 소수점 · 속성명)이 노드 안에서 세로로 맞고( |
| BH-model-178 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 표시 · 통합 보기 → 한 줄에 ‘논리명 │ 물리명 │ 타입’(PK는 줄 앞 ‘PK’ 글자), 물리명이 없으면 ‘— 미매핑’, 타입이 없으면 ‘ |
| BH-model-179 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 캔버스 · 엔터티 표시 · 서브타입이 있는 엔터티 → 논리는 ‘X/O 서브타입 · <배타/포함> · 구분 <속성>’과 하위 목록, 물리는 ‘서브타입 → 한 테이블 |
| BH-model-180 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 표시 · 참조 엔터티 → 머리 위에 ‘<원본 영역> v<n> · 참조’ 태그(툴팁 ‘…확정본을 조회 전용으로 가져온 참조’), 원본에 새 확정본 |
| BH-model-181 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 엔터티 표시 · 엔터티 용어 신청 중인 엔터티 → 머리에 조합 색 점(툴팁 ‘엔터티 용어 신청 중’) |
| BH-model-182 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 표시 단계 · 배율 바꾸기(표시: 자동) → 속성 글자가 화면에서 11px 이상이면 전체 속성, 9~11px이면 키만, 9px 미만이면 이름만으로 0. |
| BH-model-183 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 표시 단계 · ‘표시’ 목록에서 전체 속성 · 키만 · 요약(이름만) 고르기 → 배율과 상관없이 그 단계로 고정 — ‘표시: 자동’으로 돌아가면 다시  |
| BH-model-184 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 표시 단계 · 자동 단계에서 20% 미만으로 축소 → 처음 한 번 토스트 ‘더 넓게 보려면 [시스템 전체] — 영역 묶음 보기로 전체를 봅니다’ |
| BH-model-185 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계선 · 관계 그리기 → 식별 · 1:1은 실선, 비식별 · M:N은 점선, 끝 모양은 관계 내용대로(자식 쪽 0개 이상 · 1개 이상 · 0~1개  |
| BH-model-186 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 캔버스 · 관계선 · M:N 관계 → 선 위에 ‘M:N 해소 필요’(경고 색) |
| BH-model-187 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 관계선 · 배타로 묶은 두 관계 → 두 선 사이에 보라색 호와 ‘배타’ 글자 |
| BH-model-188 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 관계선 · 통합 보기 → 관계선마다 FK 제약 이름, 없으면 ‘FK 누락’(이유 툴팁) · ‘FK 제외’ |
| BH-model-189 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 관계선 · 관계선 클릭 → 엔터티 선택이 풀리고 우측 패널이 ‘관계’ 패널로 열림 |
| BH-model-190 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계선 · 보기에서 숨긴 관계선 → 그 보기에서는 선이 그려지지 않음(관계와 FK는 그대로) |
| BH-model-191 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 관계 도구로 부모 엔터티 클릭 → 부모가 표시되고 마우스까지 미리보기 점선, 안내 ‘자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면  |
| BH-model-192 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 자식 엔터티 클릭(자식에 같은 이름의 속성이 없음) → 묻지 않고 관계를 만들어 부모 식별자를 자식 FK(필수)로 붙이고 관계 패널 열 |
| BH-model-193 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 1:N 식별로 만들 때 → FK가 자식 식별자(PK)에 들어가고 그 자식의 식별 관계 손자 · 자식의 재귀 관계까지 FK가 이어짐 —  |
| BH-model-194 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 1:1로 만들 때 → 자식 FK 컬럼에 1:1 보장 UK가 붙음(자식 PK가 정확히 그 컬럼이면 붙이지 않음) |
| BH-model-195 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · M:N으로 만들 때 → FK 없이 M:N 관계만 만들고 토스트 ‘<부모> ↔ <자식> M:N 관계를 만들었습니다 — 관계 패널의 [M: |
| BH-model-196 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 부모에 식별자가 없을 때 → 관계만 만들고 FK는 대기, 토스트 ‘‘<부모>’에 식별자가 없어 FK를 만들지 않았습니다(FK 대기) — |
| BH-model-197 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 자식이 다른 영역의 참조 엔터티일 때 → 만들지 않고 토스트 ‘다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서  |
| BH-model-198 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 같은 엔터티를 부모 · 자식으로 클릭(재귀) → 중복 속성 해소 창 ‘재귀 관계 — 역할명을 정하세요’(제안 ‘상위<키>’ · UPR_ |
| BH-model-199 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 자식에 같은 이름(논리명 또는 물리명 — 대소문자 무시)의 속성이 있거나 같은 두 엔터티의 두 번째 관계일 때 → 관계를 만들지 |
| BH-model-200 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · Enter 또는 [확정 (Enter)] → 고른 대로 관계와 FK를 한 번에 적용해 저장하고 관계 패널이 열림, 토스트 ‘<부모 |
| BH-model-201 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · Esc 또는 [연결 취소 (Esc)] → 아무것도 만들지 않고 토스트 ‘연결을 취소했습니다 — 모델은 그대로입니다’, 포커스는  |
| BH-model-202 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · ‘기존 관계 열기’ 클릭 → 창을 닫고(새 관계는 만들지 않음) 이미 있던 관계의 패널을 엶 |
| BH-model-203 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자식 고르기 · 엔터티 선택 후 R(키보드) → 캔버스 위 창 ‘<부모> → 자식 고르기’ — 관계 종류 칩(1 비식별 · 2 식별 · 3 1:1),  |
| BH-model-204 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자식 고르기 · 1 · 2 · 3 또는 칩 · ←→ → 관계 종류가 바뀌고 도구 막대 관계 버튼 글자도 같이 바뀜 |
| BH-model-205 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자식 고르기 · 거르기 입력 · ↑↓ · Enter · 항목 클릭 → 목록이 이름으로 걸러지고(없으면 ‘맞는 엔터티가 없습니다’) 고른 엔터티를 자식으 |
| BH-model-206 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자식 고르기 · Esc 또는 [취소 (Esc)] → 창이 닫히고 포커스가 부모 엔터티로 |
| BH-model-207 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 자식 고르기 · 조회 전용에서 R → 창 · 도구 대신 편집 불가 이유 토스트 |
| BH-model-208 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 배타 관계 · 배타 도구로 첫 관계선 클릭 → 선이 골라짐 표시, 안내 ‘두 번째 관계선을 클릭하세요 · 같은 부모에서 나간 관계여야 합니다’ |
| BH-model-209 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 배타 관계 · 같은 부모의 두 번째 관계선 클릭 → 두 관계를 배타로 묶고 토스트 ‘‘<부모>’에서 나가는 관계 2개를 배타 관계로 묶었습니다 — 한  |
| BH-model-210 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 배타 관계 · 부모가 다르거나 재귀 관계를 고를 때 → 묶지 않고 토스트 ‘같은 부모에서 나간 관계선 2개를 고르세요’, 다시 고르기 |
| BH-model-211 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 메모 · 메모 도구로 빈 곳 클릭 → 그 자리에 ‘메모 · <내 이름>’ 메모를 만들고 본문에 포커스 — 통합 보기에서 만든 메모는 논리 메모 |
| BH-model-212 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 메모 · 메모 본문 입력 후 메모 밖으로 나가기 → 내용이 바뀌었으면 저장(첫 글자에서 되돌리기 한 건), 바뀌지 않았으면 기록 없음 — Esc는 입력 |
| BH-model-213 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 메모 · 메모 머리 끌기 → 메모가 움직이고 놓으면 저장 |
| BH-model-214 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 메모 · 메모의 × 클릭 → 메모를 지우고 토스트 ‘메모를 삭제했습니다 · Ctrl+Z’ |
| BH-model-215 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 메모 · 보기 전환 → 메모는 만든 보기(논리/물리)에만 보이고 통합에서는 논리 메모가 ‘논리’ 태그와 함께 보임 — 조회 전용이면 본문을 고칠 수 없 |
| BH-model-216 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 · 엔터티 삭제 · 엔터티 선택 후 Delete → 엔터티 옆 확인 창 ‘‘<엔터티>’을(를) 삭제할까요?’ — 함께 지워질 관계 수, 자식의 FK 속성  |
| BH-model-217 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 삭제 · 참조 엔터티 선택 후 Delete → 같은 창이 ‘참조 해제’ 문구와 버튼으로 나옴 |
| BH-model-218 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 삭제 · [삭제] · [참조 해제] 클릭 → 엔터티와 관계 · 보기 배치가 지워지고 자식 FK는 고른 대로 정리, 토스트 ‘‘<엔터티>’을(를) |
| BH-model-219 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 삭제 · [취소] 또는 Esc → 창이 닫히고 그대로 |
| BH-model-220 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Tab으로 캔버스 진입 → 엔터티 하나(선택된 것, 없으면 첫 엔터티)에만 탭이 머물고, 포커스된 엔터티가 선택되어 패널이 따라옴(읽기 이름 |
| BH-model-221 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · 포커스된 엔터티에서 ← → ↑ ↓ → 그 방향의 가장 가까운 엔터티로 선택 · 포커스가 옮겨지고 화면 밖이면 보이게 이동 — 없으면 화면 읽 |
| BH-model-222 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · 포커스된 엔터티에서 Shift+방향키 → 엔터티가 16px씩 움직이고 저장(포커스 유지) |
| BH-model-223 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Shift+1 → 보기의 모든 엔터티가 보이게 맞춤(15~120%), 시스템 전체 ERD에서는 카드 맞춤 |
| BH-model-224 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Shift+2 → 선택한 엔터티에 맞춰 확대 · 가운데 정렬(50~120%) — 선택이 없으면 ‘맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 |
| BH-model-225 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Ctrl+= / Ctrl+- / Ctrl+0(표 보기 아닐 때) → 브라우저 확대 대신 캔버스를 확대 · 축소 · 100% |
| BH-model-226 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Esc → 열린 작은 창 · 내보내기 메뉴 · 표 보기를 닫고 선택 도구로 돌아감(중복 속성 해소 창이 열려 있으면 그 창의 취소 — 연결  |
| BH-model-227 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · Ctrl+F → 표 보기를 열고 찾기 칸에 포커스(모델 트리 안에서는 트리가 키를 가짐) |
| BH-model-228 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 키보드 · V · E · R · M 한 글자 단축키 설정을 끈 사용자 → 한 글자 단축키가 동작하지 않음(설정 위치는 목업에서 확인 필요) |
| BH-model-229 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 키보드 · 버튼 · 링크 · 메뉴 항목에서 Enter · Space → 그 버튼만 눌리고 캔버스의 속성 추가 등으로 새지 않음 — 머리 · 메뉴 · 표 |
| BH-model-230 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확대 막대 · [−] · [+] 클릭 → 1.2배씩 축소 · 확대(15~200%), 가운데 배율 글자 갱신 |
| BH-model-231 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확대 막대 · 배율 글자(예: ‘100%’) 클릭 → 100%로 돌아감 |
| BH-model-232 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확대 막대 · [맞춤] 클릭 → 보기의 모든 엔터티가 보이는 영역(도구 막대 · 안내 띠 아래, 아래쪽 조작부 위)에 맞게 확대 · 이동 |
| BH-model-233 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 범례 · [ⓘ] 클릭 → 범례 팝오버가 열리고/닫힘 — 1줄 상태 점 · 미니맵 색, 2줄 관계 끝 4종(정확히 1 · 0~1 · 1 이상 · 0 이상) · 실선 |
| BH-model-234 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 범례 · 범례의 [×] 클릭 또는 범례 안에서 Esc → 범례가 닫히고 포커스가 [ⓘ]로, 사용자별로 기억 |
| BH-model-235 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 미니맵 · 캔버스 이동 · 편집 → 미니맵에 엔터티 상자(미준수 있음은 호박색, 함께 편집 중은 그 사람 색)와 지금 보이는 범위 테두리, 읽기 이름 · 툴팁 ‘ |
| BH-model-236 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 미니맵 · 미니맵 [×] · [미니맵] 버튼 → 미니맵이 접히고 [미니맵] 버튼으로 다시 펼침, 사용자별로 기억 |
| BH-model-237 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 미니맵 · 캔버스 폭이 760px보다 좁을 때 → 미니맵이 저절로 접히고 [미니맵] 툴팁 ‘캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기’ |
| BH-model-238 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 아래쪽 조작부 · 창이 짧거나 페이지가 스크롤되어 캔버스가 창 밖으로 나갈 때 → 범례 · 확대 막대 · 미니맵이 보이는 캔버스 아래쪽에 붙어 항상 보임 |
| BH-model-239 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 우측 패널 · [×] 패널 닫기 → 패널이 닫히고 캔버스 오른쪽에 [패널] 탭이 나타남 |
| BH-model-240 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 우측 패널 · [패널] 탭 클릭 → 우측 패널이 다시 열림 — 선택이 없을 때 직접 연 패널은 닫을 때까지 고정 |
| BH-model-241 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 우측 패널 · [넓히기 · 좁히기] 클릭 → 패널 폭이 넓어지고/좁아짐(캔버스 760px 이상 유지) |
| BH-model-242 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 우측 패널 · 창 폭이 1920px보다 좁을 때 선택 · 해제 → 선택하면 패널이 열리고, 아무것도 선택하지 않으면(직접 연 경우 제외) 패널이 접혀 캔버스가 넓 |
| BH-model-243 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 우측 패널 · 영역 요약 · 아무것도 선택하지 않았을 때 → 제목 ‘업무 영역 요약’, 부제 ‘<영역> · 논리/물리(Oracle)/논리 · 물리 통합’, 엔터티 |
| BH-model-244 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 우측 패널 · 영역 요약 · ‘미준수 엔터티’ 항목 클릭 → 그 엔터티를 선택하고 캔버스 가운데로 이동 |
| BH-model-246 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널(PN-33) · 엔터티 선택 → 제목 엔터티명(물리 보기는 물리명), 부제 ‘<물리명> · 분류 <K/M/A>( · 공통 참조)’, 탭 ‘속성 <n> |
| BH-model-247 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널(PN-33) · 탭 클릭 · ←→ · Home · End → 그 탭 내용으로 바뀌고 열린 탭이 읽힘 |
| BH-model-248 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 참조 · 참조 엔터티 선택 → 배너 ‘<원본> v<n> 확정본의 참조입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.’ + [원 |
| BH-model-249 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 엔터티 패널 · 참조 · [원본 v<m>로 갱신] 클릭 → 참조를 새 확정본 속성으로 바꾸고 토스트 ‘‘<엔터티>’ 참조를 v<n> → v<m> 확정본으로 갱신했 |
| BH-model-250 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 엔터티 패널 · 엔터티 용어 신청 중인 엔터티 → ‘엔터티 용어 신청 중’ 배지와 ‘분류어 ‘기본’ → _M’ 안내 |
| BH-model-251 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 속성 탭 열림 → 열: 상태 점 · PK 확인란 · 속성명(둘째 줄 물리명, 물리는 컬럼명/논리명 · 타입, 통합은 논리/물리 · 타입) · 도 |
| BH-model-252 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 속성 편집 표 · 물리 · 통합 보기 → 표 끝에 시스템 컬럼 4행(‘시스템’ 배지, 바꿀 수 없음)과 ‘시스템 컬럼은 시스템 설정에서 관리’ 링크 |
| BH-model-253 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 조회 전용 · 참조 엔터티 → 확인란 · 도메인이 고정 글자로, [속성 추가] · 행 상세의 순서 · 이름 · 삭제 버튼과 입력 칸이 숨겨지고  |
| BH-model-254 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 입력 중인 새 속성 행 → ‘입력 중 — 캔버스의 입력 칸에서 용어를 고르세요 · Enter 저장 · Esc 취소’ |
| BH-model-255 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 확인란 켜기(자식에 같은 이름의 속성이 없음) → PK로 지정되고 필수가 켜지며 PK 묶음으로 옮겨짐, 자식 엔터티에 FK가 퍼짐, 토스트 |
| BH-model-256 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 확인란 끄기 — 이 PK를 받은 자식 FK가 없을 때 → PK에서 빠지고 토스트 ‘‘<속성>’을 식별자에서 뺐습니다’ |
| BH-model-257 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 확인란 끄기 — 자식 FK가 있을 때 → 바로 바꾸지 않고 확인 띠 ‘‘<속성>’을 식별자에서 뺄까요?’ — ‘이 PK를 받은 자식 FK  |
| BH-model-258 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 빼기 확인 띠에서 [확인] → 자식 FK를 일반 속성으로 남기고(식별 관계 자식은 PK에 그대로) 관계는 유지, 토스트 ‘‘<속성>’을 식 |
| BH-model-259 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · FK 속성의 PK 확인란 → 비활성, 툴팁 ‘FK의 PK 여부는 관계 유형이 정합니다 — 관계선을 선택해 식별/비식별로 전환하세요’ |
| BH-model-260 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 필수 확인란 바꾸기 → 필수가 켜지고/꺼지고 화면 읽기에 ‘<속성> 필수 켬/끔’ |
| BH-model-261 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK · FK 속성의 필수 확인란 → 비활성, 툴팁 ‘PK는 항상 필수입니다’ 또는 ‘FK의 필수 여부는 관계의 선택성(부모가 반드시 있다 ·  |
| BH-model-262 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 도메인 바꾸기 → 도메인과 그 시스템 매핑 타입으로 바뀌고 PK면 자식 FK도 같이, 토스트 ‘‘<속성>’ 도메인을 <도메인>(으)로 바꿨습니다 |
| BH-model-263 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · FK · 표준 용어 속성의 도메인 → 목록 대신 고정 글자 + 자물쇠, 이유 ‘FK는 부모 PK의 도메인을 따릅니다’ 또는 ‘표준 용어가 도메인 |
| BH-model-264 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 행 클릭 · ↑↓ · Home · End → 그 행이 선택 강조되고 아래에 선택 행 상세가 열림(모델 트리도 그 속성을 따라감) |
| BH-model-265 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 행 두 번 클릭 · F2 · 상세 [이름] → 캔버스의 그 속성 이름 입력 칸(용어 제안)이 열림 |
| BH-model-266 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · Alt+↑ · Alt+↓ · 상세 [위로] · [아래로] → 같은 묶음(식별자끼리 · 일반 속성끼리) 안에서 순서가 바뀌고 ‘<속성> <n>번째 |
| BH-model-267 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 행에서 Space · N → Space는 PK, N은 필수를 바꿈 — 바꿀 수 없으면 이유 토스트 |
| BH-model-268 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 행에서 Enter → 선택 안 된 행이면 선택, 선택된 행이면 상세의 도메인(없으면 필수 · 정의) 칸으로 포커스 |
| BH-model-269 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 행에서 Delete · 상세 [삭제] — 영향 없는 속성 → 바로 지우고 토스트 ‘‘<속성>’을 삭제했습니다’ + [실행 취소] |
| BH-model-270 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · Delete — 자식 FK를 가진 PK → 확인 띠 ‘‘<속성>’을 삭제할까요?’ — ‘이 PK를 받은 자식 FK <n>개는 FK만 풀리고 속성 |
| BH-model-271 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · Delete — 관계에 속한 FK → 확인 띠 ‘관계 <부모 → 자식>의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다.’ + |
| BH-model-272 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · Delete — 마지막 식별자 → 확인 띠에 ‘마지막 식별자입니다 — 지우면 이 엔터티는 식별자 없음이 되고, 자식 관계의 FK를 만들 수 없습 |
| BH-model-273 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 삭제 확인 띠에서 선택 → 고른 대로 지우고 토스트 ‘‘<속성>’을 삭제했습니다( · 자식 FK <n>개는 일반 속성으로 남김 · 관계 유지)( |
| BH-model-274 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 확인 띠에서 Esc · [취소 (Esc)] → 띠가 닫히고 그 행으로 포커스 |
| BH-model-275 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · Alt+Enter · Insert · [속성 추가 (Alt+Enter)] → 캔버스에 새 속성 입력 행이 열림 — 버튼 옆 안내는 보기별(‘입력 |
| BH-model-276 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 행 선택 → 머리(키 · FK · 컬럼 아이콘과 이름), 물리명/논리명, 타입(도메인 · ‘표준 외 타입 · <약어>’ 배지) |
| BH-model-277 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 선택 행 상세 · 미등록 · 조합 가능 속성(편집 가능) → [표준 맞추기](standardize.html?area&f=todo&e&a) · [ |
| BH-model-278 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 상세의 도메인 목록 열기 → ‘표준 도메인’과 ‘추가 · DBMS 전용 타입 — 표준 외’(약어 · 이름 · DBMS/시스템  |
| BH-model-279 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 표준 외 타입 고르기 → 도메인을 비우고 그 타입의 이 시스템 물리 타입으로 바꾸고 토스트 ‘‘<속성>’ 타입을 <약어>(<이 |
| BH-model-280 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 길이 칸에 숫자가 아닌 값 → 토스트 ‘길이는 숫자로 입력하세요’, 반영 안 함 |
| BH-model-281 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 길이 칸에 숫자 입력 → 물리 타입이 다시 계산되고 화면 읽기에 ‘길이 <n> · <타입>’, 범위 경고가 있으면 경고 토스트 |
| BH-model-282 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 선택 행 상세 · 맞는 타입이 없을 때 안내 — type.add 있음 → ‘타입 등록’ 링크(datatypes.html?add=1&sys&whe |
| BH-model-283 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 선택 행 상세 · 맞는 타입이 없을 때 안내 — type.request 있음 → ‘타입 추가 요청’ 링크(datatypes.html?req=1… |
| BH-model-284 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 맞는 타입이 없을 때 안내 — 둘 다 없음 → ‘DA에게 타입 추가를 요청하세요’ 글만 |
| BH-model-285 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 정의 입력 후 칸 밖으로 → 그 자리에서 저장(화면 다시 그리지 않음), 화면 읽기 ‘정의 저장됨’ — 테이블 정의서와 컬럼  |
| BH-model-286 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 속성 편집 표 · 선택 행 상세 · 문자 타입 기본값에 따옴표 없이 입력 → 따옴표를 붙여 저장하고 토스트 ‘문자 타입이라 따옴표를 붙여 '<값>'(으)로 저장했 |
| BH-model-287 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 속성 편집 표 · 선택 행 상세 · 숫자 타입 기본값에 숫자가 아닌 값 → 저장하지 않고 위험 토스트 ‘숫자 타입(<타입>)에는 숫자만 넣을 수 있습니다 — 예: |
| BH-model-288 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 속성 편집 표 · 선택 행 상세 · 날짜 타입 기본값에 함수가 아닌 값 → 저장하지 않고 위험 토스트 ‘날짜 타입(<타입>)은 SYSDATE나 TO_DATE('2 |
| BH-model-289 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 선택 행 상세 · 정의 · 기본값 칸에서 Esc / Enter → Esc는 저장된 값으로 되돌리고 칸을 벗어남, Enter(기본값)는 확정 |
| BH-model-290 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 선택 행 상세 · 상세의 필수 확인란이 잠겼을 때 → 확인란 비활성과 옆에 이유 글(‘— PK는 항상 필수입니다’ 등) |
| BH-model-291 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 제약·인덱스 탭 · 물리 · 통합 보기에서 탭 열기 → PK(<테이블>_PK · 인덱스 자동), UK(<테이블>_UK<n>), FK(제약 이름 · |
| BH-model-292 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 제약·인덱스 탭 · 테이블 물리명이 없을 때 → 표 대신 경고 ‘테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경 |
| BH-model-293 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 엔터티 패널 · 제약·인덱스 탭 · [+ 인덱스] 클릭 → 명명 템플릿 이름(<테이블>_IX9n)의 인덱스 행이 추가되고 이 탭이 열린 채, 토스트 ‘인덱스를 추 |
| BH-model-294 | BH | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 엔터티 패널 · 제약·인덱스 탭 · [+ UK] 클릭 → 토스트 ‘UK로 묶을 컬럼을 고르세요(목업)’ |
| BH-model-295 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:개인정보 보호조치(R5) | 테스트 없음 | 엔터티 패널 · 보안 탭 · 탭 열기 → ‘도메인의 보안 속성을 상속합니다. 직접 바꾸면 사유가 남고 확정 결재에서 DA가 확인합니다.’, 속성별 개인정보 · 암 |
| BH-model-296 | BH | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 엔터티 패널 · 보안 탭 · ‘변경’ 링크 클릭 → 토스트 ‘사유를 입력하면 보안 속성을 직접 지정할 수 있습니다(목업)’ |
| BH-model-297 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 엔터티 패널 · 엔터티 탭 · 탭 열기 → 엔터티명 · 테이블명 · 분류 · 표준화 대상 · 정의(편집할 수 있으면 입력 칸), 서브타입이면 종류 · 구분 · 하 |
| BH-model-298 | BH | P5 | P5:모델링 완성도(W2) | 테스트 없음 | 엔터티 패널 · 엔터티 탭 · 서브타입 ‘분할 미리보기’ 링크 → 토스트 ‘서브타입별 테이블로 분할하는 변환을 미리 봅니다(목업)’ |
| BH-model-299 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 관계 탭 · 탭 열기 → 이 엔터티의 관계마다 ‘<부모> → <자식> (1:N 비식별/1:N 식별/1:1/M:N( · 배타))’, 없으면 ‘관계  |
| BH-model-300 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 관계선 선택 → 제목 ‘관계’(재귀는 ‘관계 · 재귀’), 부제 ‘<부모> → <자식>’, 머리에 두 엔터티와 관계 모양 그림(배타면 배지), ‘모 |
| BH-model-301 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 조회 전용일 때 → 모든 입력이 비활성이고 이유 ‘조회 전용 — <참조 엔터티의 관계는 원본 영역에서 고칩니다/결재 중인 제출본이라 고칠 수 없습니 |
| BH-model-302 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 관계명 바꾸고 칸 밖으로 → 토스트 ‘관계명을 바꿨습니다’ + [실행 취소], 선 위 글자 갱신 — 같은 값이면 아무 일 없음 |
| BH-model-303 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 유형 · [식별] · [비식별] 클릭 → 바로 바꾸지 않고 미리보기 띠 ‘식별/비식별 관계로 바꾸면’ — FK가 PK에 들어가거나 빠짐, 손자 테이 |
| BH-model-304 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 유형 · 미리보기 [적용] → 자식 FK와 손자 FK를 고치고 토스트 ‘식별 관계로 바꿨습니다 — FK <n>개가 식별자 · 필수가 됐습니다( ·  |
| BH-model-305 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 유형 · 미리보기 [취소] · Esc → 띠가 닫히고 지금 유형 버튼으로 포커스 |
| BH-model-306 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 관계 패널 · 유형 · 재귀 관계 → 유형 버튼이 비활성(툴팁 ‘재귀 관계는 비식별입니다’) |
| BH-model-307 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 카디널리티 · ‘<부모> 1개는 <자식>을(를) [0개 이상/1개 이상/0~1개/정확히 1개] 가진다’ 바꾸기 → 선 끝 모양이 바뀌고 정확히 1개 |
| BH-model-308 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 선택성 · ‘<자식> 1개는 <부모>이(가) [반드시 있다/없어도 된다]’ 바꾸기 → FK 필수 여부가 따라 바뀌고 토스트 ‘<자식>에는 <부모>이 |
| BH-model-309 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 선택성 · 식별 관계 → 선택성 목록이 비활성(툴팁 ‘식별 관계는 부모가 반드시 있습니다’), 안내 ‘식별 관계는 반드시 있음으로 고정’ |
| BH-model-310 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · FK 짝 · 부모 식별자별 자식 컬럼 목록 바꾸기 → 짝을 맞추고 토스트 ‘FK 짝을 맞췄습니다 · <컬럼> → <부모 테이블>’ 또는 ‘FK 짝을 |
| BH-model-311 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · FK 짝 · 다른 관계의 FK이거나 이미 다른 키의 짝인 컬럼 → 목록에서 비활성(‘(<부모> 관계의 FK)’ · ‘(<키>의 짝)’), 고르면 토 |
| BH-model-312 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · FK 짝 · 부모에 식별자가 없을 때 → 경고 ‘FK 대기 — <부모>에 식별자가 없습니다. 식별자를 정하면 FK가 채워집니다.’ + ‘식별자 지정 |
| BH-model-313 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 관계 패널 · 배타 · [배타 해제] 클릭 → 묶음이 풀리고 토스트 ‘배타 관계를 해제했습니다’ |
| BH-model-314 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 관계 패널 · M:N · M:N 관계 선택 → 경고 ‘M:N 해소 필요 — 교차 엔터티 제안: <이름> <물리명> · 식별 관계 2개 · PK = <키 목록>’  |
| BH-model-315 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 관계 패널 · M:N · [교차 엔터티로 해소] 클릭 → M:N을 지우고 두 이름 + ‘관계’ 교차 엔터티(PK = 두 부모의 PK — 두 키의 이름이 겹치면 중 |
| BH-model-316 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · DB 반영 · ‘부모 행을 지울 때 (ON DELETE)’ 바꾸기 → 토스트 ‘부모 행을 지울 때: <막기/자식 행도 지우기 (CASCADE)/자식 |
| BH-model-317 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · DB 반영 · FK가 필수일 때 SET NULL → 항목이 비활성 ‘— FK가 필수라 쓸 수 없음’, 고르면 ‘FK가 필수라 비울 수 없습니다 —  |
| BH-model-318 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · DB 반영 · CASCADE로 둘 때 → 경고 ‘<부모> 1행을 지우면 <n>개 테이블의 참조 행이 함께 지워집니다: …’ — 그 아래 ‘막기’ 관 |
| BH-model-319 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · DB 반영 · 접이 열기 → FK 제약 이름 · FK 인덱스(‘자동으로 만듦’) · 1:1 보장 UK 표시 |
| BH-model-320 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 삭제 · [모델에서 관계 삭제] 또는 관계 선택 후 Delete — FK 컬럼이 없는 관계 · M:N → 바로 삭제하고 토스트 ‘<부모> → <자식 |
| BH-model-321 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 삭제 · [모델에서 관계 삭제] — FK 컬럼이 있을 때 → 확인 띠 ‘모델에서 <부모> → <자식> 관계를 삭제합니다’ — 운영 DB 행은 바뀌지 |
| BH-model-322 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 삭제 · 삭제 방식 선택 → 관계를 지우고 컬럼을 고른 대로 정리, 영향받은 엔터티가 잠깐 강조, 토스트 ‘<부모> → <자식> 관계를 삭제했습니다 |
| BH-model-323 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 삭제 · 토스트 [이 컬럼도 지우기] → 남긴 컬럼을 지우고 토스트 ‘남긴 컬럼 <n>개를 지웠습니다’ + [실행 취소] — 누르는 순간 다시 확인 |
| BH-model-324 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 관계 패널 · 삭제 · 확인 띠 [취소] · Esc → 띠가 닫히고 [모델에서 관계 삭제]로 포커스 |
| BH-model-325 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:개인정보 보호조치(R5) | 테스트 없음 | 표준 예외로 유지 창 · [예외로 유지] · 띠의 속성 · 점검의 [예외…] · 게이트 A [예외] → 창 ‘표준 예외로 유지’에 대상 ‘<엔터티>.<속성>’,  |
| BH-model-326 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 표준 예외로 유지 창 · 사유가 비어 있을 때 → [예외 기록] 비활성 |
| BH-model-327 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 표준 예외로 유지 창 · 사유 입력 후 [예외 기록] → 속성이 예외가 되고 창이 닫히며 토스트 ‘‘<엔터티.속성>’을 예외로 기록했습니다 — 남은 미준수 <n> |
| BH-model-328 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 표준 예외로 유지 창 · [예외 기록] — 속성 이름이 바뀌었거나 삭제됨 → 창이 닫히고 토스트 ‘예외로 둘 속성을 찾지 못했습니다(<속성>) — 이름이 바뀌었거 |
| BH-model-329 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 표준 예외로 유지 창 · [취소] · Esc → 창이 닫힘 |
| BH-model-330 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 패널 열기(준수율 막대 ‘모델 검증’ 또는 [확정 신청 <n>]) → 머리에 ‘막음 <n>’ · ‘경고 <n>’, 묶음 셋마다 수와 항목 표  |
| BH-model-332 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · [다시 검사] 클릭 → 다시 계산하고 토스트 ‘모델 검증을 다시 실행했습니다 — 막음 <n> · 경고 <n>’ |
| BH-model-333 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · [엑셀로 내려받기] 클릭 → 검증 결과 엑셀을 내려받음 — 목업은 토스트 ‘모델 검증 결과를 엑셀로 내려받았습니다 — <시스템>_<영역>_모델 |
| BH-model-335 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 게이트 A · 물리로 가는 길에 열림 또는 띠의 [점검 보기] → 맨 위 띠 ‘물리 반영 전 점검(게이트 A) — 테이블명 · 미매핑 · 타입 |
| BH-model-336 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 구조 › 물리 정보 행의 [맞추기] 클릭 → standardize.html?area=<영역>&f=todo&e=<엔터티>(&a=<속성>)로 이동 |
| BH-model-337 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 물리 정보 · 표준이 아닌 속성 행의 [예외…] 클릭 → 그 속성의 ‘표준 예외로 유지’ 창이 열림 |
| BH-model-338 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 엔터티 용어 신청 중인 테이블명 행 → 표준 › 테이블명 미정 행의 이유 칸에 ‘엔터티 용어 신청 중’(막음) + [고치기] |
| BH-model-339 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 게이트 A · [경고 확인 후 계속] · [물리 보기로 열기] 클릭 → 물리 보기로 전환하고 토스트 ‘경고 <n>건을 남긴 채 물리 모델을 열 |
| BH-model-342 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · [확정 신청 <n>] 클릭으로 열기 → 모델 검증 패널이 열리고 첫 항목 버튼에 포커스 — 머리 ‘막음 <n>’은 [확정 신청] 배지와 같은  |
| BH-model-343 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 항목 이름 클릭 → 캔버스에서 그 엔터티(속성 항목이면 그 속성 행도)를 선택해 가운데로(보기에 없으면 전체 보기로), 검증 패널은 열린 채 |
| BH-model-344 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 표준 항목의 [고치기] 클릭 → 표준 맞추기의 그 항목(standardize.html?area&f=todo&e&a)으로 이동 |
| BH-model-345 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · [예외…] 클릭(속성 행만) → 그 속성의 ‘표준 예외로 유지’ 창이 열림 |
| BH-model-346 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 막음이 남아 있을 때 → [확정 신청 계속 (막음 <n>건)]이 흐리게 보이고 그 위에 이유 ‘막음 <n>건이 남아 있습니다 — 모두 풀면 신 |
| BH-model-347 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 막음을 모두 풀었을 때 → 성공 띠 ‘막음이 없습니다 — 확정 신청을 이어서 할 수 있습니다.’, [확정 신청 계속] 활성 — 누르면 ‘모델  |
| BH-model-348 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 표준 묶음의 ‘표준 맞추기에서 한꺼번에’ 클릭 → standardize.html?area=<영역>&f=todo로 이동 |
| BH-model-349 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · [×] 닫기 → 1920px보다 좁고 선택이 없으면 우측 패널을 모두 접고, 아니면 엔터티 패널로 |
| BH-model-350 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · 패널 열기 → 부제 ‘<시스템> › <영역> · v<n>’, 준수율 · 예외 수 · ‘v<기준> 확정본 대비 엔터티 ±<n> |
| BH-model-351 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · 신청 중 용어로 준수에 들어간 속성이 있을 때 → ‘연결된 용어 신청 <n>’ 표(속성 · 문서 링크 approvals.ht |
| BH-model-352 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · 결재선 표시 → ‘DA 승인(필수)’과, 시스템 설정에서 최종 승인을 쓰면 ‘최종 승인 (기관 담당자)’ 단계 — 쓰지 않으 |
| BH-model-353 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · 참조자 기본값 → 나를 뺀 기관 담당자 한 명이 칩으로 들어가 있음 — 없으면 ‘없음’ |
| BH-model-354 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [+ 참조자] 클릭 후 목록에서 고르기 → 고른 사람이 칩으로 추가되고 목록이 닫힘 — 더 고를 사람이 없으면 버튼 비활성 |
| BH-model-355 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · 참조자 칩(✕) 클릭 → 그 참조자가 빠짐 |
| BH-model-356 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · 신청 사유가 비어 있을 때 → [확정 신청] 비활성 |
| BH-model-357 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [확정 신청] 클릭 — 정상 → 참조자 · 사유 · 제출 시점 모델 사본을 담은 새 결재 문서를 만들고 다시 열려 검토 중( |
| BH-model-358 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [확정 신청] — 같은 영역 · 버전의 신청이 이미 진행 중 → 새 문서를 만들지 않고 알림 ‘이미 진행 중인 확정 신청 < |
| BH-model-359 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [확정 신청] — 제출 직전 재검사에서 막음이 있을 때 → 신청하지 않고 위험 토스트 ‘제출 직전 재검사: 막음 <n>건(( |
| BH-model-360 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [확정 신청] — 다른 탭이 더 최근에 저장했을 때 → 신청하지 않고 토스트 ‘다른 탭에서 이 버전이 더 최근에 저장됐습니다 |
| BH-model-361 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · [확정 신청] — 연결된 용어 신청이 반려 · 회수됐을 때 → 신청하지 않고 토스트 ‘용어 신청이 반려·회수된 속성 <n>건 |
| BH-model-362 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [확정 신청] — model.submit 없음 → 신청하지 않고 토스트 ‘확정 신청 권한이 없습니다 — 담당 시스템의 모델러 |
| BH-model-363 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · [확정 신청] — 결재선 담당자가 없을 때 → 신청하지 않고 토스트 ‘<시스템> 모델을 처리할 <단계> 담당자가 없습니다 — |
| BH-model-364 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 확정 신청 패널(PN-38) · [취소] · [×] → 패널이 닫히고 [패널] 탭 표시 |
| BH-model-365 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확정 신청 회수 창 · [회수] 클릭(검토 중 · 내 신청) → 창 ‘확정 신청 회수 · <문서>’, 설명 ‘<문서> 결재가 취소되고, 이 업무 영역의 잠금이 풀 |
| BH-model-366 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확정 신청 회수 창 · 회수 사유가 비어 있을 때 → [회수] 비활성 |
| BH-model-367 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확정 신청 회수 창 · 사유 입력 후 [회수] → 문서가 회수 상태가 되고(이력에 사유 추가) 다시 열려 편집 가능, 알림 ‘<문서> 확정 신청을 회수했습니다 — |
| BH-model-368 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확정 신청 회수 창 · [회수] — 이미 결재가 끝났거나 내 신청이 아님 → 토스트 ‘회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다’ — 역할이 |
| BH-model-369 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [표] · Ctrl+F · 트리 ‘표 보기 · 일괄 편집’ → 캔버스 전체를 덮는 ‘속성 표 보기’가 열리고(사전 패널 접힘 · 안내  |
| BH-model-370 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [다이어그램으로 (Esc)] · Esc · [다이어그램] → 표 보기가 닫히고 사전 패널 상태가 돌아오며 포커스가 열기 전 위치(없으면 |
| BH-model-371 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 표 열림 → 열: 선택 · 상태 · 엔터티(참조면 ‘· 참조’) · 속성명(PK ‘#’, FK ‘(FK)’) · 물리명 · 타입 · 필 |
| BH-model-372 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 거르기 칩(전체 · 미준수 속성 · 보안 · 비대상) 클릭 → 그 조건의 속성만 보이고 칩이 눌림 표시, 표시 행 수 300으로 초기화 |
| BH-model-373 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 찾기 칸 입력 → 논리명(통합은 물리명도)에 들어간 행만 남기고 맞는 글자를 강조, ‘찾은 행 <n>건( · 논리명 <n>건)’ — 한 |
| BH-model-374 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 맞는 속성이 없을 때 → ‘조건에 맞는 속성이 없습니다.’ + [거르기 해제] |
| BH-model-375 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 행이 300개를 넘을 때 → 300행만 그리고 [다음 <n>개 보기]와 ‘남은 <n>개 · 찾기나 거르기로 좁히면 빠릅니다’ — 누르면 |
| BH-model-376 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [바꾸기…] 클릭 → ‘바꿀 말’ 칸과 [보이는 행 논리명 바꾸기](찾은 행과 바꿀 말이 있어야 활성)가 나옴 |
| BH-model-377 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [보이는 행 논리명 바꾸기] 클릭 → 보이는 행(참조 엔터티 제외)의 논리명에서 찾은 말을 바꾸고 표준 매칭을 다시 하도록 상태를 조합 |
| BH-model-378 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 행 확인란 · 머리 확인란 → 행이 선택되고 일괄 편집 줄이 나타남, 머리 확인란은 보이는 행 모두 선택/해제(일부만이면 중간 표시)  |
| BH-model-379 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 일괄 편집 줄 → ‘표시된 선택 <n>( · 숨겨진 선택 <n>)’(툴팁에 속성 이름 8개까지), 도메인 · 필수 · 표준(대상/비대상 |
| BH-model-380 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:개인정보 보호조치(R5) | 테스트 없음 | 표 보기(PN-31G) · 표준 ‘비대상’ 고르기 → ‘비대상 사유 *’ 칸이 나오고 포커스 |
| BH-model-381 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 바꿀 항목 없이 적용 → 토스트 ‘바꿀 항목을 고르세요’ |
| BH-model-382 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 표 보기(PN-31G) · 비대상 사유 없이 적용 → 위험 토스트 ‘비대상 사유를 입력해야 합니다 — 확정 결재에서 DA가 검토합니다’, 사유 칸 포커스 |
| BH-model-383 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [표시된 <n>개 적용] → 보이는 선택 속성에 도메인(타입 포함) · 필수 · 비대상(사유)/대상을 적용하고 선택에서 빼며, 토스트  |
| BH-model-384 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 숨겨진 선택이 있을 때 [숨겨진 <n>개 포함…] → 첫 클릭은 ‘한 번 더 눌러 숨겨진 <n>개 포함 적용’으로 바뀌고, 그대로 한  |
| BH-model-385 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · [선택 해제] → 선택이 모두 풀리고 일괄 편집 줄이 사라짐 |
| BH-model-386 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 조회 전용 · 잠김 → 선택 확인란 · 바꾸기 · 일괄 편집 줄이 숨겨지고 보기 · 찾기만 됨 |
| BH-model-387 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 연동 · 트리에서 엔터티 · 속성 행 선택 → 캔버스에서 그 엔터티를 선택하고(속성이면 패널 표의 그 행 강조) 트리 명령이 맞춤이면 가운데로 이동,  |
| BH-model-388 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 연동 · 트리에서 지금 보기에 없는 엔터티 선택 → 패널에 그 엔터티를 열고 토스트 ‘‘<엔터티>’은(는) 지금 보기(<보기>)에 없습니다 — 트리에서 |
| BH-model-389 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 연동 · 트리에서 보기 · 용어 · 도메인 행 선택 → 보기는 그 보기를 열고, 용어 · 도메인은 왼쪽 열 사전 탭을 그 이름으로 검색 |
| BH-model-390 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 연동 · 트리 ‘사용 엔터티 강조’ · ‘사용처 (관계)’ → 해당 엔터티들이 2.4초 동안 강조되고 토스트 ‘<내용> — 캔버스에 강조했습니다’ 또는 |
| BH-model-391 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 연동 · 캔버스 선택 바꾸기 → 트리도 같은 엔터티(트리에서 고른 속성은 유지)를 선택 표시 |
| BH-model-392 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 · 끌어 놓기 · 트리 엔터티를 캔버스로 끄는 동안 → 캔버스가 배치 가능 상태로 표시(시스템 전체 ERD 제외) |
| BH-model-393 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 · 끌어 놓기 · 같은 영역 엔터티를 다른 보기에 놓기 → 놓은 위치(8px 격자)에 그 보기로 배치하고 토스트 ‘‘<엔터티>’을(를) ‘<보기>’ 보 |
| BH-model-394 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 · 끌어 놓기 · 전체 보기에 놓기 · 이미 이 보기에 있는 엔터티 → 선택만 하고 토스트 ‘전체 보기에는 모든 엔터티가 있습니다 — 다른 보기를 열고 |
| BH-model-395 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 · 끌어 놓기 · 다른 영역(같은 시스템, 확정본 있음) 엔터티 놓기 → 그 영역 최신 확정본의 엔터티를 참조(PK · ‘명’ 속성 6개까지, 조회 전 |
| BH-model-396 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 · 끌어 놓기 · 다른 시스템 영역의 엔터티 놓기 → 토스트 ‘다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다’ |
| BH-model-397 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 · 끌어 놓기 · 확정본이 없는 영역 · 확정본에 없는 엔터티 놓기 → 토스트 ‘<영역>에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된  |
| BH-model-398 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 · 끌어 놓기 · 이미 참조 중인 엔터티 놓기 → 그 참조로 이동하고 토스트 ‘이미 참조하고 있습니다 — ‘<엔터티>’’(다른 보기면 그 보기에 배치) |
| BH-model-399 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘새 엔터티’ · ‘새 테이블’ → 표 보기를 닫고 엔터티 도구를 켜고 토스트 ‘캔버스에서 엔터티를 놓을 곳을 클릭하세요 |
| BH-model-400 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘새 관계’ → 표 보기를 닫고 관계 도구를 켬 |
| BH-model-401 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘이름 바꾸기’(엔터티 · 속성) → 엔터티는 캔버스 제목 입력 칸, 속성은 캔버스 속성 입력 칸이 그 대상으로 열림(대 |
| BH-model-402 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘속성 추가’ · ‘컬럼 추가’ → 그 엔터티로 이동해 새 속성 입력 행을 엶 |
| BH-model-403 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘엔터티 삭제’ · ‘참조 해제’ · ‘속성 삭제’ → 캔버스 · 속성 표와 같은 삭제 확인(영향 미리보기)이 그 대상으 |
| BH-model-404 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘위로’ · ‘아래로’ · ‘식별자(PK)로 지정/에서 빼기’ → 속성 표의 같은 동작이 실행됨(같은 확인 · 같은 되돌 |
| BH-model-405 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘보기에 배치…’ → 작은 창 ‘‘<엔터티>’ 배치할 보기’ — 보기마다 확인란(전체 보기 제외) · ‘전체 보기에는 늘 |
| BH-model-406 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘보기에서 빼기’ → 지금 보기에서 엔터티를 빼고 토스트 ‘‘<엔터티>’을(를) ‘<보기>’ 보기에서 뺐습니다 · 엔터티 |
| BH-model-407 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘갱신 · 원본 v<n> 확정본으로’ → 엔터티 패널의 [원본 v<n>로 갱신]과 같음 |
| BH-model-408 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘관계선만 숨기기’ · ‘관계선 다시 보이기’ → 지금 보기에서 그 선을 숨기거나 다시 보이고 토스트 ‘<부모> → <자 |
| BH-model-409 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘FK 만들기’ · ‘FK 만들기 (게이트 A)’ → 자식에 같은 이름의 속성이 없으면 묻지 않고 부족한 FK 컬럼을 추 |
| BH-model-410 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘FK 만들기’ — 만들 수 없는 경우 → 토스트 ‘이미 FK가 있습니다’ · ‘M:N 관계는 먼저 해소하세요’ · ‘F |
| BH-model-411 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · ‘식별로 전환’ · ‘비식별로 전환’ · ‘관계 삭제’ · ‘M:N 해소’ → 그 관계의 패널을 열고(보기에 없으면 전체 |
| BH-model-412 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘새 보기’ · ‘복제’ · ‘이름 바꾸기’(보기) → 작은 창(복제는 ‘‘<보기>’ 복제’ — 배치 · 위치 · 숨긴  |
| BH-model-413 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘보기 삭제’ → 작은 창 ‘‘<보기>’ 보기를 지울까요? 엔터티와 관계는 그대로 남고, 이 보기의 배치(엔터티 <n>개 |
| BH-model-414 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · ‘열기’(보기) → 그 보기를 열고 전체 맞춤, 화면 읽기 ‘보기 <이름> 열림’ |
| BH-model-415 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 트리 메뉴(모델 화면에서 실행) · 다른 영역 엔터티의 ‘지금 영역(<영역>)에 참조 추가’ → 트리 끌어 놓기와 같은 참조 추가(같은 시스템 · 확정본 조 |
| BH-model-416 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · 명령 실행 시점에 대상을 찾지 못할 때 → 실행하지 않고 토스트 ‘이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐 |
| BH-model-417 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · 다른 화면의 트리에서 객체 명령을 고른 뒤 모델 화면으로 이동 → 15초 안 · 같은 사용자 · 같은 영역이면 도착 후  |
| BH-model-418 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 메뉴(모델 화면에서 실행) · 이 화면에서 처리하지 않는 명령 → 토스트 ‘이 명령은 이 화면에서 실행할 수 없습니다’ |
| BH-model-419 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · 트리 ‘다른 영역으로 옮기기…’ → 창 ‘‘<엔터티>’ 다른 영역으로 옮기기’ — 같은 시스템의 다른 영역 목록(편집 권한 없음 ·  |
| BH-model-420 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · 같은 시스템에 다른 영역이 없을 때 → 안내 ‘같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.’,  |
| BH-model-421 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · 불가 영역 고르기 → 아래에 이유(‘편집 권한이 없습니다’ · ‘결재가 진행 중입니다 — 회수한 뒤 옮깁니다’ · ‘확정본입니다 —  |
| BH-model-422 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · [옮기기] 클릭 → 이 영역을 먼저 저장하고 대상 영역에 엔터티를 넣은 뒤(대상의 참조는 실체로, 다른 작업 중 영역의 참조는 새 원 |
| BH-model-423 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · [옮기기] — 이 영역 저장 실패 → 아무것도 옮기지 않고 원래대로, 토스트 ‘이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침 |
| BH-model-424 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · [옮기기] — 대상 영역 저장 실패 → 이 영역을 원래대로 되돌려 저장하고 토스트 ‘대상 영역에 저장하지 못해 옮기지 않았습니다 —  |
| BH-model-425 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 다른 영역으로 옮기기 창 · [취소] · Esc → 창이 닫히고 연 곳으로 포커스 |
| BH-model-426 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 다른 탭에서 이 영역 상태(신청 · 확정 · 단계 · 버전)가 바뀌었을 때 → 편집하지 않고 위험 토스트 ‘이 업 |
| BH-model-427 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 편집 공통 · 실행 시점 확인 · 편집 시도 — 다른 탭에서 내 역할이 바뀌었을 때 → 편집하지 않고 역할 변경 안내 토스트(새로고침 요청) |
| BH-model-428 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 다른 탭에서 편집 권한 · 담당 시스템이 회수됐을 때 → 편집하지 않고 토스트 ‘편집 권한이 바뀌었습니다(다른 탭 |
| BH-model-429 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 저장 충돌로 편집이 막힌 탭 → 토스트 ‘다른 탭에서 이 버전을 먼저 저장했습니다 — 덮어쓰지 않도록 편집을 막았 |
| BH-model-430 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 확정본 → 토스트 ‘확정본은 고칠 수 없습니다 — [v<n+1> 작업 시작]으로 다음 작업 버전을 여세요’ |
| BH-model-431 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 검토 중 · 제출 사본 → 토스트 ‘검토 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 다음 작업 버전 |
| BH-model-432 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 담당 시스템이 아닌 모델러 → 토스트 ‘담당 시스템에 <시스템>이 없어 조회만 할 수 있습니다’ |
| BH-model-433 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 편집 공통 · 실행 시점 확인 · 편집 시도 — 편집 역할(모델러 · 업무 담당자)이 없는 사람 → 토스트 ‘모델 편집은 모델러 · 업무 담당자 역할만 할 수 있 |
| BH-model-434 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 편집 공통 · 실행 시점 확인 · 편집 시도 — 예시 화면(?state=) → 토스트 ‘예시 화면은 조회 전용입니다 — 저장·확정 신청이 되지 않습니다. 실제 작 |
| BH-model-435 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 편집 공통 · 실행 시점 확인 · 참조 엔터티 고치기 시도(이름 · 속성 · 삭제 외 편집) → 토스트 ‘‘<엔터티>’은(는) 공통 영역의 참조 엔터티입니다 —  |
| BH-model-436 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 자식 속성의 물리명만 부모 키와 같을 때(논리명은 다름 · 대소문자만 다름 포함) → 겹침으로 보고 창을 띄움 — 묻지 않고 같 |
| BH-model-437 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 창이 열릴 때 행의 기본 선택 → 물리명이 같고 타입 계열(문자 · 숫자 · 날짜)이 맞고 다른 관계의 FK가 아니면 [기존 속 |
| BH-model-438 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 기존 속성이 다른 관계의 FK일 때 → [기존 속성을 FK로 사용]이 흐려지고 이유 ‘<부모> → <자식> 관계의 FK입니다 — |
| BH-model-439 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 기존 속성이 자식의 식별자(PK)인데 비식별 관계일 때 → [기존 속성을 FK로 사용]이 흐려지고 이유 ‘<자식>의 식별자(PK |
| BH-model-440 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · [기존 속성을 FK로 사용]을 고르고 확정 → 그 속성이 FK가 됨 — 이름 · 정의 · 예외 사유는 그대로, 타입 · 길이 · |
| BH-model-441 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 새 이름 입력 → 입력하는 즉시 검사 — ‘이름을 입력하세요’ · ‘<자식>에 이미 있는 이름입니다’ · ‘이 창의 다른 새 이 |
| BH-model-442 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · [모두 기존 속성 사용] · [모두 새 이름] 클릭(2건 이상일 때 보임) → 쓸 수 있는 행은 모두 기존 속성 사용으로(흐린  |
| BH-model-443 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 겹치지 않는 FK가 함께 있을 때 → 창 아래 ‘겹치지 않는 FK <n>개는 부모 키와 같은 이름으로 추가합니다.’ — 그 FK |
| BH-model-444 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 확인란 켜기 — 자식에 같은 이름(논리명 또는 물리명)의 속성이 있을 때 → PK로 바꾸지 않은 채 중복 속성 해소 창이 열림(자식이 여럿 |
| BH-model-445 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · PK 확인란 켜기 — 그 엔터티에 재귀 관계가 있을 때 → 중복 속성 해소 창 ‘재귀 관계 — 역할명을 정하세요’(제안 ‘상위<속성>’ · UP |
| BH-model-446 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 관계 패널 · 유형 · 식별 전환 [적용] — 손자 엔터티에 같은 이름의 속성이 있을 때 → 중복 속성 해소 창이 열림(취소 문구 ‘유형 변경 취소’) — 확정하 |
| BH-model-447 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 속성 편집 표 · 토스트 [이 컬럼도 지우기] 클릭(PK 끄기 · 삭제 뒤) → 누르는 순간 다시 확인해, 아직 일반 속성인 컬럼만 지우고(자식 식별자로 남은 컬 |
| BH-model-448 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 등급 거르기 칩(전체 · 막음 · 경고) 클릭 → 고른 등급의 항목만 보이고 칩마다 건수 — 묶음 머리의 막음 · 경고 수는 그대로 |
| BH-model-449 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 정의 · 설명 항목의 [입력] 클릭 → 그 행 아래에 입력 칸이 열림(‘Enter 저장 · Esc 취소 · <n>자 이상, 이름과 다르게 —  |
| BH-model-450 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 패널 아래 기준 안내 → ‘정의 · 설명 기준: 비어 있음 = <막음/경고> · 이름과 같음 · <n>자 미만 = <경고/막음/검사 안 함>’ |
| BH-model-451 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 관계 없이 들어온 FK 후보 컬럼이 있을 때(엑셀 가져오기의 참조 오류 컬럼) → 구조 › ‘관계 없는 FK 후보 컬럼’에 경고 행 ‘참조 < |
| BH-model-452 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 모델 검증 패널 · M:N 미해소 행의 [관계 열기] 클릭 → 그 관계를 선택하고 관계 패널을 엶 |
| BH-model-453 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 검증 패널 · 편집할 수 없을 때(조회 전용 · 검토 중 · 확정본) → [입력] · [예외…]가 보이지 않음 — 목록과 [고치기] · [맞추기] 링크는 그 |
| BH-model-454 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 엔터티 탭 · ‘정의’ 칸에 입력하고 벗어남 → 엔터티 정의를 그 자리에서 저장하고(다시 그리지 않음) 모델 검증 수가 갱신 — 안내 ‘엑셀 정의 |
| BH-model-455 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 엔터티 패널 · 엔터티 탭 · 조회 전용 · 참조 엔터티 → ‘정의’가 입력 칸이 아니라 글로 보임(없으면 ‘없음’) |
| BH-model-456 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 속성 편집 표 · 상세 · 속성 행 선택 → 상세에 타입(타입명 · 도메인)과 ‘길이 · 소수점’이 따로 보임(없으면 ‘—’) |
| BH-model-457 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 표 보기(PN-31G) · 표 보기 열기 → PK 속성은 이름 앞에 작은 ‘PK’ 글자, 타입은 타입 · 길이 · 소수점 세 열로 보임 |
| BH-model-458 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계선 · 1:1 비식별 관계 → 점선으로 그림 — 선은 식별이면 실선, 아니면 점선(관계 패널 머리의 작은 선도 같음) |
| BH-model-459 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 캔버스 · 표시 단계 · 물리 보기에서 ‘키만’ 단계(자동 · 직접 선택) → PK 줄만 남고 PK/FK · 컬럼명 칸만 보임(타입 · 길이 · 소수점 · 속성명 |
| BH-model-460 | BH | P5 | T-P2-406, T-P2-504, T-P2-603, P5:모델링 완성도(W2) | 테스트 없음 | 범례 · 물리 보기일 때 → 범례 맨 위에 ‘테이블 ERD 한 줄 = PK/FK │ 컬럼명 │ 타입 │ 길이 │ 소수점 │ 속성명 · 표시 ‘키만’에서는 타입 ~ |
| BH-model-461 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 엔터티 표시 · 마이페이지 › 환경 › 캔버스 밀도 설정에 따라 → 속성 한 줄 높이가 촘촘 16 · 기본 20 · 넓게 24px(글자 12px 그대로 |
| BH-model-463 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · 복합 PK — 자식 속성 하나가 두 부모 키에 맞을 때(한 키에는 물리명, 다른 키에는 논리명) → 먼저 그 속성을 쓰기로 한  |
| BH-model-464 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 식별 관계가 되돌아오는 연결 · PK 지정(식별 관계 순환) → 아무것도 만들지 않고 위험 토스트 ‘식별 관계가 돌아옵니다(<A> →  |
| BH-model-465 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 관계는 있는데 FK가 성립하지 않을 때(FK 컬럼 없음 · 짝 안 맞음) → 구조 › ‘관계의 FK 누락’에 막음 행 ‘<부모> → <자식>  |
| BH-model-466 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · PK인데 필수가 꺼진 속성이 있을 때(옛 사본 · 가져온 사본) → 구조 › ‘PK 필수 꺼짐’에 막음 행 ‘PK인데 필수(NOT NULL)가 |
| BH-model-467 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · [확정 신청] — 정상 제출 때 문서에 남는 것 → 제출 사본(타입명 · 길이 · 소수점 분리, 엔터티 · 속성 id 포함) |
| BH-model-468 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 엔터티 · 속성을 새로 만들 때 · 저장할 때 → 모든 엔터티 · 속성이 다시 쓰이지 않는 id를 갖고 저장 · 제출 사본에 그대로 남음 — 속 |
| BH-model-469 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 중복 속성 해소 창 · FK 복구 — 겹치는 자식 속성이 이 관계에서 이미 다른 부모 키의 짝일 때 → [기존 속성을 FK로 사용]이 흐려지고 이유 ‘ |
| BH-model-470 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 관계 만들기 · 식별 관계끼리 고리를 닫는 연결 · 식별 전환 — 자식의 기존 PK를 그대로 쓰게 되어 더 내려보낼 키가 없는 경우, 부모에 식별자가  |
| BH-model-471 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 엔터티 안 컬럼 물리명 중복 · 영역 안 테이블 물리명 중복(대소문자 무시) · 엔터티명 중복이 있을 때 → 구조에 막음 행 ‘컬럼 물리명 중 |
| BH-model-472 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 처음 표준화 진행 띠 · 한 번도 확정되지 않은 영역을 열 때 → 머리 아래에 ‘처음 표준화 ✓ 모델 등록 → ② 표준 입히기 → ③ 남은 용어 → ④  |
| BH-model-473 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 처음 표준화 진행 띠 · 확정본이 있는 영역 · 제출 사본(?snap=) → 띠가 보이지 않음(첫 확정 뒤 자동으로 사라짐) |
| BH-model-474 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 머리 · 처음 표준화 진행 띠 · 단계 버튼 클릭 → ② [표준 맞추기] → standardize.html?area&f=todo, ③ [용어 자동분석] → ter |
| BH-model-475 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 처음 표준화 진행 띠 · [닫기] 클릭 → 띠가 사라지고 토스트 ‘‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이 |
| BH-model-477 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 주소 · 진입 · 표준 맞추기 · 용어 자동분석 반영 뒤 도착 — 남은 할 일 안내 → 반영 토스트에 이어 ‘남은 할 일 <n>건(사전에 있음 <n> · 미등록  |
| BH-model-478 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 주소 ?check=1 → 열리자마자 모델 검증 패널이 열림 |
| BH-model-479 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 빈 모델 · 엔터티가 하나도 없는 영역(전체 보기) → 캔버스 가운데 ‘아직 엔터티가 없습니다 — 어떻게 시작할까요?’ + [모델 엑셀로 시작](imp |
| BH-model-480 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 캔버스 · 빈 모델 · 편집할 수 없는 사용자 · 잠긴 버전 → 시작 버튼 없이 ‘아직 엔터티가 없습니다’만 보임 |
| BH-model-481 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 모델 검증 패널 · 한 번에 처리 · 묶음 머리 — 처리할 것이 있을 때 → 구조: ‘FK 후보 <n>건 [관계 한 번에 만들기]’ · ‘FK 타입 불일치 <n> |
| BH-model-482 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 모델 검증 패널 · 한 번에 처리 · [관계 한 번에 만들기] 클릭 → 엑셀이 가리킨 부모 테이블 · 키를 물리명으로 찾아 관계(1:N 비식별)를 만들고 후보 컬 |
| BH-model-483 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 한 번에 처리 · [관계 한 번에 만들기] — 처리하지 못한 후보 → 그 후보는 만들지 않고 구조 묶음에 후보마다 이유 한 줄: ‘… 부모 테 |
| BH-model-484 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · 한 번에 처리 · [부모 키 타입으로 맞추기] 클릭 → 부모 키와 타입이 다른 FK 컬럼(관계 패널 · DDL과 같은 짝 — fkOf가 짝지은 |
| BH-model-485 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 정의 · 설명 한 번에 입력 창 · [표로 한 번에 입력] 클릭 → 엔터티 · 속성 · 지금 상태 · 정의 칸 표가 뜸 — 칸에 적고 [저장]하면 바뀐 칸만 저장 |
| BH-model-486 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 정의 · 설명 한 번에 입력 창 · 칸에 여러 줄을 붙여 넣기 → 붙여 넣은 글은 엑셀과 같은 규칙으로 읽음(셀 시작의 따옴표만 인용 — 셀 중간의 12" 같은  |
| BH-model-487 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 정의 · 설명 한 번에 입력 창 · [정의 채울 엑셀 받기] 클릭 → 이 영역의 모든 엔터티 · 속성을 ‘엔터티명 · 속성명 · 정의’ 양식으로 내려받고 감사 로 |
| BH-model-488 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 정의 · 설명 한 번에 입력 창 · [채운 엑셀 올리기]로 파일 고르기 → 정의 칸만 읽어 이름으로 짝지어 표에 채움(목록 밖 항목은 저장 때 함께 반영) — ‘ |
| BH-model-489 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 엑셀 불일치 값 고르기 창 · [값 고르기] 클릭 후 행마다 고르고 [고른 값으로 정리] → 행마다 논리명 · 설명 후보(지금 값 + 엑셀의 다른 값)를 골라 반 |
| BH-model-490 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · FK 컬럼의 타입이 부모 키와 다를 때 · 엑셀 행마다 논리명/설명이 달랐던 항목 → 구조 › ‘FK 타입이 부모 키와 다름’(경고) · 이름 |
| BH-model-491 | BH | P3 | T-P2-406, T-P2-504, T-P2-603, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 주소에 &then=std — 표준 맞추기 · 용어 자동분석 결과를 가지고(또는 없이) 도착 → 결과를 모델에 반영 · 저장한 뒤 곧바로 표준 맞 |
| BH-model-492 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · 처음 표준화 진행 띠 · 편집 권한이 없는 사용자 · 확정 결재 중인 모델러 → 권한이 없으면 단계 버튼이 보이지 않고 지금 단계에 ‘모델러가 처리할 단 |
| BH-model-493 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 처음 표준화 진행 띠 · 결재 중인 제출 사본을 볼 수 없는 사용자 → 집계도 띠도 보이지 않음(다른 화면과 같은 열람 판정) |
| BH-model-494 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · 엔터티가 하나도 없는 모델 → 버튼이 흐리게 보이고 이유 ‘엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요’ — 띠  |
| BH-model-495 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 검증 패널 · FK 컬럼의 타입이 부모 키와 다를 때 — 짝 판정 → 관계 패널 · DDL과 같은 FK 짝(fkOf)으로만 비교 — FK가 성립하지 않은 관 |
| BH-model-496 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 처음 표준화 진행 띠 · 비대상 규칙(*_TMP · FILLER* · REG_DT 등)에 맞는 미준수(조합 가능 · 미등록) 속성이 있을 때 → 그 속성 |
| BH-model-497 | BH | P4 | T-P2-406, T-P2-504, T-P2-603, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 모델 화면 전체(ERD 노드 · 트리 · 표 보기 · 속성 그리드 · 엔터티/관계 패널 · 확정 신청 패널 · 삭제 확인 · 영역 이동 · 시스템 전체 ERD · |
| BH-model-498 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 머리 · [확정 신청] · ‘처음 표준화’ 진행 띠가 보이고 띠의 지금 단계에 주 버튼이 있을 때 → [확정 신청]은 보조 버튼으로(한 화면에 주 버튼 하나) — |
| BH-model-499 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 영역 화면 메뉴 · 결재 중인 제출본을 볼 수 없는 사람이 모델 · 표준 맞추기 · DDL · 산출물을 열 때 → ‘표준 맞추기’ 미준수 배지는 그 사람 |
| BH-model-500 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 논리 변경 대기 · [물리에 반영] 클릭 → 물리 모델(마지막 반영 모델 pm)을 지금 논리 모델로 맞추고 띠가 사라짐 — 물리 보기 · 작업 |
| BH-model-501 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 안내 띠 · 논리 변경 대기 · [변경 보기] 클릭 → 모델 검증 패널이 열리고 ‘논리 · 물리 동기화’ 묶음 제목에 초점(게이트 A 안내 없이) — 묶음 |
| BH-model-502 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 확정 신청 패널(PN-38) · [확정 신청] — 정상 제출 때 문서의 check → 제출 사본은 서버 저장이 확인된 리비전(작업본)에서 만들고 물리 모델( |
| BH-model-503 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 이동 가로채기 · 서버에 저장되지 않은 편집이 있는 채로 링크 · 트리 · 왼쪽 칸 · 영역 메뉴로 다른 화면에 가거나 탭을 닫을 때 — 브라우저 보관 성공 →  |
| BH-model-504 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 이동 가로채기 · 같은 상황 — 브라우저 보관도 실패(?failrecover=1), 링크 · 트리(Enter 포함) · 메뉴 · 전체 검색 어느 경로든 → 이동하 |
| BH-model-505 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 캔버스 안내 띠 · 복구 사본 · 이 영역에 이 사용자의 복구 사본이 있는 채로 열 때 → 띠 ‘서버에 저장되지 않은 편집이 이 브라우저에 있습니다(<시각> ·  |
| BH-model-506 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 보관본 비교 창 · [비교] 클릭 → ‘보관본 비교 — <시각> · v<n> 보관본 ↔ 지금 서버본 v<n>’ — 3자 비교: 보관 시작 때 서버본 ↔ 보관본 ↔ |
| BH-model-507 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 주소 · 진입 · ?recover=1(마이페이지 › 복구 사본 [모델에서 열기]) → 복구 띠에 초점을 두고, 잠긴 사본이면 적용 없이 지금 버전과의 비교 창을  |
| BH-model-508 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 물리 보기(테이블 ERD) · 물리에 반영하지 않은 논리 변경이 있을 때 → 물리 보기는 마지막 [물리에 반영] 모델을 그림(app.js physicalModel |
| BH-model-509 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · [확정 신청] · 서버에 저장되지 않은 편집 · 이 버전의 브라우저 보관본 · 물리에 반영하지 않은 논리 변경 중 하나가 있을 때 → 버튼이 흐리고 이유 |
| BH-model-510 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 엔터티 다른 영역으로 옮기기 창 · 연결이 끊겼거나 서버에 저장되지 않은 편집이 있을 때 [옮기기] → 옮기지 않고 ‘연결이 끊겼거나 서버에 저장되지 않은 편집이 |
| BH-model-511 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 주소 · 진입 · 모델을 열 때 → 이 영역의 만료된 보관본(그 버전 확정 · 30일 지남)을 정리(app.js recoveryPurge(area)). 결재 중인 |
| BH-model-512 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 캔버스 · 엔터티 삭제 확인 창 · 엔터티 [삭제] 확인 창을 열 때 → 창에 되돌리기 범위 ‘되돌리기 — 이 버전을 확정하기 전까지 지운 항목(트리 · 더 |
| BH-model-513 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 캔버스 · 엔터티 삭제 · 삭제 확인 → 엔터티를 맵에서 지우지 않고 제자리 지움 표시(지운 시각 · 사람 · 지움 묶음) — 닿은 관계 · 보기 배치 ·  |
| BH-model-514 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 트리 · 더 보기 › 지운 항목 · [지운 항목 n] 또는 더 보기 › 지운 항목 열기 → 지운 묶음 목록(‘엔터티 삭제 · 산출물이력’ · 개수 · 지운  |
| BH-model-515 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 지운 항목 패널 · [되살리기] → 같은 id로 되살림 — 함께 지운 관계 · 자식 FK 표시 · 보기 배치가 원래 자리로 돌아오고 표준 상태는 지금 사전 기준으 |
| BH-model-516 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 지운 항목 패널 · [완전히 지우기…] → 확인 창 ‘완전히 지우기’ — 저장한 뒤에는 되살릴 수 없음(이전 확정본에서 다시 가져올 수 있음) · 감사 로그에 남 |
| BH-model-517 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 머리 띠 · 더 보기 › 가져오기 취소 · 확정 전 버전에 아직 취소하지 않은 가져오기 묶음이 있을 때 → 머리 띠 ‘<가져오기> — 엔터티 n개가 남아 있 |
| BH-model-518 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 가져오기 취소 창 · [가져오기 취소] 창을 열고 실행 → 그 묶음이 만든 엔터티 줄 — ‘가져온 그대로’ 기본 고름, ‘가져온 뒤 고침’ · 묶음 밖 관계가 가 |
| BH-model-519 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 더 보기 › 작업본 기록 · 작업본 기록 열기 → ‘가져오기 직전 · 일괄 적용 직전 · 되돌리기 직전 · 하루 첫 저장 때 자동으로 남는 시점’ 목록(엔터티 · |
| BH-model-520 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 작업본 기록 › 시점 비교 창 · 시점의 [비교] → 그 시점으로 되돌리면 생길 변경 행(되살아남 · 지운 항목으로 · 값 되돌림 · 시점 값으로 덮기)과 딸린  |
| BH-model-521 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 시점 비교 창 · [고른 항목 되돌리기] → 고른 항목만 그 시점 값으로(앞으로 가는 변경), 그 시점에 없던 항목은 지운 항목으로, FK 연결을 맞춤. 직전 상 |
| BH-model-522 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 시점 비교 창 · [전체 되돌리기…] → 두 번 확인 뒤 남이 바꾼 항목까지 모두 되돌림 — 공동 편집자에게 알림 ‘<모델> v<n> — 작업본 전체 되돌리기’, |
| BH-model-523 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 작업본 기록 · 지운 항목 · 가져오기 취소 · 버전이 결재 중이거나 확정본일 때 · 시점 비교 창에서 동료 편집이 아직 다 들어오지 않았을 때(동기화 중) →  |
| BH-model-524 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 복구 사본 띠 · [비교] 창 · 서버 미저장 편집의 복구 사본이 있을 때 [비교] → 띠 · 토스트의 숫자 = 비교 창의 행 수(‘바뀐 항목 n개’). 행 선택 |
| BH-model-525 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 모델 머리 줄 · 확정 신청 · 편집 중(결재 전) → 머리 줄 ‘신청 전 풀 것 n’(막는 항목 + 물리 반영 대기)을 중립 색으로 표시 · ‘경고 n’. 확정 |
| BH-model-526 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 모델 · 표준 맞추기/용어 자동분석에서 넘어온 적용(dbm-apply) · 넘어온 값을 읽은 뒤 그사이 동료가 같은 속성을 바꿨을 때 → 그 행은 덮지 않고 재검 |
| BH-model-527 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 주소 · 진입 · 삭제(30일 보관)된 업무 영역을 열 때 → 조회 전용으로 열고 안내 ‘…되살리려면 시스템 홈 보관함에서 [되살리기]’. 편집 버튼 흐리게 +  |
| BH-model-528 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · 작업 버전을 열 때 → 버전 배지가 ‘v{n} · 작업 전 / 작업 중 / 작업 완료 · 결재 전’으로 작성 상태를 함께 보여 줌(작업 전 = 기록 없음 |
| BH-model-529 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 실행 결과 없음 | 머리 · 모델 편집 권한이 있는 계정으로 작업 버전을 열 때 → [확정 신청] 옆에 [작업 완료 표시](작업 완료면 [작업 완료 풀기]) 버튼. 조회 전용 · 결 |
| BH-model-530 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 작업 완료 표시 창 · [작업 완료 표시] 클릭 → 서버에 저장되지 않은 편집이 있으면 ‘저장된 뒤 작업 완료로 표시하세요’ 오류. 아니면 확인 창: 엔터티 ·  |
| BH-model-531 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 작업 완료 표시 창 · 확인 창의 [작업 완료 표시] → 실행 직전 다시 확인(guard) 뒤 작성 상태 = 작업 완료(완료일 · 표시한 사람), 감사 ‘작업 완 |
| BH-model-532 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 패널 편집 · 작업 완료로 표시한 버전에서 아무 편집이나 시작 → 편집은 막히고 ‘작업 완료를 풀까요? — 고치면 작업 완료를 풀고 작업 중으로 돌아갑 |
| BH-model-533 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 머리 · [작업 완료 풀기] 클릭 → 확인 없이 작업 중으로 돌리고 감사 ‘작업 완료 풀기’, 버튼이 [작업 완료 표시]로 |
| BH-model-534 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 저장 · 작업 전 버전에서 첫 편집이 서버에 저장됨 → 작성 상태가 작업 중으로 바뀌고 시작일이 기록됨(배지 ‘v{n} · 작업 중’) |
| BH-model-535 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 단위 테스트만(E2E 없음) | 확정 신청 · 작업 완료로 표시하지 않은 채 [확정 신청] → 작업 완료를 묻지 않고 그대로 신청 흐름(강제 안 함). 신청 뒤 작성 상태는 작업 완료로 친다(배 |
| BH-model-536 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 캔버스 · 속성 상세 · 작업 버전에서 사전에서 삭제된 용어를 쓰는 표준 속성 → 속성 행에 ‘연결 끊김’ 표시(툴팁 ‘표준 연결 끊김(재검토) — 사전에서 삭제 |
| BH-model-537 | BH | P2 | T-P2-406, T-P2-504, T-P2-603 | 테스트 없음 | 확정본 · 제출 사본 조회 · 확정본 · 결재 중 사본에서 지금 사전에서 삭제된 용어를 쓰는 표준 속성 → 사본은 바뀌지 않고 그 속성에 ‘당시 표준 · 지금 삭 |
| BH-mypage-001 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 머리 · 마이페이지 열기 → 아바타(이름 첫 글자) · 이름 · 역할 배지 |
| BH-mypage-002 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 탭 · 탭 ‘프로필 · 내 신청 · 내 작업 · 알림 설정 · 보안 · 환경’ 클릭 → 해당 패널로 바뀜(주소 #탭으로 바로 열기 가능) — 주소 #값은 탭 이름 |
| BH-mypage-003 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 프로필 · 기본 정보 · 탭 열기 → 회사명 · 부서명 · 이름 · ID가 읽기 전용, 안내 ‘회사 · 부서 · 이름은 관리자가 바꿉니다.’ · ‘틀렸으면 관리자 |
| BH-mypage-004 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 연락처 · 전화번호 입력 → 숫자만 남기고(최대 11자리) 하이픈 자동 삽입 — 02로 시작하면 지역번호 2자리, 그 밖은 3자리 |
| BH-mypage-005 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 검증 · [저장] 때 전화번호 형식이 틀림 → 칸 아래 ‘전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)’, a |
| BH-mypage-006 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 검증 · [저장] 때 이메일 형식이 틀림 → ‘이메일 형식이 맞지 않습니다’ |
| BH-mypage-007 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 검증 · [저장] 때 다른 사용자가 쓰는 이메일(대소문자 무시) → ‘다른 사용자가 쓰는 이메일입니다’ |
| BH-mypage-008 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 검증 · [저장] 때 표시 이름이 빔 → ‘표시 이름을 입력하세요’ |
| BH-mypage-009 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 검증 · 오류가 보이는 칸을 고침 → 입력하는 즉시 다시 검사해 고쳐진 오류는 사라짐 |
| BH-mypage-010 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 표시 이름 · 저장된 표시 이름이 있을 때 → 표시 이름 칸에 저장값(없으면 계정 이름). 안내 ‘결재 문서 · 공동 편집 커서에 보이는 이름입니다.’ |
| BH-mypage-011 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 프로필 · 역할 · 탭 열기 → 내 역할 배지 · ‘담당 시스템: …’ · 안내 ‘자기 역할은 스스로 바꿀 수 없습니다.’ |
| BH-mypage-012 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 프로필 · 계정 · 탭 열기 → 계정 종류(내부 · 외주 · 감리) · 사업 이름 · 사용 기한(30일 이하면 ‘D-n’ 경고 배지), ‘조회 범위: 기관 전체  |
| BH-mypage-013 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 계정 · 역할 확인 대기가 있을 때 / 임시 비밀번호일 때 → ‘역할 확인 대기’ 배지 + 대기 내용 / ‘임시 비밀번호’ 배지 + ‘바꾸기 전에는 결 |
| BH-mypage-014 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 프로필 · 권한표 · 버튼 ‘권한표 보기’ 클릭 → 표 펼침(다시 누르면 접힘): 할 수 있는 일 × 모델러 · DA · 기관 담당자 · Admin · 감리 ·  |
| BH-mypage-015 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 역할 변경 요청 · 버튼 ‘역할 변경 요청’ 클릭 → 창 ‘역할 변경 요청’ — ‘관리자(이데이터)에게 요청합니다. …’ · 요청 역할 · 사유 * · |
| BH-mypage-016 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 요청 역할 목록 → 내게 없는 역할 추가(기관 담당자 · DA · 모델러 · Admin) + 담당이 아닌 사용 중 시스템별 ‘담당 시스템  |
| BH-mypage-017 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 검증 · 사유가 비어 있음(공백만 포함) → [요청] 비활성 + ‘사유를 입력해야 합니다’ |
| BH-mypage-018 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 버튼 ‘요청’ 클릭 → 창 닫히고 사용자 관리 권한이 있는 활성 사용자에게 공지 알림 ‘역할 · 담당 변경 요청 — {이름}: {역할}’( |
| BH-mypage-019 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 버튼 ‘취소’ 또는 Esc → 창 닫힘, 요청하지 않음 |
| BH-mypage-020 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 역할 · 링크 ‘요청 취소’ 클릭 → 요청 상태 사라지고 토스트 ‘역할 변경 요청을 취소했습니다’ |
| BH-mypage-021 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 403 화면에서 ?req=<역할>&what=<화면>으로 옴 → 창이 자동으로 열리고 해당 역할이 선택, 사유 ‘{화면} 화면 사용 필요’  |
| BH-mypage-022 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 역할 변경 요청 창 · 모델 화면에서 ?req=sys&sys=<시스템>으로 옴 → 창이 자동으로 열리고 ‘담당 시스템 추가 — {시스템}’ 선택, 사유 ‘{시스템 |
| BH-mypage-023 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 결재 위임 · DA · 기관 담당자가 아닐 때 → ‘결재 위임’ 행이 숨겨짐 |
| BH-mypage-024 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 결재 위임 · DA · 기관 담당자일 때 → 대리인 선택(나와 같은 결재 역할 · 내부 · 활성 · 임시 비밀번호 아닌 사람, ‘이름 · 역할’) ·  |
| BH-mypage-025 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 결재 위임 · 대리인 후보가 없을 때 → 경고 ‘같은 결재 역할을 가진 다른 사용자가 없습니다 — Admin에게 역할 부여를 요청하세요.’ |
| BH-mypage-026 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 · 검증 · 대리인 · 시작일 · 종료일 중 빈 값이 있거나 종료일이 시작일보다 앞 → 오류 토스트 ‘대리인 · 시작일 · 종료일(시작일 뒤)을 고르세 |
| BH-mypage-027 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 · 검증 · 저장 시점에 고른 사람이 더 이상 후보가 아님 → 오류 토스트 ‘그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)’, 목록  |
| BH-mypage-028 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 · 검증 · 고른 사람이 지금 나에게 위임 중 → 오류 토스트 ‘그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다’ |
| BH-mypage-029 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 · 버튼 ‘위임 저장’ 성공 → 바로 저장(아래 저장 막대와 무관), 감사 로그 ‘결재 위임’, 대리인에게 공지 알림 ‘결재 위임 — {이름}’, 상태 |
| BH-mypage-030 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 결재 위임 · 버튼 ‘위임 종료’ 클릭 → 위임 삭제, 감사 로그 ‘결재 위임 끝’, 토스트 ‘위임을 끝냈습니다’ |
| BH-mypage-031 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 신청 · 탭 열기 → 요약 ‘내 신청 N건 · 진행 중 N · 보완 필요 N(있으면 빨강) · 완료 N · 최근 신청 순’ + 최근 5건 표(신청번호 · 유형 |
| BH-mypage-032 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 신청 · 6건 이상일 때 → ‘최근 5건만 보여 줍니다 — 나머지 N건은 결재함에서’ |
| BH-mypage-033 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 신청 · 신청이 없을 때 → ‘신청한 문서가 없습니다’ |
| BH-mypage-034 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 신청 · 링크 ‘열기’ / 버튼 ‘결재함 › 내 신청에서 모두 보기’ → approvals.html?box=mine&doc=… / approvals.html? |
| BH-mypage-035 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 작업 · 탭 열기 → 내가 만든 결재 문서 · 엑셀 묶음(상태 · 보류 남은 기간) · 후보 등록 · 설정 · 관리 기록을 최신순 표(일시 · 구분 · 작업  |
| BH-mypage-036 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 작업 · 작업이 없을 때 → ‘아직 작업이 없습니다’ |
| BH-mypage-037 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 내 작업 · 안내 문구의 링크 ‘결재함’ → approvals.html로 이동 |
| BH-mypage-038 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 알림 설정 · 탭 열기 → 종류별 행(종류 · 앱 알림 · 메일), 저장값대로 체크(기본 켬). 메일은 정책상 필수면 체크 · 비활성 + ‘필수’, 선택이면 체크 |
| BH-mypage-039 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 알림 설정 · 앱 알림을 끈 종류가 있는 채로 열기 / 저장 → 안내 줄 ‘앱 알림 끔: {종류들}’, 저장 뒤 모두 켜져 있으면 ‘모든 앱 알림 받음’ |
| BH-mypage-040 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 알림 설정 · 앱 알림을 끄고 저장 → 그 종류의 새 알림이 알림 목록에 오지 않음 |
| BH-mypage-041 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 보안 · 인증 방식 · SSO 계정일 때 → ‘사내 SSO’ 배지 + ‘비밀번호는 기관 통합 인증({프로토콜})에서 바꿉니다’, 비밀번호 변경 행 숨김 |
| BH-mypage-042 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 보안 · 인증 방식 · 자체 계정일 때 → ‘ID · 비밀번호’ 배지 + ‘이 시스템의 자체 계정입니다’(SSO 겸용이면 ‘ · 로그인 화면에서 SSO도 쓸 수  |
| BH-mypage-043 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 보안 · 비밀번호 변경 · 검증 · 지금 비밀번호가 틀림 → ‘지금 비밀번호가 맞지 않습니다’, 지금 비밀번호 칸 포커스 |
| BH-mypage-045 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 보안 · 비밀번호 변경 · 검증 · 새 비밀번호가 지금과 같음 → ‘지금 비밀번호와 같습니다’ |
| BH-mypage-046 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 보안 · 비밀번호 변경 · 검증 · 확인이 다름 → ‘새 비밀번호가 서로 다릅니다’, 확인 칸 포커스 |
| BH-mypage-047 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 단위 테스트만(E2E 없음) | 보안 · 비밀번호 변경 · 버튼 ‘비밀번호 변경’ 성공 → 바로 적용 — 다른 기기 세션은 끝나고 이 세션은 유지, 감사 로그 ‘비밀번호 변경’(마이페이지), 칸 |
| BH-mypage-048 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 보안 · 접속 중인 세션 · 탭 열기 → 세션 표(기기 · 브라우저 · IP · 마지막 활동), 이 기기는 ‘이 기기’ 배지 · 로그아웃 버튼 없음 |
| BH-mypage-049 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 보안 · 접속 중인 세션 · 다른 세션의 [로그아웃] 클릭 → 행이 사라지고 토스트 ‘{기기} 세션을 로그아웃했습니다 — 그 기기는 다시 로그인해야 합니다’ |
| BH-mypage-050 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 보안 · 최근 로그인 · 탭 열기 → 최근 로그인 일시 · IP · 결과 목록 (목업은 고정 값) |
| BH-mypage-051 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 · 테마 · ‘라이트 · 다크 · 시스템’ 클릭 → 바로 적용(새로고침 없음, 입력 중인 값 유지) · 저장, 토스트 ‘테마를 ‘{값}’로 바꿨습니다’ |
| BH-mypage-052 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 · 표 밀도 · ‘촘촘 32 · 기본 36 · 넓게 44’ 클릭 → 바로 적용 · 저장, 토스트 ‘표 밀도를 ‘{값}’ 높이로 바꿨습니다 — 목록 · 표(모 |
| BH-mypage-053 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 · 시작 화면 · 선택 ‘홈 · 결재함 · 최근 업무 영역’ 바꾸기 → 저장, 토스트 ‘시작 화면을 ‘{값}’(으)로 바꿨습니다 — 다음 로그인부터’. 다음 |
| BH-mypage-054 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 · 단축키 · 체크 ‘한 글자 단축키(V·E·R·M) 사용’ 바꾸기 → 저장, 토스트 ‘한 글자 단축키를 켰습니다’ / ‘…껐습니다’ |
| BH-mypage-055 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 프로필(연락처 · 표시 이름) 또는 알림 설정 값을 바꿈 → 아래 저장 막대 표시 ‘저장하지 않은 변경 N건 · {탭들}’ + [변경 보기] · [ |
| BH-mypage-056 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 버튼 ‘변경 보기’ 클릭 → 팝업 ‘저장하지 않은 변경 N건’ — 탭 · 항목 · 이전 값 → 새 값(체크는 켬/끔, 빈 값은 ‘(빈 값)’). 바 |
| BH-mypage-057 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 버튼 ‘되돌리기’ 클릭 → 모든 탭의 저장하지 않은 값을 마지막 저장값으로, 오류 표시 지움, 토스트 ‘마지막 저장값으로 되돌렸습니다’ |
| BH-mypage-058 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 검증 · [저장] 때 프로필 오류가 있음 → 아무것도 저장하지 않고 프로필 탭을 열어 첫 오류 칸에 포커스, 오류 토스트 ‘저장하지 않았습니다 —  |
| BH-mypage-059 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 버튼 ‘저장’ 성공 → 바뀐 탭 모두 저장, 토스트 ‘저장했습니다 — 표시 이름 ‘{값}’ · 연락처 · 알림 설정’, 막대에 ‘저장됨 · HH:M |
| BH-mypage-060 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 저장 막대 · 연락처(전화 · 이메일)가 바뀐 채 저장 → 감사 로그 ‘내 연락처 수정’ 기록, 결재 알림 메일이 새 주소로 감 |
| BH-mypage-061 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 단축키 · Ctrl+S(Mac은 Cmd+S) → 바뀐 값이 있으면 [저장]과 같음, 없으면 토스트 ‘바뀐 내용이 없습니다’ |
| BH-mypage-062 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 화면 떠나기 · 저장하지 않은 변경이 있는 채 화면을 떠남 → 브라우저의 떠나기 확인 창 |
| BH-mypage-063 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 탭 · 캔버스 밀도 · ‘촘촘 16 · 기본 20 · 넓게 24’ 중 하나 클릭 → 바로 적용되고 토스트 ‘캔버스 밀도를 ‘<촘촘 16px/기본 20px/넓 |
| BH-mypage-064 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 환경 탭 · ‘처음 표준화’ 진행 띠 · [닫은 띠 다시 켜기] 클릭 → 영역마다 닫아 둔 진행 띠가 모두 다시 보이게 되고 토스트 ‘닫았던 진행 띠 <n>개 영 |
| BH-mypage-065 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 실행 결과 없음 | 탭 · 복구 사본 · 탭 클릭 또는 주소 #recovery로 열기(저장 실패 토스트가 이 위치를 가리킴) → ‘복구 사본’ 탭이 열린다. 탭 이름 옆에 보관된 사 |
| BH-mypage-066 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 실행 결과 없음 | 복구 사본 · 표 · 탭 열기(recoveryList()에 사본이 있을 때) → 표 ‘업무 영역 · 버전 · 보관 시각(YYYY-MM-DD HH:mm) · 편집  |
| BH-mypage-067 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 실행 결과 없음 | 복구 사본 · 빈 상태 · 보관된 사본이 없을 때 → ‘이 브라우저에 보관된 복구 사본이 없습니다 — 서버에 저장되지 않은 편집이 생기면 여기에 보관됩니다’ |
| BH-mypage-068 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 실행 결과 없음 | 복구 사본 · 행 · [모델에서 열기] 클릭(보관 중 · 적용 불가 행) → model.html?area={영역}&recover=1로 이동 — 모델 화면이 사본을 |
| BH-mypage-069 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 복구 사본 · 행 · [지우기] 클릭 → 확인 창 ‘복구 사본 지우기’ — ‘{영역} v{버전} · {보관 시각} 보관 · 편집 n건의 복구 사본을 이 브라우저에 |
| BH-mypage-070 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 복구 사본 · 다른 탭에서 사본이 생기거나 지워진 뒤 이 창으로 돌아옴 → 창에 초점이 오면 목록을 다시 읽는다 |
| BH-mypage-071 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 복구 사본 목록 · [모델에서 열기] → 고른 사본의 키를 주소에 담아 연다 — 같은 영역 · 버전에 사본이 둘이어도 고른 것이 열림(‘같은 버전 사본 i/n’  |
| BH-mypage-072 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 복구 사본 목록 · 목록에 들어올 때 → 내 만료 사본(30일 지남 · 그 버전 확정)을 정리하고 ‘만료된 복구 사본 n개(30일 지남 · 그 버전 확정)를 정리 |
| BH-mypage-073 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 복구 사본 목록 · [지우기] — 지금 로그인한 사람의 사본이 아닐 때(다른 탭에서 계정이 바뀜) → 지우지 않고 ‘복구 사본을 지우지 못했습니다. 지금 로그인한 |
| BH-mypage-074 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 이름 · 부서 수정 · 마이페이지 프로필을 열 때 → ‘이름 · 부서 수정 — 관리자 승인’ 행과 [이름 · 부서 수정 요청] 버튼. 요청 중이면 ‘요 |
| BH-mypage-075 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 이름 · 부서 수정 요청 창 · [이름 · 부서 수정 요청] → 이름 · 부서명 · 사유 입력 → [요청] → 지금 이름 · 부서가 채워진 창. 빈 칸 · 바뀐  |
| BH-mypage-076 | BH | P4 | T-P1-09, P3:알림, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 프로필 · 이름 · 부서 수정 · [요청 취소] 클릭 → 요청을 지우고 감사 ‘이름 · 부서 수정 요청 취소’, 버튼이 다시 켜짐 |
| BH-ops-status-001 | BH | P6 | P6:운영 준비 | 테스트 없음 | 접근 · settings 권한 없이 열기 → error.html?code=403&need=Admin&what=시스템 상태로 바로 바뀜(뒤로 가기 기록 없이) |
| BH-ops-status-002 | BH | P6 | P6:운영 준비 | 테스트 없음 | 접근 · 상단 바 ‘관리’ › ‘시스템 상태’ → ops-status.html로 이동(settings 권한자에게만 메뉴 보임) |
| BH-ops-status-003 | BH | P6 | P6:운영 준비 | 테스트 없음 | 머리 · 화면 열기 → 제목 ‘시스템 상태’ + ‘Admin’ 배지(툴팁 ‘관리 › 시스템 상태 · 설정 권한(Admin)만’) · [새로 고침] |
| BH-ops-status-004 | BH | P6 | P6:운영 준비 | 테스트 없음 | 머리 · 버튼 ‘새로 고침’ 클릭 → 서버가 마지막으로 확인한 결과를 다시 불러와 그림(확인 작업을 새로 돌리지 않음), 토스트 ‘마지막 확인 결과를 다시 불러왔 |
| BH-ops-status-006 | BH | P6 | P6:운영 준비 | 테스트 없음 | 상단 배너 · 모든 확인 항목 정상 → 초록 배너 ‘모든 확인 항목이 정상입니다.’ · ‘마지막 확인 {시각} · 다음 확인 5분 뒤’ |
| BH-ops-status-007 | BH | P6 | P6:운영 준비 | 테스트 없음 | 상단 배너 · 주의 알림만 열려 있음 → 주황 배너 ‘주의 N건 — 지금 장애는 아니지만 미리 손봐야 합니다.’ · ‘아래 열린 알림에서 무엇을 해야 하는지 확인 |
| BH-ops-status-008 | BH | P6 | P6:운영 준비 | 테스트 없음 | 상단 배너 · 장애 알림이 있음 → 빨간 배너 ‘장애 N건 — 바로 조치가 필요합니다.’ · ‘Admin과 기관 담당자에게 앱 알림을 보냈습니다(메일 설정 시 메 |
| BH-ops-status-009 | BH | P6 | P6:운영 준비 | 테스트 없음 | 상단 배너 · 상태 확인이 15분 넘게 돌지 않음 → 주황 배너 ‘상태 확인이 오래되었습니다 — 아래 값은 {시각} 기준입니다.’ · ‘확인 작업(neodb-jo |
| BH-ops-status-010 | BH | P6 | P6:운영 준비 | 테스트 없음 | 요약 · 서비스 · 요약 칸 그려짐 → ‘응답 수 / 전체’, 모두 응답이면 ‘모두 응답함’, 아니면 ‘{컨테이너들} 확인 필요’. 응답 없음이 하나라도 있으면  |
| BH-ops-status-011 | BH | P6 | P6:운영 준비 | 테스트 없음 | 요약 · 백업 · 요약 칸 그려짐 → 마지막 성공 시각 + ‘마지막 성공 · WAL 보관 {경과}’. 백업 · WAL 실패면 장애, WAL 확인 안 됨이면 확인  |
| BH-ops-status-012 | BH | P6 | P6:운영 준비 | 테스트 없음 | 요약 · 저장 공간 · 요약 칸 그려짐 → 데이터 사용률 % + ‘데이터 · {사용 / 전체}’. 70% 이상 주의 · 80% 이상 장애, 값이 없으면 ‘—’ · |
| BH-ops-status-013 | BH | P6 | P6:운영 준비 | 테스트 없음 | 요약 · 작업 대기열 · 요약 칸 그려짐 → 대기 N건 + ‘대기 · 실행 N · 24시간 실패 N’. 24시간 실패 5건 이상 장애, 1건 이상 또는 대기 30 |
| BH-ops-status-014 | BH | P6 | P6:운영 준비 | 테스트 없음 | 요약 · 인증서 · 요약 칸 그려짐 → 남은 일수 + ‘만료 {날짜}’, 상태 점은 인증서 판정(60일 전 주의 · 30일 전 장애) |
| BH-ops-status-015 | BH | P6 | P6:운영 준비 | 테스트 없음 | 열린 알림 · 열린 알림 수 → 머리 배지 ‘N건’(장애 있으면 빨강, 주의만이면 주황) / 없으면 ‘없음’. 안내 ‘해결되면 자동으로 닫힘 · 열려 있으면 24 |
| BH-ops-status-016 | BH | P6 | P6:운영 준비 | 테스트 없음 | 열린 알림 · 열린 알림이 없을 때 → ‘열린 알림이 없습니다’ · ‘백업 실패 · 저장 공간 80% · 인증서 30일 전 · 반복 재시작 같은 일이 생기면 여기 |
| BH-ops-status-017 | BH | P6 | P6:운영 준비 | 테스트 없음 | 열린 알림 · 알림이 있을 때 → 표(수준 · 항목 키 · 무엇이 · 무엇을 할지 · 처음 발생 · 마지막 확인 · 받는 사람 · 조치), 수준은 주의/장애 배지 |
| BH-ops-status-018 | BH | P6 | P6:운영 준비 | 테스트 없음 | 열린 알림 · 버튼 ‘확인’ 클릭 → 확인 창 ‘알림 확인’ — 알림 내용 + ‘확인하면 24시간마다 다시 알리는 것이 멈춥니다. 원인이 해결되기 전에는 알림이  |
| BH-ops-status-019 | BH | P6 | P6:운영 준비 | 테스트 없음 | 알림 확인 창 · 버튼 ‘확인’ → 조치 칸이 ‘{이름} · HH:MM 확인함’(툴팁 ‘확인해도 원인이 해결되기 전에는 닫히지 않습니다’)으로 바뀌고 유지, 감사 |
| BH-ops-status-020 | BH | P6 | P6:운영 준비 | 테스트 없음 | 알림 확인 창 · 취소 또는 Esc → 아무것도 바뀌지 않음 |
| BH-ops-status-021 | BH | P6 | P6:운영 준비 | 테스트 없음 | 열린 알림 · 원인이 해결됨 → 알림이 자동으로 닫힘 (목업에서 확인 필요) |
| BH-ops-status-022 | BH | P6 | P6:운영 준비 | 테스트 없음 | 카드 머리 · 신선도 · 마지막 확인 시각에 따라 → 각 카드 머리에 ‘마지막 확인 {시각}’. 15분보다 오래되면 ‘오래됨’, 한 번도 못 했으면 ‘측정 안 됨 |
| BH-ops-status-023 | BH | P6 | P6:운영 준비 | 테스트 없음 | 서비스 · 표 그려짐 → 컨테이너 · 하는 일 · 상태(응답함 / 응답 없음 / 확인 안 됨) · 실행 시간 · 1시간 내 재시작(3번 초과 빨강, 1~3번 주황 |
| BH-ops-status-024 | BH | P6 | P6:운영 준비 | 테스트 없음 | 백업 · 카드 그려짐 → 마지막 성공(상태) · WAL 보관(‘마지막 보관 {경과}’ 또는 ‘확인 안 됨’) · 복구 가능 시점(복구 시험으로 확인된 경우에만 ‘ |
| BH-ops-status-025 | BH | P6 | P6:운영 준비 | 테스트 없음 | 백업 · 최근 실행 표 → 최근 5회(시각 · 종류 전체/차등 · 결과 성공/실패 · 걸린 시간 · 크기) |
| BH-ops-status-026 | BH | P6 | P6:운영 준비 | 테스트 없음 | 저장 공간 · 값이 있을 때 → 항목별(데이터 · WAL 보관 대기 · 로그) 사용률 막대(70% 이상 주황, 80% 이상 빨강) + ‘N% · 사용 / 전체’  |
| BH-ops-status-027 | BH | P6 | P6:운영 준비 | 테스트 없음 | 저장 공간 · 호스트 요약이 1시간 넘게 오지 않음 → ‘서버(호스트)가 보내는 저장 공간 요약이 1시간 넘게 오지 않았습니다. 서버에서 neodb.sh stat |
| BH-ops-status-028 | BH | P6 | P6:운영 준비 | 테스트 없음 | 작업 대기열 · 값이 있을 때 → ‘대기 · 실행 중 N건 · N건’, ‘24시간 실패’ 0건 또는 배지(5건 이상 빨강, 그 밖 주황) |
| BH-ops-status-029 | BH | P6 | P6:운영 준비 | 테스트 없음 | 작업 대기열 · 값을 읽지 못함 → ‘작업 대기열을 읽지 못했습니다.’ + 머리 ‘측정 안 됨’ |
| BH-ops-status-030 | BH | P6 | P6:운영 준비 | 테스트 없음 | 정기 작업 · 표 그려짐 → 정기 작업 · 주기 · 마지막 결과(상태 점 + 시각 · 메모, 확인 안 되면 ‘—’) |
| BH-ops-status-031 | BH | P6 | P6:운영 준비 | 테스트 없음 | 인증서 · 시각 · 버전 · 카드 그려짐 → HTTPS 인증서(만료일 · 남은 일, 툴팁 ‘… 60일 전 주의, 30일 전 장애’) · 서버 시각(NTP 차이)  |
| BH-ops-status-032 | BH | P6 | P6:운영 준비 | 테스트 없음 | 하단 안내 · 화면 아래 → ‘이 화면은 관제 시스템이 아닙니다. 서비스가 5분마다 스스로 확인한 결과를 보여 줍니다. 서버 전체가 멈추면 이 화면도 열리지 않으 |
| BH-ops-status-033 | BH | P6 | P6:운영 준비 | 테스트 없음 | 자동 알림 · 장애 · 주의가 새로 생김 → Admin(장애 일부는 기관 담당자도)에게 앱 알림, 메일 설정 시 메일. 열려 있으면 24시간마다 다시 알림 (목업 |
| BH-ops-status-034 | BH | P6 | P6:운영 준비 | 테스트 없음 | 점검 페이지(maintenance.html) · 웹 서버가 API · 공동 편집 서버에 닿지 못함(502 · 503 · 504) → 앱 스크립트 · 외부 글꼴 없 |
| BH-ops-status-035 | BH | P6 | P6:운영 준비 | 테스트 없음 | 점검 페이지(maintenance.html) · 버튼 ‘다시 시도’ 클릭 → 페이지 새로 읽기 — 서비스가 돌아왔으면 원래 화면이 열림 |
| BH-ops-status-036 | BH | P6 | P6:운영 준비 | 테스트 없음 | 점검 페이지(maintenance.html) · 운영체제가 다크 모드 → 어두운 색으로 표시 |
| BH-outputs-001 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 실행 결과 없음 | 화면 진입 · 그 영역 시스템의 조회 범위가 없는 사용자가 열 때 → error.html?code=403&need=이 시스템 조회 범위&what=<시스템> 산출물 |
| BH-outputs-002 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 머리 · 화면 열기(?area=) → 경로에 그 영역의 시스템 · 영역 이름(영역 칸은 시스템 홈 그 영역으로 이동). 배지 ‘양식 KDA v2’(툴팁 ‘기관 산 |
| BH-outputs-003 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 머리 · 영역 화면 메뉴 · 화면 열기 → ‘모델 · 표준 맞추기 · DDL · 산출물’ 메뉴에서 ‘산출물’ 눌림, ?snap= 이 있으면 모델 · DDL · 산 |
| BH-outputs-004 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 표준화 산출물 카드 · 카드 클릭 또는 초점에서 Enter · Space(테이블 정의서 · 표준 준수검사 결과 · 용어 사용 현황 · 개인정보 컬럼 목록 · ER |
| BH-outputs-005 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 형식 · 카드를 고를 때 → 형식 목록이 산출물에 맞게 바뀐다: 테이블 정의서 xlsx · pdf, 준수검사 · 용어 사용 현황 · 모델 검토 x |
| BH-outputs-006 | BH | P4 | T-P2-703, P3:공식 ERD · 나머지 산출물, P4:사업 · 두 사람 확인 | 테스트 없음 | 표준화 산출물 카드 · DDL 스크립트 카드의 ‘DDL 화면’ 클릭 → ddl.html?area=<영역>에 고른 기준 버전을 붙여 이동 — 확정본 · 제출 사본이 |
| BH-outputs-007 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 표준화 산출물 카드 · 변경 이력 · 화면 열기 → 설명이 ‘버전 간 엔터티·속성·관계 변경 내역 (v<최신 확정> → v<작업 버전>)’, 확정본이 없으면 ‘… |
| BH-outputs-008 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 기준 버전 · 화면 열기 → 목록에 확정본마다 ‘vN 확정본 (공식) · <문서>’(최신순 — 결재 문서가 없는 확정본(시드)은 버전 번호마다 D |
| BH-outputs-009 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 기준 버전 · 작업 버전이 결재 중이고 그 제출본을 볼 수 없는 사용자일 때(?snap=<그 문서> 포함) → 제출 사본 선택지가 없고 확정본만  |
| BH-outputs-010 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 기준 버전 · 기준 버전 변경 → 미리보기가 고른 버전 모델로 다시 계산되고 모델 트리도 그 버전으로 갱신 |
| BH-outputs-011 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 범위 · 범위 선택 → 선택지 ‘업무 영역 · <영역> (테이블 수)’(테이블 수는 고른 기준 버전 · 볼 수 있는 사본으로 세고 버전을 바꾸면  |
| BH-outputs-012 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 미리보기 · 테이블 정의서 · 테이블 정의서 선택 → 머리 ‘시트 i/N · <물리명> <논리명>’(테이블 없으면 ‘테이블 없음’), 열 ‘컬럼명 |
| BH-outputs-013 | BH | P5 | T-P2-703, P3:공식 ERD · 나머지 산출물, P5:비교 · 부록 | 테스트 없음 | 오른쪽 패널 · 미리보기 · 표준 준수검사 결과 · 준수검사 선택 → 머리 ‘요약 · 준수율 N% (미준수 a, 예외 b, 신청 중 c, 비대상 d, 미적용 규칙 |
| BH-outputs-014 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 미리보기 · 용어 · 개인정보 · 검토 · 변경 이력 · 각 카드 선택 → 용어 사용 현황: 표준 속성 용어별 ‘물리명 · 도메인 · 사용 위치  |
| BH-outputs-015 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 미리보기 · ERD · ERD 선택 → 머리 ‘논리 ERD · vN 확정본 배치 / vN 제출 사본 배치(검토용 — 승인 전) / 작업 중 배치( |
| BH-outputs-016 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 미리보기 · 실을 항목이 없을 때 → ‘이 산출물에 실을 항목이 없습니다’ |
| BH-outputs-017 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 안내 배너 · 화면 열기 · 기준 버전 변경 → 고른 버전에 따라 바뀜 — 확정본: ‘공식 산출물은 확정본으로만 만듭니다.’ / 제출 사본: ‘검 |
| BH-outputs-018 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · ‘만들기(시연)’ 클릭(확정본 · 제출 사본) → 버튼 흐리게 + ‘만드는 중… (vN 확정본 / vN 제출 사본 — 검토용)’(ERD를 |
| BH-outputs-019 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 옵션 · ‘양식’ 선택 · ‘표지에 버전·확정일·승인자 넣기’ 체크 → 고른 양식(기관 양식 / 기본 양식)과 표지 여부가 만들기 결과(토스트)에 |
| BH-outputs-020 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · 기준 버전이 비어 있을 때 ‘만들기’ → 토스트 ‘기준 버전을 고르세요’, 만들지 않음 |
| BH-outputs-021 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · 담당 시스템 밖 모델러가 열 때 → [만들기(시연)] 흐리게 + 툴팁 ‘담당 시스템의 산출물만 내려받을 수 있습니다’. 실행되면 토스트  |
| BH-outputs-022 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · out.export 역할이 없는 계정이 열 때 → [만들기(시연)] 흐리게 + 툴팁 ‘조회 전용 — 내려받기는 모델러 · DA · 기관  |
| BH-outputs-023 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · 내려받기 역할은 있지만 DA · 기관 담당자 · 감리가 아닌 계정(모델러 단독)이 ‘개인정보 컬럼 목록’을 고를 때 → [만들기(시연)] |
| BH-outputs-024 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 개인정보 내려받기 사유 창 · DA · 기관 담당자 · 감리가 ‘개인정보 컬럼 목록’ 만들기 → ‘개인정보 컬럼 목록 내려받기’ 창(안내 ‘내려받기 기록과 함께  |
| BH-outputs-025 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 최근 만든 산출물 · 요구사항 영역(rq)이 아닌 영역에서 열 때 → ‘이 업무 영역에서 만든 산출물이 아직 없습니다 — 왼쪽 카드를 고르고 [만들기(시연)]을  |
| BH-outputs-027 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 최근 만든 산출물 · 행의 ‘내려받기 시연’ 클릭 → 페이지가 이동하지 않고 토스트 ‘내려받기 시연(목업) — 받을 파일: <파일 이름>’. 실제 다시 내려받기는 |
| BH-outputs-028 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 모델 트리 · 트리에서 이 영역의 테이블 선택 → 테이블 정의서 카드로 바뀌고 미리보기가 그 테이블 시트(‘시트 i/N · …’)를 보여 준다. 고른 버전에 없는 |
| BH-outputs-029 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · 기준 버전이 작업본일 때 → [만들기(시연)] 흐리게 + 툴팁 ‘승인된 확정본만 내려받을 수 있습니다’(ddl.html과 같은 문구).  |
| BH-outputs-030 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 기준 버전 · ?snap=<결재 중 문서>를 신청자 · 결재선이 열 때 → ‘vN 제출 사본 — 검토용(결재 중)’이 선택되고 미리보기 · 모델  |
| BH-outputs-031 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 오른쪽 패널 · 아래 · ‘만들기(시연)’ 클릭 — 연 뒤에 고른 제출 사본의 상태(회수 · 반려 · 완료)나 내 권한이 바뀌었을 때 → 만들지 않고 지금 상태로 |
| BH-outputs-032 | BH | P3 | T-P2-703, P3:공식 ERD · 나머지 산출물 | 테스트 없음 | 미리보기 · 최근 만든 산출물 · 토스트 · 이름 · 사유 · 주소 값에 기호(< > & 따옴표)가 있을 때 → 모델의 논리명 · 물리명 · 기본값 · 정의, 업 |
| BH-outputs-033 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 산출물 카드 · 산출물 화면 열기(dbcat.view 있음) → ‘DB 카탈로그 산출물 — 시스템 단위 · 수집한 판 기준’ 묶음에 ‘모델-DB 일치 검증 결과’ |
| BH-rules-001 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 머리 · 화면 열기 → 버전 배지 ‘v{n}’ 과 ‘적용 {시각} · {변경자}’ |
| BH-rules-002 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 조회 전용 배너 · rules.edit 없는 사용자가 열기 → 배너 ‘조회 전용 — 검수 기준은 DA · Admin만 수정할 수 있습니다. 변경이 필요하면 해당  |
| BH-rules-003 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 현재 기준 · 기준 버전 · 화면 열기 · 고칠 때(자동) → ‘검수 기준 v{n} · 적용 {시각} · {변경자} · 공통표준 기본값 대비 n건 변경’ + 미적 |
| BH-rules-004 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 현재 기준 · 도구 · 버튼 ‘기본값과 다른 항목만’ 클릭 → 켜고 끔(aria-pressed). 켜면 규칙 표에 기본값과 다른 행만 보이고, 없으면 ‘변경된 항 |
| BH-rules-005 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 현재 기준 · 도구 · 버튼 ‘기본값 복원’ 클릭 → 편집 중인 값이 공통표준 기본값으로 바뀌고(버전 · 이력 · 제안은 유지) 토스트 ‘공통표준 기본값을 불러왔 |
| BH-rules-006 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 사전 규칙 · 항목 탭 · 탭(표준단어 · 표준도메인 · 표준용어 · 코드) 클릭 또는 주소 ?k= → 그 항목의 필드 규칙 표로 바뀜. 변경이 있는 항목 탭에는 |
| BH-rules-007 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 사전 규칙 · 모델 이름 규칙 표 · 화면 열기 → 필드마다 이름 · ‘변경’ 배지 · 충돌/확인 배지(툴팁에 사유) · 필수 체크 · 최대 길이(‘n자’ / ‘ |
| BH-rules-008 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 표 · 행 · 버튼 ‘수정’ 클릭 → 행 아래 편집기가 펼쳐지고 첫 입력에 포커스, 버튼이 ‘닫기’로 바뀜. 다시 누르거나 편집기 안에서 Esc → 접히고  |
| BH-rules-009 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 표 · 행 · rules.edit 없는 사용자가 행 보기 → [수정] 대신 [제안] 버튼. 옛 버전 보기에서는 버튼 없음 |
| BH-rules-010 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 허용 문자 · 문자 종류 체크박스 · ‘제한 없음’ 변경 → 허용 문자가 바뀌고 요약 행 · 값 검사 갱신. ‘제한 없음’이면 종류 체크박스 흐리 |
| BH-rules-011 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 특수문자 · 라디오 ‘허용 안 함’ · ‘선택한 문자만’ · ‘전체 허용’ → 모드가 바뀌고 결과 문구 ‘특수문자를 허용하지 않습니다.’ / ‘허 |
| BH-rules-012 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 특수문자 · 기호 칩 클릭 · 직접 추가한 기호 칩(×) 클릭 → 그 기호 허용을 켜고 끔. 직접 추가한 기호는 눌러서 삭제 |
| BH-rules-013 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 특수문자 직접 입력 · 입력 후 [추가] 클릭 또는 Enter → 기호를 허용 목록에 추가하고 토스트 ‘특수문자 {기호}를 추가했습니다’. 전각은 |
| BH-rules-014 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 특수문자 직접 입력 · 추가할 기호가 없음(빈 값 · 이미 있음 · 문자만) → 토스트 ‘추가할 특수문자가 없습니다’ 또는 제외 안내, 입력 칸에 |
| BH-rules-015 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 최대 길이 · 최대 길이 입력 → 1~4000 정수면 반영, 아니면 칸이 aria-invalid로 표시되고 반영 안 함. 안내 ‘한글 · 영문 모 |
| BH-rules-016 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 최대 길이 · 체크박스 ‘제한 없음’ 변경 → 켜면 길이 제한을 없애고 입력 흐리게, 끄면 기본값(없으면 30자)으로 |
| BH-rules-017 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 기타 조건 · 체크박스 ‘숫자로 시작 금지’ · ‘같은 특수문자 반복 금지(예: __)’ · ‘예약어 금지’ 변경 → 조건이 바뀌고 요약 · 값  |
| BH-rules-018 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 위반 시 · 구분 버튼(차단 · 경고 · 미적용) 클릭 → 위반 수준이 바뀜. 미적용이면 위 조건들이 흐리게 — ‘미적용: 이 규칙은 판정에 사용 |
| BH-rules-019 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 규칙 편집기 · 값 검사 · 값 입력 또는 예시 칩 클릭 → ‘현재 기준(vN)’과 ‘변경 후’ 두 줄로 결과 — ‘차단 · {사유}’ / ‘경고 · {사유}’  |
| BH-rules-020 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 검수 규칙 판정 · 값 검사 · 신청 · 엑셀 · 표준 맞추기에서 필드 값 판정(자동) → 허용 문자 · 특수문자 · 최대 길이 · 숫자 시작 · 같은 특수문자  |
| BH-rules-021 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 모델 이름 규칙 · 엔터티 분류어 · 분류어 · 테이블 접미어 입력 → 편집값 반영, 접미어는 대문자로 맞춤. 읽기 전용이면 ‘{분류어} → {접미어}’ 목록 문 |
| BH-rules-022 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 모델 이름 규칙 · 엔터티 분류어 · 버튼 ‘분류어 추가’ · 행의 ‘삭제’ 클릭 → 빈 행이 추가되어 분류어 칸에 포커스 / 그 행 삭제. 예시 ‘산출물기본 → |
| BH-rules-023 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 명명 규칙 · 단어 구분자 · 라디오 ‘_ (밑줄)’ · ‘없음’ · ‘- (하이픈)’ → 구분자가 바뀌고 각 선택에 약어 예시, 위험 안내(‘단어 경계가 구분되 |
| BH-rules-024 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 명명 규칙 · ‘용어 약어 조합 일치’ · ‘형식단어 종결’ · ‘1음절 분해 의심’ · ‘엔터티 분류어 종결’ 위반 수준 버튼 클릭 → 그 규칙의 위반 수준(차 |
| BH-rules-025 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 명명 규칙 · ‘도메인 소수점 구분자’(쉼표 · 밑줄) · ‘대상 DBMS’(Oracle 30자 · PostgreSQL 63자) 라디오 → 값이 바뀌고 미리보기  |
| BH-rules-026 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 명명 규칙 · 미리보기 · 명명 규칙 · 분류어 · 허용 문자 변경(자동) → 용어 · 엔터티 · 도메인 이름의 변경 전 → 후(바뀐 것은 취소선 → 굵게). ‘ |
| BH-rules-027 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 설정 충돌 영역 · 편집값이 서로 충돌(자동) → ‘설정 충돌 — 해결해야 저장할 수 있습니다’(차단) 또는 ‘확인 필요’(경고만) 목록. 편집자에게 항목별 [해 |
| BH-rules-028 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 막대 · 저장값과 다르게 고쳤을 때(자동) → 아래 막대 표시 ‘n건 변경 — 저장하면 검수 기준 v{n+1}로 올라갑니다’. 차단 충돌이 있으면 ‘설정 충 |
| BH-rules-029 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 막대 · 버튼 ‘되돌리기’ 클릭 → 마지막 저장값으로 돌아가고 펼친 편집기를 닫음, 토스트 ‘마지막 저장값으로 되돌렸습니다’ |
| BH-rules-030 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 막대 · 권한 없이 [저장 영향 확인] 실행 → 저장하지 않고 토스트 ‘저장하지 않았습니다. 검수 기준은 DA · Admin만 고칠 수 있습니다’ |
| BH-rules-031 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 막대 · 최대 길이가 잘못된 칸이 있는데 [저장 영향 확인] → 그 칸에 포커스, 토스트 ‘저장하지 않았습니다. 최대 길이는 1~4000 사이의 정수입니다’ |
| BH-rules-032 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 버튼 ‘저장 영향 확인’ 클릭 → 창 ‘검수 기준 v{n+1} 저장’ — ① 설정 충돌(없음/확인 필요/해결 필요) ② 변경 규칙 n건(전 →  |
| BH-rules-033 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 구분자 변경 또는 차단 대상이 20건 넘음 → 체크박스 ‘영향을 확인했습니다(구분자 변경 또는 차단 대상 다수)’를 켜야 저장 버튼 사용 가능 |
| BH-rules-034 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 차단 충돌이 있을 때 → 저장 버튼 흐리게, 충돌마다 [해당 규칙 수정] → 창을 닫고 그 규칙 행을 열어 강조 |
| BH-rules-035 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 버튼 ‘취소’ 또는 Esc → 저장하지 않고 창이 닫히며 [저장 영향 확인]으로 포커스 |
| BH-rules-036 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 버튼 ‘검수 기준 v{n+1} 저장’ 클릭 → 새 버전으로 저장되어 버전 · 변경 이력(내용 · 상세 변경)이 갱신되고 옛 본문은 계속 볼 수  |
| BH-rules-037 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 변경 제안 · 편집자가 화면 열기 → 검토 대기 제안 표(규칙 · 요청 내용 · 사유 · 제안자 · 상태)와 [규칙 열기] · [반영 완료] · [거절]. 없으면 |
| BH-rules-038 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 변경 제안 · 편집 권한 없는 사용자가 화면 열기 → 내가 보낸 제안과 상태만(처리 버튼 없음). 없으면 ‘보낸 제안이 없습니다. 변경이 필요한 규칙의 [제안]을 |
| BH-rules-039 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 기준 변경 제안 창 · 규칙 행의 [제안] 클릭 → 창 ‘기준 변경 제안 — {항목} · {필드}’ · ‘현재: {규칙 요약}’ · ‘요청 내용 *’ · ‘사유  |
| BH-rules-040 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 기준 변경 제안 창 · 요청 내용 또는 사유가 빈 채 [제안 보내기] → 보내지 않고 토스트 ‘요청 내용과 사유를 입력하세요’, 빈 칸에 포커스 |
| BH-rules-041 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 기준 변경 제안 창 · [제안 보내기] 클릭(모두 입력) → ‘검토 대기’ 제안이 만들어지고 감사 로그 기록, 창 닫힘, 토스트 ‘{PP-nnn} 제안을 보냈습니 |
| BH-rules-042 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 기준 변경 제안 창 · 버튼 ‘취소’ 또는 Esc → 보내지 않고 창이 닫히며 연 버튼으로 포커스 |
| BH-rules-043 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 변경 제안 · 버튼 ‘규칙 열기’ 클릭 → 그 규칙 행을 펼쳐 강조 · 스크롤하고 토스트 ‘{ID} — 요청 내용: {내용}’ |
| BH-rules-044 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 변경 제안 · 버튼 ‘반영 완료’ · ‘거절’ 클릭 → 제안 상태가 ‘반영’ · ‘거절’로 바뀌고 감사 로그 기록, 토스트 ‘{ID}를 ‘{상태}’로 표시했습니다 |
| BH-rules-045 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 변경 이력 · 화면 열기 → 버전 · 시각 · 변경자 · 내용. 변경이 여러 개면 [상세]를 펼쳐 ‘{규칙}: 전 → 후’ 목록. 현재 버전은 ‘현재’, 그 밖은 |
| BH-rules-046 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 주소 배너 · 주소 ?v={옛 버전} → 그 버전의 규칙을 조회 전용으로 보여 주고 배너 ‘검수 기준 v{n} · 조회 전용 — 그때 검사한 신청 · 엑셀 묶음은 |
| BH-rules-047 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 주소 배너 · 주소 ?from={버전} → 배너 ‘v{from} → v{현재} 변경 n건’과 변경 목록(없으면 ‘규칙 차이 없음’) |
| BH-rules-048 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 주소 배너 · 주소 ?f=off → 배너 ‘미적용 규칙 n개 — 이 규칙들은 판정에 사용하지 않습니다. 준수율 대상 수는 유지됩니다.’ + 규칙 목록 |
| BH-rules-049 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 주소 · 주소 ?k={항목}&f={필드} 또는 ?sec={섹션} → 그 규칙 행을 열어(편집자는 편집기 펼침) 강조 · 가운데로 스크롤, sec= 는 그 섹션 제 |
| BH-rules-050 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 표준 제외 규칙 · 화면 열기 → 엔터티 유형(가상 · 외부 · 공통 참조 · 삭제 예정) · 속성(시스템 컬럼 · FK · 가상 속성) · 이름 패턴 ‘*_BA |
| BH-rules-052 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 모델 입력 규칙 · 화면 열기 → ‘모델 이름 규칙’ 다음 ‘모델 입력 규칙’ 묶음: ‘정의 비어 있음’(엔터티 정의 · 속성 설명이 비었거나 공백뿐) [막음 · |
| BH-rules-053 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 모델 입력 규칙 · 구분 버튼(막음 · 경고 · 끔) 클릭 · 최소 글자 수 입력(1~100 정수) → 값이 바뀌고 버튼 포커스 유지, 예시 판정 · 저장 막대( |
| BH-rules-054 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 모델 입력 규칙 · rules.edit 없는 사용자가 열기 → 구분 버튼과 최소 글자 수 칸이 모두 흐리게(조회 전용 배너는 기존 그대로). 예시 판정은 보임 |
| BH-rules-055 | BH | P3 | P3:도메인 그룹 · 검수 기준 | 테스트 없음 | 저장 확인 창 · 저장 · 모델 입력 규칙을 바꾸고 [저장 영향 확인] → [검수 기준 v{n+1} 저장] → ② 변경 규칙에 ‘모델 입력 · 정의 비어 있음 / |
| BH-settings-001 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 설정 화면 진입 · settings 권한 없이 주소 열기 → error.html?code=403&need=Admin&what=설정 으로 바뀜(설정 내용이 보이지  |
| BH-settings-002 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 설정 탭 · 주소 해시 · ?tab= 열기 → #org · #sys · #system · #users · #user · #auth · #perms(또는 ?tab= |
| BH-settings-003 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 설정 탭 · 옛 주소 #rules · #policy · #exclude → rules.html(표준 사전 › 검수 기준)로 바뀜 |
| BH-settings-004 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 설정 탭 · 탭 '기관' · '시스템' · '사용자 · 역할' · '권한표' 클릭 → 그 탭의 내용으로 바뀜. 기관 · 시스템 탭에 저장하지 않은 변경이 있으면  |
| BH-settings-005 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 기관 정보 · '기관명' · '기관 사전 이름' 수정 → 저장 바에 변경 수가 오르고, 저장하면 값이 남고 감사 로그 '설정 변경 — 기관' |
| BH-settings-006 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 · 화면 표시 → 사업 표(사업 · 용역사 · 구분(외주/감리) · 기간 · 대상 시스템 · 사용 중 계정 수). 종료일이 30일 안이면 'D- |
| BH-settings-007 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 · 종료일 칸 바꾸기 — 비우거나 시작일보다 앞 → '종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요' 오 |
| BH-settings-008 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 · 종료일 칸 바꾸기 — 올바른 날짜 → 확인 창 '사업 기간 변경': '(사업) 종료일을 A → B로 바꿉니다. 이 사업 계정 n명의 사용 기 |
| BH-settings-009 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 · '기간 변경' 확인 → 종료일이 바뀌고, 기한이 옛 종료일과 같던 그 사업의 외부 계정 기한도 함께 바뀜. 감사 로그 '사업 기간 변경'(종 |
| BH-settings-010 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 추가 · 사업명 · 시작일 · 종료일 중 빈 값이 있거나 종료일이 시작일보다 앞일 때 '사업 추가' → '사업명을 입력하고 시작일 · 종료일(시 |
| BH-settings-011 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 사업 추가 · 올바르게 입력하고 '사업 추가' → 새 사업(PJ-nn, 대상 시스템 = 지금 상단 바에서 고른 시스템)이 표에 붙음. 감사 로그 '사 |
| BH-settings-012 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 버튼 '사업 종료…' 클릭 → '사업 종료 — (사업)' 창: 1 중지할 외부 계정 n명(체크, 기본 모두) — 내부 계정은 '중지하지 않고 사 |
| BH-settings-013 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 중지할 계정을 모두 해제하고 실행 → '중지할 계정을 고르세요' 오류 |
| BH-settings-014 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 종료 사유를 비우고 실행 → 사유 칸에 포커스, 실행 안 됨 |
| BH-settings-015 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 인계할 일이 있는데 인수자가 없을 때 실행 → '인계할 일이 있습니다 — 인수자를 고르세요' 오류 |
| BH-settings-016 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 고른 계정을 중지하면 Admin이 0명이 될 때 → '마지막 Admin은 중지할 수 없습니다' 오류 |
| BH-settings-017 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 인수자가 넘겨받을 진행 중 신청의 결재선(1단계 승인자 · 처리 가능자)에 있을 때 → '인수자가 결재선에 있는 문서가 있습니다(ID…) — 신 |
| BH-settings-018 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사업 종료 창 · 버튼 '인계하고 계정 일괄 중지' → 진행 중 신청은 인수자에게 넘어가고(이력 '인계' · 원 신청자 보존), 업무 영역 담당 · 남은 엑셀 묶 |
| BH-settings-019 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 결재 · 확인 대기 띠 · 확인을 기다리는 결재 정책 요청이 있을 때 → 띠 '기관 담당자 확인 대기 · AR-… — (제목) · 일시 신청자 · 지 |
| BH-settings-020 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 결재 · 확인 대기 띠 · 버튼 '요청 취소' 클릭 → 요청 상태가 취소되고 띠가 사라짐. 감사 로그 '관리 변경 확인 요청 취소', 'AR-… 확인 |
| BH-settings-021 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 기관 탭 · 결재 · '사전 신청 최종 승인' 체크 바꾸기 → 옆 글이 켬이면 '사용 · 기관 담당자 역할 n명', 끔이면 '사용 안 함 — DA 승인으로 반영' |
| BH-settings-022 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 결재 · 화면 표시 → 결재선 템플릿 카드 두 장(사전 신청: 1 DA 승인 필수 · 2 최종 승인 위 토글 / 모델 확정: 1 DA 승인 필수 ·  |
| BH-settings-023 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 기관 탭 · 결재 · '자기 승인' 허용 · 비허용 고르기 → 라디오 둘 중 하나. 설명: 허용(기본) — 사유 필수 · 자기 승인한 문서는 최종 승인을 반드시  |
| BH-settings-024 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 기관 탭 · 결재 · 마지막 변경 표시 → 결재선 · 자기 승인 · 운영 목표 행에 감사 로그 기준 '마지막 변경: 이름 · 날짜'(기록이 없으면 비어 있음) |
| BH-settings-025 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 운영 목표 · '목표 준수율' 비우기(입력 · 칸 떠날 때) → 칸 아래 '값을 입력하세요 (50~100%)' 오류, 칸 빨간 테두리 |
| BH-settings-026 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 운영 목표 · '목표 준수율'에 정수가 아닌 값 → '정수로 입력하세요 (50~100%)' 오류 |
| BH-settings-027 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 운영 목표 · '목표 준수율'이 50~100 밖 → '50~100% 사이로 입력하세요 — 지금 (값)%' 오류(자동으로 고치지 않음) |
| BH-settings-028 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 운영 목표 · '결재 기한' 비우기 · 정수 아님 · 1~30 밖 → '값을 입력하세요 (1~30일)' · '정수로 입력하세요 (1~30일)' · ' |
| BH-settings-029 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 운영 목표 값이 범위 밖인 채 저장 → 아무것도 저장하지 않고 그 칸의 탭을 열어 칸에 포커스, '저장하지 않았습니다 — 허용 범위를 벗어난 값 n건 |
| BH-settings-030 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 알림 · 연결 · 'SMTP 서버' · '발신 주소' 수정 → 저장 바에 변경으로 잡히고 저장하면 값이 남음(감사 로그 '설정 변경 — 메일 알림') |
| BH-settings-031 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 알림 · 연결 · 버튼 '테스트 발송' 클릭 → '테스트 메일을 보냈습니다' 알림(목업에서 확인 필요 — 실제 발송 여부) |
| BH-settings-032 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 기관 탭 · 도메인 그룹 · 분류 · 링크 클릭 → domain-groups.html로 이동. 보조 칸 '그룹은 DA가 바로 저장합니다(사유 기록). 분류는 결재 |
| BH-settings-033 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 기관 · 시스템 탭 값을 바꿀 때 → 아래 저장 바가 나타나 '저장하지 않은 변경 n건 · 기관, 시스템'과 '변경 보기' · '되돌리기' · '저장 |
| BH-settings-034 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 변경 보기 · 버튼 '변경 보기' 클릭 → 팝오버에 '저장하지 않은 변경 n건'과 행마다 '(탭) · (행 이름 · 칸) 전 → 후'(체크는 켬/끔, |
| BH-settings-035 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 버튼 '되돌리기' 클릭 → 기관 · 시스템 탭 모든 값이 마지막 저장값으로 돌아가고 '마지막 저장값으로 되돌렸습니다' |
| BH-settings-036 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 버튼 '저장' 또는 Ctrl+S → 변경을 저장하고 '저장했습니다 — (바뀐 것). 다음 신청부터 적용되고 감사 로그에 남았습니다'. 바는 '저장됨  |
| BH-settings-037 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 저장하지 않은 변경이 있는 채 화면을 떠날 때 → 브라우저의 떠나기 확인이 뜸 |
| BH-settings-038 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 저장 바 · 다른 탭에서 로그인 사용자가 바뀐 뒤 저장 → '다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처리하세요' + '새로고침',  |
| BH-settings-039 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 결재 정책 저장 · 세지는 변경 · 최종 승인 켜기 · 자기 승인 비허용 · 운영 목표 변경 저장 → 바로 적용됨. 감사 로그 '설정 변경 — 결재선'(사전 최종 |
| BH-settings-040 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 저장 · 느슨해지는 변경 · 사전 최종 승인 끄기 · 모델 확정 최종 승인 끄기 · 자기 승인 허용을 저장 → 그 부분은 적용하지 않고(폼도 적용 중  |
| BH-settings-041 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 확인 요청 사유 창 · 사유를 비우고 '확인' → '사유을(를) 적어 주세요' 오류, 칸에 포커스 |
| BH-settings-042 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 확인 요청 사유 창 · 사유 입력 후 '확인' → 관리 변경 요청(AR-…, 7일 기한)이 생기고 감사 로그 '관리 변경 확인 요청', 확인할 수 있는 |
| BH-settings-043 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 확인 요청 사유 창 · '취소' · Esc → '확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다' |
| BH-settings-044 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 결재 정책 저장 · 느슨해지는 변경 · 나 말고 확인할 기관 담당자(사용 중 · 임시 비밀번호 아님)가 없을 때 → '최종 승인 끄기 · 자기 승인 허용은 기관  |
| BH-settings-045 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · 시스템 고르기 · 고르기 상자에서 시스템 선택 → 설명 · DBMS · 버전 · 기본 스키마 · 타입 매핑 요약 · 업무 영역 · 그 시스템 영역만 |
| BH-settings-046 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · DBMS · 명명 · 화면 표시 → DBMS 선택은 흐리게, 버전 · 기본 스키마는 읽기 전용. 'DBMS는 시스템을 등록할 때 정하고 바꿀 수 없 |
| BH-settings-047 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · DBMS · 명명 · 버튼 '영향 미리보기' 클릭 → '영향 미리보기: 타입·이름이 바뀌는 컬럼 74개를 업무 영역별로 보여 줍니다(목업)' 알림 |
| BH-settings-048 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · 명명 템플릿 · 테이블 · PK · FK 템플릿 수정 → 저장 바에 변경으로 잡히고 저장하면 값이 남음(감사 로그 '설정 변경 — 명명 템플릿'). |
| BH-settings-049 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · 데이터 타입 매핑 · 화면 표시 → '논리 타입 n개 (표준 n · 추가 · DBMS 전용 n) · 매핑 없음 n — 약어…'(빨강) 또는 '· 모 |
| BH-settings-050 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · 시스템 컬럼 · 화면 표시 · 체크 바꾸기 → 공통 컬럼 표(등록일시 REG_DT · 등록자ID · 수정일시 · 수정자ID). '논리 모델에는 표시 |
| BH-settings-051 | BH | P4 | P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · 시스템 컬럼 · 버튼 '용어로 추가' 클릭 → '사전에서 표준 용어를 골라 시스템 컬럼을 추가합니다(목업)' 알림 |
| BH-settings-052 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · 모델 확정 최종 승인 · 업무 영역별 체크 바꾸고 저장 → 켜기는 바로 적용(감사 로그 '설정 변경 — 결재선'), 끄기는 느슨해지는 변경이라 기관 |
| BH-settings-053 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 탭 · 업무 영역 · 화면 표시 → 그 시스템의 업무 영역 배지(없으면 '업무 영역이 없습니다'). 고른 시스템이 상단 바 시스템과 같을 때만 '추가'(s |
| BH-settings-054 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 등록 창 · 버튼 '시스템 등록' 클릭 → '시스템 등록' 창이 빈 값으로 열리고 이름 칸에 포커스. 'DBMS는 등록 뒤 바꿀 수 없습니다. …' 경고와 |
| BH-settings-055 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · '코드' 입력 → 영문 대문자 · 숫자만 남기고 대문자로 바꾸며 10자로 자름 |
| BH-settings-056 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 등록 창 · 이름 비우고 '등록' → 오류 요약 '저장하지 않았습니다 — 오류 n건'과 '시스템 이름을 입력하세요', 칸 빨간 표시 · 첫 오류 칸 포커스 |
| BH-settings-057 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 사용 중인 시스템과 같은 이름 → '사용 중인 시스템에 같은 이름이 있습니다' |
| BH-settings-058 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 다른 시스템의 코드와 같은 이름 → '다른 시스템의 코드와 같은 이름은 쓸 수 없습니다' |
| BH-settings-059 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 코드가 영문 대문자로 시작하는 2~10자가 아님 → '코드는 영문 대문자로 시작하는 2~10자입니다' |
| BH-settings-060 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 이미 있는 코드(사용 중지한 시스템 포함) → '같은 코드의 시스템이 있습니다(사용 중지한 시스템 포함 — 코드는 다시 쓸 수 없습니다)' |
| BH-settings-061 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 다른 시스템의 이름과 같은 코드 → '다른 시스템의 이름과 같은 코드는 쓸 수 없습니다' |
| BH-settings-062 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 기본 스키마 비움 → '기본 스키마를 입력하세요' |
| BH-settings-063 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 등록 창 · 'DBMS를 바꿀 수 없다는 것을 확인했습니다' 체크 없음 → 'DBMS를 바꿀 수 없다는 것을 확인해 주세요' |
| BH-settings-064 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 등록 창 · 올바르게 입력하고 '등록' → 시스템이 등록되고 그 DBMS의 기본 타입 매핑이 생김. 감사 로그 '시스템 등록'(DBMS 버전 · 스키마 — |
| BH-settings-065 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 등록 창 · 그사이 다른 탭에서 같은 코드 · 이름을 먼저 등록 → '다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다' 오류, 등록 안 됨 |
| BH-settings-066 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 정보 창 · 버튼 '시스템 정보' 클릭 → 고른 시스템의 이름 · 코드(읽기 전용) · 설명 · DBMS(읽기 전용, 바꾸는 방법 안내) · 버전 · 기본 |
| BH-settings-067 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 정보 창 · 시스템 정리 · 사용 중인 업무 영역이 남은 시스템 → 정리 버튼이 흐려지고 '업무 영역 n개(이름…)가 있어 정리할 수 없습니다 — 먼저 옮 |
| BH-settings-068 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 시스템 정보 창 · 이름 비움 · 사용 중인 같은 이름 · 다른 시스템 코드와 같은 이름 · 스키마 비움으로 '저장' → 오류 요약과 '시스템 이름을 입력하세요' |
| BH-settings-069 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 정보 창 · 바뀐 것 없이 '저장' → 창이 닫히고 '바뀐 내용이 없습니다' |
| BH-settings-070 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 정보 창 · 고쳐서 '저장' → 그 시스템만 바뀜. 감사 로그 '시스템 정보 수정'(전 → 후), '시스템 정보를 저장했습니다 — 확정본과 이미 만든 DD |
| BH-settings-071 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 정보 창 · 시스템 정리 · '사용 중지' 또는 '삭제' 첫 클릭 → 바로 실행하지 않고 빨간 글 '한 번 더 누르면 사용 중지합니다 — 상단 시스템 목록 |
| BH-settings-072 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 정보 창 · 시스템 정리 · '사용 중지 확인' 클릭 → 시스템이 사용 중지되어 상단 시스템 목록에서 빠짐. 감사 로그 '시스템 사용 중지', '‘이름’을 |
| BH-settings-073 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 정보 창 · 시스템 정리 · '삭제 확인' 클릭(업무 영역 없음) → 시스템이 지워짐. 감사 로그 '시스템 삭제'(업무 영역 없음), '‘이름’ 시스템을  |
| BH-settings-074 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 정보 창 · 시스템 정리 · 중지된 시스템에서 '다시 사용' 클릭 → 바로 다시 사용됨. 감사 로그 '시스템 다시 사용', '‘이름’을(를) 다시 씁니다' |
| BH-settings-075 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 시스템 정보 창 · 실행 순간 settings 권한이 없을 때 저장 · 정리 → 'Admin만 할 수 있습니다' 오류 |
| BH-settings-076 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 탭 · 인증 방식 · 화면 표시 → 'ID · 비밀번호' · '+ SSO 선택' · 'SSO만' 세그먼트와 방식 설명(예: '독립 인트라넷 기본 · 계정을 |
| BH-settings-077 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 탭 · 인증 방식 · 방식 버튼 클릭 → 저장 전 미리보기로 설명 · SSO 칸이 바뀜(아직 저장 안 됨) |
| BH-settings-078 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 탭 · 인증 방식 · SSO 방식인데 IdP 주소가 비었을 때 저장 → 'SSO를 쓰려면 IdP 주소를 입력하세요' 오류, 주소 칸 포커스 |
| BH-settings-079 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 탭 · 인증 방식 · 'SSO만'인데 비상 로그인할 수 있는 사용 중 ID · 비밀번호 Admin이 없을 때 저장 → 'SSO만 쓰려면 비상 로그인할 수  |
| BH-settings-080 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 탭 · 인증 방식 · 올바르게 '인증 설정 저장' → 감사 로그 '인증 방식 변경'(전 → 후 · 프로토콜), '인증 방식을 저장했습니다 — (방식) ·  |
| BH-settings-081 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 목록 · 화면 표시 → 열: 이름(나 '(나)' · 소속 배지 · '확인 대기' 배지) · ID · 회사 · 부서 · 역할(없으면 '조회만') ·  |
| BH-settings-082 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 목록 · '이름 · ID · 회사 · 부서 찾기' 입력 → 이름 · ID · 회사 · 부서 · 이메일로 거름 |
| BH-settings-083 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 목록 · 상태 칩 '전체 · 사용 · 중지 · 잠김 · 7일 안 만료 · 확인 대기' 클릭 → 그 상태만 남음('7일 안 만료' = 기한 7일 이하 |
| BH-settings-084 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 개수 줄 · 검색 · 상태 적용 → 'N명 중 M명' + '검색: …' · '상태: …' 칩(× 지움) + '모두 지우기'. 맞는 사람이 없으면 ' |
| BH-settings-085 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 목록 · 행 클릭 · Enter → 오른쪽 패널에 그 계정이 열림. 지금 패널에 저장하지 않은 입력이 있으면 확인 창 '저장하지 않은 입력' · ' |
| BH-settings-086 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 탭 · 주소 ?user=ID 열기 → 사용자 · 역할 탭이 열리고 그 계정이 선택됨 |
| BH-settings-087 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 등록 · 버튼 '사용자 등록' 클릭 → 패널이 '사용자 등록' 양식(* 필수)으로 바뀌고 부서명에 포커스, 회사명 기본값 '한국데이터진흥원'. 저장 안 한 |
| BH-settings-088 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 등록 · 양식 안내 → ID 칸 안내 '로그인 때는 대문자로 쳐도 소문자로 읽습니다 · 등록 뒤 바꿀 수 없습니다'. 비밀번호 안내 '비밀번호는 관리자가  |
| BH-settings-090 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 양식 · 검증 · 필수 칸(회사명 · 부서명 · 이름 · 전화번호 · 이메일)을 비우고 저장 → 칸 아래 '회사명을 입력하세요' 같은 '(이름)을/를 입력 |
| BH-settings-102 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 검증 · 외주 · 감리 계정에 담당 '전체'를 주고 저장 → 처음 한 번은 '외주 · 감리에게 담당 ‘전체’를 주면 앞으로 등록되는 시스템도 포함 |
| BH-settings-103 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 소속 · 사용 기한 · '소속'(내부 · 외주 · 감리) 바꾸기 · 조회 범위 예외 체크 → 조회 범위 글이 소속 기본(내부 '기관 전체' / 외 |
| BH-settings-104 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 소속 · 사용 기한 · '사업' 고르기 → 사용 기한이 사업 종료일로 채워지고, 담당 시스템이 사업 대상 시스템으로 맞춰짐. 새 계정이 내부로 돼 |
| BH-settings-105 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 양식 · 역할 · '조회만' 체크 · 역할 체크 → '조회만'을 켜면 역할 체크가 모두 풀리고, 역할을 켜면 '조회만'이 풀림. 역할마다 설명(모델 편집· |
| BH-settings-106 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 저장 전 영향 · 역할 · 담당 시스템이 바뀐 채 저장(첫 클릭) → 바로 저장하지 않고 '저장하면 이렇게 바뀝니다' 띠: 늘어나는 일 · 줄어드 |
| BH-settings-107 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 저장 전 영향 · '취소' 클릭 → 띠가 사라지고 저장 안 됨 |
| BH-settings-108 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 위험한 겸임 · Admin + DA · Admin + 기관 담당자 · DA + 기관 담당자를 함께 고를 때 → 띠에 '위험한 겸임 — Admin  |
| BH-settings-109 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 저장 전 영향 · 사유 칸(겸임 · 부여 사유)을 비우고 '이대로 저장' → 칸이 빨간 표시로 포커스, 저장 안 됨 |
| BH-settings-110 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 높은 역할 · DA · 기관 담당자 · Admin · 감리를 새로 주거나 그 역할의 담당 시스템을 넓혀 저장 → 그 부분은 빼고 나머지 역할 ·  |
| BH-settings-111 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 높은 역할 · 나와 받는 사람 말고 확인할 기관 담당자가 없을 때 높은 역할 부여 저장 → '확인할 기관 담당자가 없습니다 — DA · 기관 담당 |
| BH-settings-112 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 양식 · 첫 기관 담당자 · 기관 담당자가 0명일 때 한 사람에게 기관 담당자만 새로 줌 → 띠에 '기관 담당자가 아무도 없어 첫 1명은 바로 지정합니다( |
| BH-settings-113 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 등록 · 검증 통과 후 '등록' → 계정이 만들어지고 감사 로그 '사용자 등록'(회사 · 부서 · 소속 · 기한 · 역할 · 담당 · 겸임 사유), '(이 |
| BH-settings-114 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 사용자 등록 · 버튼 '취소' → 등록 양식을 닫고 보던 계정으로 돌아감 |
| BH-settings-115 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 임시 비밀번호 창 · 창이 열릴 때 → '임시 비밀번호 · 이름' 창: '이 창을 닫으면 다시 볼 수 없습니다. 본인에게 직접 전달하세요. 24시간 안에 첫 로그 |
| BH-settings-116 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 임시 비밀번호 창 · 버튼 '복사' 클릭 → '임시 비밀번호를 복사했습니다'(복사 못 하면 '직접 선택해서 복사하세요') |
| BH-settings-117 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 임시 비밀번호 창 · '닫기' → 비밀번호가 화면에서 지워지고 다시 볼 수 없음 |
| BH-settings-118 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 선택 → 이름 · 회사 · 부서 · ID, 로그인 계정(ID · 인증 · 비밀번호 변경일 + '임시 비밀번호' 배지 · 상태(잠김이면 '비밀번 |
| BH-settings-119 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 자기 계정 · 내 계정을 열 때 → 경고 '자기 역할과 계정 상태는 스스로 바꿀 수 없습니다. 연락처는 바꿀 수 있습니다.' 역할 · 조회만 · 담 |
| BH-settings-120 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 할 수 있는 일 · 계정 선택 → 권한표 기준 그 사람이 지금 할 수 있는 일 목록(모두에게 주는 보기 권한 제외). 결재는 '— 사전 신청은 기관 |
| BH-settings-121 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 역할 변경 요청 · 그 사람이 마이페이지에서 낸 역할 변경 요청이 있을 때 → 띠 '역할 변경 요청 — (역할) · 일시 · 사유' + '거절' |
| BH-settings-122 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 역할 변경 요청 · 버튼 '거절' 클릭 → 요청이 지워지고 본인에게 '역할 변경 요청 거절 — (역할)' 알림, 감사 로그 '역할 요청 거절', ' |
| BH-settings-123 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 역할 변경 요청 · 요청한 역할(또는 요청한 담당 시스템)이 저장으로 채워질 때 → 요청이 닫히고 본인에게 '역할 변경 요청 처리됨 — (역할)'  |
| BH-settings-124 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 저장 · 바뀐 것 없이 '(이름) 저장' → '바뀐 내용이 없습니다' |
| BH-settings-125 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 저장 · 마지막 Admin의 Admin 역할을 빼고 저장 → '마지막 Admin의 Admin 역할은 뺄 수 없습니다 — 다른 사용자에게 먼저 주세요 |
| BH-settings-126 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 저장 · 고쳐서 '(이름) 저장' → 감사 로그가 바뀐 것에 따라 '역할 변경'(전 → 후) · '담당 시스템 변경' · '소속 · 기한 · 조회  |
| BH-settings-127 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 저장 · 역할을 빼거나 담당 시스템을 줄여 저장 → 그 사람의 열린 세션이 끝남(다음 화면에서 로그인으로) |
| BH-settings-128 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 사용 중지한 시스템을 담당하는 계정 → '사용 중지한 시스템: (이름) — 담당은 그대로 남습니다' 안내 |
| BH-settings-129 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 저장 · 중지 · 계정 변경 뒤 어떤 시스템에 모델 확정을 처리할 사람이 없어질 때 → '결재 담당자가 없는 시스템이 생겼습니다 — (시스템: 단계 |
| BH-settings-130 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 다른 사람의 계정을 열 때 → '계정 관리' 영역: '비밀번호 초기화'(SSO 계정 아니면) · '잠금 해제'(잠김) · '다시 사용 |
| BH-settings-131 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 버튼 '비밀번호 초기화' 클릭 → 새 임시 비밀번호(24시간)가 만들어져 임시 비밀번호 창이 열림. 잠김이면 풀리고 기존 세션 종료, |
| BH-settings-132 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 버튼 '잠금 해제' 클릭 → 상태가 '사용'으로, 실패 횟수 0. 감사 로그 '계정 잠금 해제', '(이름) 계정 잠금을 풀었습니다' |
| BH-settings-133 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 버튼 '다시 사용' 클릭 → 상태가 '사용'으로. 감사 로그 '계정 다시 사용', '(이름) 계정을 다시 사용합니다' |
| BH-settings-134 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 마지막 Admin에게 '사용 중지' → '마지막 Admin은 중지할 수 없습니다' 오류 |
| BH-settings-135 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 버튼 '사용 중지' 클릭 → 확인 띠 '(이름) 계정 사용 중지 — 로그인이 막히고, 이력은 그대로 남습니다.' + 다른 처리자가 없 |
| BH-settings-136 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 사용 중지 사유를 비우고 확정 → '사유를 입력하세요' 오류, 칸 포커스 |
| BH-settings-137 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 계정 관리 · 사유 입력 후 '사용 중지' → 상태 '사용 중지'(사유 표시), 세션 종료, 감사 로그 '계정 사용 중지', '(이름) 계정을 사용 |
| BH-settings-138 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 계정 관리 · 이력이 있는 계정에 '삭제' → '이력이 있어 삭제할 수 없습니다(…) — 사용 중지하세요' 오류 |
| BH-settings-139 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 계정 관리 · 마지막 Admin에게 '삭제' → '마지막 Admin은 삭제할 수 없습니다' 오류 |
| BH-settings-140 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 계정 패널 · 계정 관리 · 이력 없는 계정에 '삭제' → 확인 띠의 '삭제' → 확인 띠 '(이름)(ID) 계정 삭제 — 되돌릴 수 없습니다. 이 ID는 다시  |
| BH-settings-141 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 단위 테스트만(E2E 없음) | 계정 패널 · 저장하지 않은 입력이 있는 채 화면을 떠날 때 → 브라우저의 떠나기 확인이 뜸 |
| BH-settings-142 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 권한표 탭 · 탭 열기 → 안내 '역할은 겹칠 수 있고, 겹치면 할 수 있는 일을 합칩니다. …'와 표: 영역(모델 · 표준 사전 · 결재 · 관리) 묶음 행,  |
| BH-settings-143 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 권한표 탭 · 표 아래 → '함께 지키는 규칙': 자기 승인(허용일 때만, 최종 승인 단계가 붙음) · 자기 역할 · 상태 변경 불가와 마지막 Admin · 사용 |
| BH-settings-144 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · 시스템 행 · 업무 영역이 없는 시스템의 [삭제(30일 보관)…] → 확인 창 — 상단 시스템 목록에서 빠지고 30일 동안 보관 · <날짜>에 자동 |
| BH-settings-145 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · 삭제된 시스템 행 · [되살리기] → 실행 직전 계정 재확인(‘권한이 바뀌었습니다…’) 후 상단 시스템 목록에 다시 나타나고 감사 ‘삭제(30일 보 |
| BH-settings-146 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 탭 · 삭제된 시스템 행 · [영구 삭제] → 두 번 확인(‘지금 영구 삭제하면 되돌릴 수 없습니다…’ + 확인 체크) 후 코드 예약 · 담당 배정 · 사 |
| BH-settings-147 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 페이지 열기 · 보관 기간이 끝난 삭제 시스템(업무 영역 없음)이 있을 때 → 자동 영구 삭제 — 감사 who ‘시스템’ · act ‘시스템 자동 영구 삭제’,  |
| BH-settings-148 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 등록 · 영구 삭제한 시스템의 코드로 등록할 때 → 등록 막음 ‘영구 삭제한 시스템의 코드입니다…’ — 옛 담당 배정이 새 시스템으로 넘어가지 않음 |
| BH-settings-149 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 · 담당 시스템 고르기 · 삭제(30일 보관)된 시스템이 목록에 있을 때 → 옵션 이름 뒤 ‘(삭제됨 · n일 뒤 영구 삭제)’ 표시 |
| BH-settings-150 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 › 영구 삭제한 시스템 코드 · 예약된 코드(dbm-sys-del)가 있을 때 / 없을 때 → 있으면 줄에 코드 배지 + [예약 풀기]가 보이고, 없으면  |
| BH-settings-151 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 › [예약 풀기] · 누르고 확인 창에서 [예약 풀기] → 실행 직전 권한(liveCan) · 상태 다시 확인 → 예약을 지우고 다시 읽어 확인 → 감사  |
| BH-settings-152 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 › [예약 풀기] · 그 코드를 가리키는 담당 배정(사용자 담당 시스템 · 사업 대상 시스템)이 남아 있을 때 · 영구 삭제 할 일 기록이 남아 있을 때  |
| BH-settings-153 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 시스템 등록 › 코드 · 영구 삭제해 예약된 코드를 입력 → ‘영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 |
| BH-settings-154 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 시스템 › [예약 풀기] · 그 코드의 DB 카탈로그 원천이 남아 있을 때 [예약 풀기] → 풀지 않고 이유 ‘이 코드의 DB 카탈로그 원천 n개가 남아 있습니다 |
| BH-settings-155 | BH | P2 | T-P2-605 | 실행 결과 없음 | 사용자 › 편집 · 역할에 ‘업무 담당자’를 고르고 할당 업무 영역 체크 → 역할 설명 ‘할당 영역 업무 검토·담당 시스템 모델 수정·사전 신청’, 할당 업무 영 |
| BH-settings-156 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 상세 · 이름 · 부서 수정 요청이 있는 사용자를 Admin으로 열 때 → ‘이름 · 부서 수정 요청 — {바뀌는 것} · {시각} · 사유’ 배너와 [거 |
| BH-settings-157 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 상세 · [승인] → 확인 창 [승인] → 실행 직전 Admin 권한 · 요청 · 지금 값을 다시 확인. 요청 뒤 이름 · 부서가 이미 바뀌었으면 적용하지 |
| BH-settings-158 | BH | P4 | T-P1-09, T-P2-205, T-P2-405, P4:사업 · 두 사람 확인 | 테스트 없음 | 사용자 상세 · [거절] → 사유 입력 → 요청을 지우고 신청자에게 ‘이름 · 부서 수정 요청 거절 — {바뀌는 것}’ 알림(사유), 감사 ‘이름 · 부서 수정  |
| BH-standardize-001 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 경로 · 주소 열기(?area=) → 경로 첫 칸에 그 영역의 시스템 이름, 둘째 칸에 ‘영역 이름 · v버전’이 보이고, 영역 칸은 system.html# |
| BH-standardize-002 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 · 영역 화면 메뉴 · 화면 열기 → 경로 옆에 ‘모델 · 표준 맞추기 · DDL · 산출물’ 메뉴가 생기고 ‘표준 맞추기’가 눌린 상태(aria-curre |
| BH-standardize-003 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 머리 · 범위 배지 · 화면 열기 → ‘범위: 영역 전체 · 테이블 N개 · 속성 M개’ 표시(참조 엔터티 제외) |
| BH-standardize-004 | BH | P2 | T-P2-504 | 테스트 없음 | 머리 · 동작 · 버튼 ‘다시 분석’ 클릭 → 버튼이 잠깐(약 0.8초) 진행 중 표시 후 화면을 다시 불러와 작업본 · 사전 · 진행 중 신청 기준으로 다시 판 |
| BH-standardize-005 | BH | P3 | T-P2-504, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 · 동작 · 링크 ‘용어 자동분석’ 클릭 → term-wizard.html?area=<영역>&from=standardize 로 이동(모델 맥락 &e= · & |
| BH-standardize-006 | BH | P5 | T-P2-504, P5:DDL 가져오기 | 실행 결과 없음 | 가져오기 직후 배너 · 주소 열기(?from=import) → 정보 배너 — 마지막 가져오기 기록(dbm-import-last)을 영역과 가져오기 id로 짝지어  |
| BH-standardize-007 | BH | P2 | T-P2-504 | 테스트 없음 | 목록 · 판정(테이블명 행) · 테이블 물리명이 ‘—’인 엔터티가 있을 때 → ‘테이블명’ 행이 생긴다. 엔터티 용어 신청이 승인 완료면 ‘표준’ + ‘T-DON |
| BH-standardize-008 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 판정(속성) · 속성 상태가 표준(ok)이고 검수 기준 위반이 없을 때 → 상태 ‘표준’, 진단 ‘OK 표준’, 처리 ‘변경 없음’, 체크 불가 |
| BH-standardize-009 | BH | P2 | T-P2-504 | 테스트 없음 | 목록 · 판정(속성) · 표준 · 신청 중 속성이 현재 검수 기준(차단 규칙)에 걸릴 때 → 상태 ‘검수 기준 위반’, 진단 ‘P-RULE <첫 위반 문구>’,  |
| BH-standardize-010 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 판정(속성) · 속성이 예외 또는 비대상일 때 → 예외는 ‘예외’ 배지 + ‘X-EX 예외 — 사유 기록’, 비대상은 ‘비대상’ + ‘X-NA 비대상’. |
| BH-standardize-011 | BH | P5 | T-P2-504, P5:DDL 가져오기 | 테스트 없음 | 목록 · 판정(속성) · 속성이 용어 신청 중(req)일 때 → 연결 문서가 승인 완료면 ‘표준’ + ‘T-DONE <문서> 승인 완료 — 표준’, 반려 · 회수 |
| BH-standardize-012 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 판정(속성) · 현재 이름이 사전 단어로 분해될 때 → 제안 용어가 사전에 있으면 ‘사전에 있음’ + ‘T-HAVE 사전에 있음 <ID>’ · 처리 ‘용 |
| BH-standardize-013 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 판정(속성) · 현재 이름에 사전에 없는 단어가 있을 때 → 상태 ‘미등록 단어’. 단어가 승인 대기면 ‘W-PEND 단어 ‘X’ 승인 대기 · <문서> |
| BH-standardize-014 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 이름 · 물리명 칸 · 제안이 현재와 다를 때 → 한 칸 두 줄: 윗줄 현재 값(취소선), 아랫줄 제안 값(굵게). 제안이 없거나 같으면 값만. 이름을  |
| BH-standardize-015 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 목록 · 처리 칸 · 처리 방법이 둘 이상인 행 → ‘처리 방법’ 선택 상자가 보이고 고른 값이 일괄 줄 미리보기와 적용 결과에 반영. 방법이 하나면 글자로만,  |
| BH-standardize-016 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 행 체크 · 화면 열기 → 처리할 수 있는 행(사전에 있음 · 조합 가능 · 미등록 단어 · 검수 기준 위반 · 맞출 수 있는 신청 중)만 체크 가능.  |
| BH-standardize-017 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 분석할 속성이 없을 때 → 빈 행 ‘이 업무 영역에 분석할 속성이 없습니다.’ |
| BH-standardize-018 | BH | P2 | T-P2-504 | 실행 결과 없음 | 상태 칩 줄 · 칩 클릭(전체 · 할 일(미준수) · 표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외 · 비대상) → |
| BH-standardize-019 | BH | P2 | T-P2-504 | 테스트 없음 | 상태 칩 줄 · 오른쪽 · 화면 열기 → ‘분석 <시각> · 사전 기준 현재(제정 N차 + 승인 반영분)’ 표시 |
| BH-standardize-020 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 목록 · 고른 상태에 행이 없을 때 → ‘필터에 맞는 항목이 없습니다’ + [모두 지우기]. [모두 지우기]를 누르면 ‘전체’ 칩으로 돌아간다 |
| BH-standardize-021 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 목록 머리 건수 줄 · 필터를 켜거나 끌 때 → 필터 없으면 ‘N건 · 테이블 순’, 있으면 ‘N건 중 M건 · 테이블 순’ + 칩 ‘상태: <이름> ×’. ×를 |
| BH-standardize-022 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 주소 · 주소 열기(?f=<상태>) → 그 상태 칩이 켜진 채 열린다. f=todo인데 할 일이 0건이면 전체 목록 + 토스트 ‘남은 미준수가 없어 전체 목록을  |
| BH-standardize-023 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 머리 체크박스 · 클릭 → 지금 보이는 행 중 처리 가능한 행을 모두 선택/해제. 일부만 선택이면 중간 상태 표시. 처리 가능한 행이 없거나 조회 전용이면  |
| BH-standardize-024 | BH | P2 | T-P2-504 | 실행 결과 없음 | 일괄 처리 줄 · 행 선택 · 처리 방법 변경 → 왼쪽에 ‘N건 선택’(선택 없고 기록만 있으면 ‘기록 N건 대기’, 둘 다 없으면 ‘처리할 행을 고르세요’).  |
| BH-standardize-025 | BH | P2 | T-P2-504 | 실행 결과 없음 | 일괄 처리 줄 · 계산 · 선택 · 처리 방법이 바뀔 때 → 모델 변경 = 용어 적용 + 용어 신청 + 신청 중 용어로 맞춤 + 예외로 유지 + 화면에서 기록한  |
| BH-standardize-026 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 일괄 처리 줄 · 필터로 가려진 행이 선택돼 있을 때 → ‘숨긴 선택 N건 제외’ 표시(툴팁 ‘필터로 숨긴 행의 선택은 적용하지 않습니다’). 가려진 행은 예외  |
| BH-standardize-027 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 일괄 처리 줄 · 버튼 ‘선택 해제’ 클릭 → 모든 행(가려진 행 포함) 선택 해제. 선택이 없으면 버튼 흐리게 |
| BH-standardize-028 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 일괄 처리 줄 · 버튼 ‘예외로 표시’ 클릭 → ‘예외로 유지 (선택 N건)’ 창이 열리고 선택한 ‘엔터티.속성’ 배지 목록과 사유 칸이 보인다. 선택이 없으면  |
| BH-standardize-029 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 예외로 유지 창 · 사유 칸이 비어 있을 때(공백만 포함) → [예외 기록] 흐리게 + ‘사유를 입력해야 합니다’ 표시, 사유 칸 오류 표시 |
| BH-standardize-030 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 예외로 유지 창 · 버튼 ‘예외 기록’ 클릭 → 창이 닫히고 선택 행이 ‘예외’로 바뀌어 처리 칸에 ‘사유: <사유>’. 토스트 ‘N건을 예외로 기록했습니다. 아 |
| BH-standardize-031 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 토스트 · 예외 · 비대상 기록 토스트의 ‘실행 취소’ 클릭 → 기록한 행이 원래 상태로 돌아가고 토스트 ‘N건을 되돌렸습니다’ |
| BH-standardize-032 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 일괄 처리 줄 · ⋯ 더 보기 · ⋯ 클릭 후 ‘비대상으로 지정’ 클릭 → ‘비대상으로 지정 (선택 N건)’ 창이 열리고 선택 목록 · 구분(연계·이관용 임시 컬 |
| BH-standardize-033 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 비대상으로 지정 창 · 사유 칸이 비어 있을 때 → [비대상 지정] 흐리게 + ‘사유를 입력해야 합니다’ |
| BH-standardize-034 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 비대상으로 지정 창 · 버튼 ‘비대상 지정’ 클릭 → 창이 닫히고 선택 행이 ‘비대상’으로 바뀌어 사유가 ‘<구분> · <사유>’로 기록. 토스트 ‘N건을 비대상 |
| BH-standardize-035 | BH | P2 | T-P2-504 | 테스트 없음 | 비대상으로 지정 창 · ‘표준 제외 규칙에 추가 신청’ 체크 후 지정 → 추가 토스트 ‘같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설 |
| BH-standardize-036 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 모든 창(예외 · 비대상 · 적용) · ‘취소’ 클릭 또는 Esc → 창이 닫히고 초점이 연 버튼으로 돌아간다. 창이 열린 동안 Tab은 창 안에서만 돈다 |
| BH-standardize-037 | BH | P2 | T-P2-504 | 실행 결과 없음 | 일괄 처리 줄 · 적용 버튼 상태 → 선택이 있으면 ‘선택 적용’, 선택은 없고 기록만 있으면 ‘기록 N건 적용’. 선택 · 기록 모두 없거나 조회 전용이면 흐리 |
| BH-standardize-038 | BH | P2 | T-P2-504 | 실행 결과 없음 | 일괄 처리 줄 · 버튼 ‘선택 적용’ 클릭 → ‘표준 맞추기 적용’ 창: 요약 표 ‘모델 변경 N건(용어 적용 · 신청할 용어로 이름 맞춤 · 결재 대기 중인 용 |
| BH-standardize-039 | BH | P2 | T-P2-504 | 실행 결과 없음 | 표준 맞추기 적용 창 · 물리명이 바뀌는 행이 있을 때 → 경고 배너 ‘물리명 변경은 운영 DB에 영향이 있습니다. 모델에는 바로 반영되고, 운영 DB는 다음 D |
| BH-standardize-040 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 표준 맞추기 적용 창 · 용어 신청 행이 있는데 ‘용어 신청 사유’가 비었을 때 → ‘용어 신청 사유 *’ 칸이 보이고 비어 있으면 [적용] 흐리게 + ‘용어 신 |
| BH-standardize-041 | BH | P2 | T-P2-504 | 테스트 없음 | 표준 맞추기 적용 창 · 처리 방법 ‘예외로 유지’ 행이 있는데 예외 사유가 비었을 때 → ‘‘예외로 유지’ 행의 사유 *’ 칸(대상 ‘엔터티.속성’ 목록 표시) |
| BH-standardize-042 | BH | P2 | T-P2-504 | 실행 결과 없음 | 표준 맞추기 적용 창 · 버튼 ‘적용’ 클릭 → 용어 신청 행이 있으면 사전 결재 문서 1건(‘표준 맞추기 용어 신청 N건 (영역)’, 사유 포함)을 만들고, 후 |
| BH-standardize-043 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 표준 맞추기 적용 창 · 적용 순간 버전이 잠겼거나 작업 버전이 바뀌었거나 편집 권한이 없어졌을 때 → 창이 닫히고 토스트 ‘지금은 적용할 수 없습니다 — <문서 |
| BH-standardize-044 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 표준 맞추기 적용 창 · 같은 용어가 이미 진행 중인 신청에 있을 때 → 창이 닫히고 토스트 ‘이미 진행 중인 신청과 겹칩니다 — <용어 목록>. 그 행은 선택에 |
| BH-standardize-045 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 표준 맞추기 적용 창 · 다른 탭에서 로그인 사용자가 바뀐 뒤 ‘적용’ 클릭 → 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 |
| BH-standardize-046 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 아래 배너 · 모델러 역할이 없는 사용자가 열 때 → ‘조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.’ + [모델로]. 행 체크 · 처리 선택 |
| BH-standardize-047 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 아래 배너 · 모델러이지만 이 영역의 시스템이 담당 시스템이 아닐 때 → ‘조회 전용 — 내 담당 시스템에 <시스템>이/가 없어 조회만 할 수 있습니다. 담 |
| BH-standardize-048 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 머리 아래 배너 · 작업 버전이 확정 결재 중이거나 확정본일 때 → ‘조회 전용 — <문서> 확정 결재 중(또는 확정본)이라 고칠 수 없습니다.’ + [모델로]. |
| BH-standardize-049 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 머리 아래 배너 · 주소 열기(?redo=<반려 · 회수된 용어 신청 문서>) → 경고 배너 ‘<문서> 보완해서 다시 적용 — <단계> · 의견: <마지막 의견> |
| BH-standardize-050 | BH | P5 | T-P2-504, P5:비교 · 부록 | 단위 테스트만(E2E 없음) | 모델 맥락 배너 · 주소 열기(?e=<엔터티>&a=<속성>) → 그 엔터티(· 속성) 행이 강조되고 가운데로 스크롤. 필터에 가려지면 ‘전체’로 바뀜. 배너 ‘모 |
| BH-standardize-051 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 모델 맥락 배너 · 경로 · ‘모델에서 보기’ 또는 ‘모델로’ 클릭 → model.html?area=<영역>(맥락이 있으면 &focus=<엔터티>)로 이동. 검토 |
| BH-standardize-052 | BH | P2 | T-P2-504 | 테스트 없음 | 모델 트리 · 트리에서 이 영역의 엔터티 선택 → 그 엔터티의 보이는 행들이 강조되고 첫 행으로 스크롤. 맞출 행이 없으면 토스트 ‘이 엔터티는 맞출 항목이 없습 |
| BH-standardize-053 | BH | P2 | T-P2-504 | 테스트 없음 | 목록 · 예외 · 비대상 기록이나 실행 취소로 목록을 다시 그릴 때 → 상태가 바뀌지 않은 다른 행의 체크 · 처리 방법 선택은 그대로 유지되고 칩 건수 · 미리 |
| BH-standardize-054 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 아래 · 진행 띠 · 화면 열기 — 가져오기로 만들었거나 아직 확정한 적 없는 영역(목업은 ?flow=1로 확정 영역도) → 공용 ‘처음 표준화’ 띠(① 모 |
| BH-standardize-055 | BH | P3 | T-P2-504, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 상태 칩 줄 · 오른쪽 · 사전에 없는 단어 · 용어(조합 가능 · 미등록 단어)가 남아 있을 때 · 편집 가능 → ‘사전에 없는 단어 · 용어 N건 —’ + [ |
| BH-standardize-056 | BH | P2 | T-P2-504 | 테스트 없음 | 일괄 처리 줄 · 고른 행 중 ‘용어 신청 묶음’ · ‘후보 등록’이 합쳐 10건 이상일 때 → 요약 줄에 ‘많을 때는 용어 자동분석이 단어 분해 · 새 단어 지 |
| BH-standardize-057 | BH | P2 | T-P2-504 | 실행 결과 없음 | 머리 아래 · 승인 용어 띠 · 신청한 용어가 승인돼 T-DONE 판정 행이 있을 때 · 편집 가능 → 띠 ‘승인된 용어 N건 반영 가능 — 신청한 용어가 결재를 |
| BH-standardize-058 | BH | P2 | T-P2-504 | 테스트 없음 | 머리 아래 · 미반영 경고 · 용어 자동분석의 모델 반영 결과가 아직 모델에 반영되지 않은 채(같은 영역 · 버전) 이 화면을 열 때 → (마법사의 [표준 맞추기 |
| BH-standardize-059 | BH | P2 | T-P2-504 | 실행 결과 없음 | 목록 · 판정(공용) · 화면 열기 · 다시 분석 → 각 행의 상태(표준 · 사전에 있음 · 조합 가능 · 신청 중 · 미등록 단어 · 검수 기준 위반 · 예외  |
| BH-standardize-060 | BH | P2 | T-P2-504 | 실행 결과 없음 | 일괄 처리 줄 · 진행 띠가 ③ 남은 용어 단계이고 고른 행에 용어 신청 · 후보 등록이 있을 때 → [선택 적용]이 주 버튼 모양을 잃고 보조 버튼이 된다(사전 |
| BH-standardize-061 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 상태 칩 줄 · 오른쪽 · 사전에 없는 단어 · 용어는 없고 검수 기준 위반만 남았을 때 · 편집 가능 → ‘검수 기준 위반 N건 — 이름을 고치거나 예외로’ + |
| BH-standardize-062 | BH | P2 | T-P2-504 | 테스트 없음 | 화면 전체 · 열람 제한 · 작업 버전이 결재 중이고 그 제출본을 볼 수 없는 사용자가 열 때(areaView) → 행을 보이지 않고 띠 ‘vN은 결재 중이라 신 |
| BH-standardize-063 | BH | P4 | T-P2-504, P4:사업 · 두 사람 확인 | 실행 결과 없음 | 화면 전체 · 표시 · 업무 영역명 · 엔터티명 · 속성명 · 사유 · 의견에 기호(< > & 따옴표)가 있을 때 → 모두 글자 그대로 보인다(마크업으로 해석하지 |
| BH-standardize-064 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 일괄 처리 줄 · 예외 · 비대상 기록 뒤(목록이 다시 그려질 때) → 초점이 일괄 처리 줄의 [선택 적용]으로 간다(보이는 요소) |
| BH-standardize-065 | BH | P2 | T-P2-504 | 실행 결과 없음 | 적용 미리보기 · 미리보기 뒤 다른 사람이 대상 속성을 저장했을 때(필드 단위 비교) → 배너 ‘열어 둔 사이 바뀐 대상 n건 — 재검토’ — 바뀐 대상만 ‘그사 |
| BH-standardize-066 | BH | P2 | T-P2-504 | 실행 결과 없음 | 적용 · [적용]을 누르는 순간 또 바뀐 대상이 있을 때 → 적용하지 않고 ‘적용하기 직전에 다시 보니 그사이 바뀐 대상 n건이 더 있습니다 — 빼 두었으니 확인 |
| BH-standardize-067 | BH | P2 | T-P2-504 | 실행 결과 없음 | 적용 결과 · [적용] 성공 → 적용 직전 ‘표준 맞추기 적용 직전 · n건’ 시점을 작업본 기록에 남기고 결과 토스트에 ‘… · 적용 직전 시점을 작업본 기록에 |
| BH-standardize-068 | BH | P2 | T-P2-504 | 단위 테스트만(E2E 없음) | 표준 맞추기 표 · 작업본의 표준 속성이 사전에서 삭제된(삭제 보관 · 영구 삭제) 용어를 쓸 때 → 그 행이 ‘조합 가능’ 상태 · 진단 ‘T-GONE 표준 연 |
| BH-std-common-001 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 머리 · 화면을 열 때 → 제목 옆 배지 ‘공통표준 {n}차({판})’과 [사전에서 공통 항목 보기](dictionary.html?src=공통) |
| BH-std-common-002 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 현재 판 카드 · 화면을 열 때 → ‘공공데이터 공통표준 {n}차({판})’ · 단어 · 용어 · 도메인 · 행정표준코드 수 · 적재일. 새 판이 반영된 뒤면 ‘ |
| BH-std-common-003 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 탭 · 행정표준코드 · 새 판 반영 · 적재 이력 탭 클릭 → 탭마다 건수(새 판 반영은 비교 차이 수 또는 담은 보완 수), 누른 탭 내용이 보임. ?tab=n |
| BH-std-common-004 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 목록을 볼 때 → 공통 행정표준코드만 코드명(신청 중이면 ‘신청 중’) · 영문 · 도메인 · 코드값 수(원문 일부면 ‘원문 일부’, 보완을 |
| BH-std-common-005 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 행정표준코드 목록 · 검색어 입력 → 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어를 칸별로(초성 · 여러 단어 · 띄어쓰기 무시) 찾아 바로 바뀜 |
| BH-std-common-006 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 행정표준코드 목록 · 소관기관 선택 → ‘소관기관 전체’와 기관별 ‘{기관} · {건수}’(표기 없는 코드는 맨 끝 ‘(소관기관 표기 없음)’) 중 고른 기관 코 |
| BH-std-common-007 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 행정표준코드 목록 · 원문 칩(전체 · 원문 일부 · 원문 전체) 클릭 → 원문이 코드값 일부만 싣는 코드 / 전부 싣는 코드만 보임, 칩에 건수 |
| BH-std-common-008 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 결과 줄 · 목록이 바뀔 때 → 조건이 없으면 ‘행정표준코드 {n}종 · 원문 일부 {m}종 · 연결 용어 {k}건’, 있으면 ‘{n}종 중 {m}종’ + 조건  |
| BH-std-common-009 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 행정표준코드 목록 · 맞는 코드가 없을 때 → ‘필터에 맞는 행정표준코드가 없습니다’ + [모두 지우기] |
| BH-std-common-010 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 주소 · 조건 · 선택을 바꿀 때 / 그 주소로 열 때 → 검색어(q) · 소관기관(org) · 원문(part) · 선택 코드(sel)가 주소에 남아 같은 목록  |
| BH-std-common-011 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 코드 상세 · 코드 행 클릭 → 오른쪽 상세: ‘공통’ · ‘행정표준코드’(원문 일부면 ‘원문 일부’) 배지, 코드명, ‘{영문} · {ID}’, 도메인 · 소관 |
| BH-std-common-012 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 코드 상세 · 원문 일부 코드를 열 때 → ‘소관기관 원본으로 보완 필요 — 원문은 값 일부만 싣습니다 — 소관기관({기관}) 원본으로 코드값을 채우는 변경 신청 |
| BH-std-common-013 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 코드 상세 · [× 닫기] 클릭 → 상세가 닫히고 행 선택이 풀리며 주소의 sel이 지워짐 |
| BH-std-common-014 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 건너뜀 · fixme | 코드 상세 · 공통표준 신청 권한이 있고 진행 중 공통표준 신청이 없을 때 → 하단 [＋ 코드값 보완 담기]가 켜짐 |
| BH-std-common-015 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 코드 상세 · 공통표준 신청 권한이 없을 때 → [코드값 보완 담기] 없이 ‘조회 전용 — 공통표준 보완은 DA · Admin만 담을 수 있습니다’(역할 없음 = |
| BH-std-common-016 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드 상세 · 진행 중인 공통표준 신청이 있을 때 → [코드값 보완 담기]가 흐려지고 ‘공통표준 신청 {신청번호}가 결재 중이라 새로 담을 수 없습니다’ |
| BH-std-common-017 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · [코드값 보완 담기] 클릭 → ‘코드값 보완 — {코드명}’ 창: ‘공통 항목은 일반 바구니(기관 신청)로 바꿀 수 없습니다. … 새 판 반영 |
| BH-std-common-018 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · 코드값 입력 → 한 줄(또는 쉼표)에 ‘값 : 이름’으로 읽고 ‘지금 {n}개 → {m}개 (새 값 {k}개)’ 미리보기. 문제는 ‘막힘 ·  |
| BH-std-common-019 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · 코드값이 없을 때 → ‘코드값이 없습니다’ 막힘 |
| BH-std-common-020 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · ‘값 : 이름’ 꼴이 아닌 줄 → ‘‘{줄}’ — ‘값 : 이름’ 꼴이 아닙니다’ 막힘 |
| BH-std-common-021 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · 같은 값이 둘 이상 → ‘코드값 중복: {값들}’ 막힘 |
| BH-std-common-022 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · 값 길이가 도메인 길이와 다를 때 → ‘도메인 {도메인} 길이 {n}자와 다른 값: {값들}’ 막힘 |
| BH-std-common-023 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · 지금 코드값과 똑같을 때 → ‘지금 코드값과 같습니다 — 소관기관 원본의 값을 더하세요’ 막힘 |
| BH-std-common-024 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · [새 판 반영에 담기] 클릭 → 보완 값이 이 화면의 새 판 반영에 담기고(원본을 올린 뒤면 그 행이 선택됨) 창이 닫힘. 목록에 ‘보완 담음 |
| BH-std-common-025 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · [새 판 반영 보기] 클릭(상세 · 알림) → 새 판 반영 탭으로 바뀜 |
| BH-std-common-026 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 창 · [취소] 클릭 또는 Esc → 창이 닫히고 담지 않음 |
| BH-std-common-027 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 코드값 보완 · 담은 보완을 둔 채 화면을 떠날 때 → 담은 보완이 비워짐(‘목업: 이 화면을 떠나면 비워집니다.’ 안내) |
| BH-std-common-028 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 이 판이 이미 현재 판일 때 → ‘공통표준 2026.05는 이미 현재 판입니다(반영 문서 {신청번호}).’ 경고, [원본 파일 고르기] 흐림(같은 |
| BH-std-common-029 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 진행 중인 공통표준 신청이 있을 때 → ‘공통표준 신청 {신청번호}({단계} 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다. |
| BH-std-common-030 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 공통표준 신청 권한이 없을 때 → 보라색 잠금 안내 ‘공통표준 새 판 신청은 DA · Admin만 작성합니다(지금 {이름}) — 내용은 읽기만 할 |
| BH-std-common-031 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 단계 표시 → 원본 올리기 → 판 비교 → 신청하기. 원본 전에는 1단계, 비교 뒤 고른 항목이 없으면 2단계, 있으면 3단계가 현재로 표시되고  |
| BH-std-common-032 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 1 원본 올리기 · [원본 파일 고르기] 클릭 → 파일 이름(공공데이터 공통표준(2026.05월).xlsx)과 머리글 검사 ✓ 4줄(판 표기 2026.05 — 지 |
| BH-std-common-033 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 1 원본 올리기 · [다시 고르기] 클릭 → 비교를 다시 만들고 고른 항목을 처음 상태로 되돌림. ‘원본을 다시 읽었습니다 — 고른 항목을 처음 상태로 되돌렸습니 |
| BH-std-common-034 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 1 원본 올리기 · 원본 파일을 고를 때(목업) → 실제 파일을 읽지 않고 고정 예시 차이를 쓰며 ‘목업: 예시 차이로 보여 줍니다’ 표시 |
| BH-std-common-035 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 원본을 올리기 전 → 2 · 3단계 카드가 흐려지고 ‘원본을 올리면 지금 판과 다른 항목이 여기에 나옵니다.’ · ‘비교 결과에서 반영할 항목을  |
| BH-std-common-036 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 비교가 만들어졌을 때(요약) → 제목 옆 ‘{지금 판} → 2026.05 · 차이 {n}건’, 요약 ‘신규 단어 {n} · 신규 용어 · 신규 도 |
| BH-std-common-037 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 비교 행을 만들 때 → 이미 공통 사전에 있는 신규, 이미 사용 중지인 폐기, 바뀌는 칸이 없는 변경, 값이 같은 코드는 비교에서 빠짐. 폐기는  |
| BH-std-common-038 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 같은 이름의 기관 항목이 있는 신규 항목 → ‘기관 항목과 충돌 {n}건 — DA 처리 목록’ 경고와 ‘같은 이름의 기관 항목이 약어 · 도메인을 |
| BH-std-common-039 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 구분 칩(전체 구분 · 신규 · 변경 · 폐기) · 종류 칩(전체 종류 · 단어 · 용어 · 도메인 · 코드) 클릭 → 그 구분 · 종류 행만 보 |
| BH-std-common-040 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 비교 표를 볼 때 → 구분 배지(신규 · 변경 · 폐기) · 종류 · 이름(+ ID, ‘원본 보완’) · 지금 · 새 판(코드는 ‘코드값 {n}개 |
| BH-std-common-041 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 행 체크 · 머리 체크 클릭 → 행을 고르거나 해제. 머리 체크는 지금 보이는 충돌 아닌 행 전부, 일부만 골랐으면 중간 상태. 막힌 상태(권한  |
| BH-std-common-042 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 2 판 비교 · 폐기 항목 중 모델 사용처가 있을 때 → ‘폐기 항목은 지우지 않고 사용 중지로 바꿉니다. 모델에서 쓰는 곳은 그대로 두고 다음 표준 맞추기에서  |
| BH-std-common-043 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · 비교가 만들어졌을 때 → 신청 사유 칸(예시 ‘행정안전부 공공데이터 공통표준 2026.05 개정 반영’), 결재선 ‘올림 {나} → {단계} {승 |
| BH-std-common-044 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · 고른 항목을 검사할 때 → 공통 신청 기준(기관 형식 규칙은 빼고 중복 · 참조 · 같은 항목 진행 중 신청 등은 검사)으로 판정. 막히면 빨간  |
| BH-std-common-045 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · [신청하기]를 누를 수 없을 때 → [신청하기]가 흐려지고 이유: 막힘 안내 문구 / ‘반영할 항목을 하나 이상 고르세요’ / ‘검사에서 막힌 항 |
| BH-std-common-046 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · [신청하기] 클릭 — 실행 때 다시 확인 → 그사이 막힘이 생겼으면 그 문구로 오류 알림 후 다시 그림, 사유가 비면 ‘신청 사유를 입력하세요’  |
| BH-std-common-047 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · [신청하기] 통과 → 공통표준 신청 문서가 만들어지고(제목 ‘공통표준 2026.05 반영 — {n}건’, 사유 · 항목 · 원본 파일 이름) 감사 |
| BH-std-common-048 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · 항목이 다른 신청에서 신청 중이라 문서를 만들 수 없을 때 → ‘다른 신청에서 신청 중인 항목이 있어 올리지 못했습니다: {항목들}’ 오류 알림  |
| BH-std-common-049 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 3 신청하기 · 다른 탭에서 사용자가 바뀐 뒤 [신청하기] → 처리하지 않고 ‘다른 탭에서 사용자가 바뀌었습니다(지금 {이름}) — 새로고침한 뒤 다시 처리하세요 |
| BH-std-common-050 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 적재 이력 · 적재 이력 탭을 볼 때 → ‘공통표준을 처음 적재한 기록과, 새 판을 반영하려고 올린 신청입니다. …’ 안내, 공통표준 신청마다 판 · ‘새 판 신 |
| BH-std-common-051 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 실행 결과 없음 | 머리 · 판 카드 · 화면을 열 때 → 판을 제정 차수와 함께 ‘공공데이터 공통표준 8차(2025.11)’로 표기(머리 배지 · 판 카드 · 비교 제목 ‘8차(2 |
| BH-std-common-052 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 3 신청하기 · 원본을 올리고 신청 영역을 볼 때 · [신청] → ‘제정 차수 *’ 칸(기본 = 지금 차수 + 1, 바꿀 수 있음)과 ‘반영되면  |
| BH-std-common-053 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 단위 테스트만(E2E 없음) | 적재 이력 · 새 판이 반영된 뒤 적재 이력을 볼 때 → 판 열이 ‘{n}차({판})’, 반영으로 바뀐 이전 판은 ‘보관 판 · 이전 판 · 읽기 전용’ 행(기간 |
| BH-std-common-054 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 2 비교 · 원본을 올린 뒤 비교 결과 → 충돌 검토 — 막음(이번 신청에서 빠지고 DA 처리 목록): ① 같은 이름 · 다른 약어/도메인 ② 같 |
| BH-std-common-055 | BH | P3 | T-P2-103, P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 새 판 반영 · 2 비교 · [충돌 검토 보고서(CSV)] 클릭 → 번호 · 수준(막음/경고) · 구분 · 종류 · 이름 · 항목 ID · 내용 열의 CSV(UT |
| BH-system-001 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · 주소 열기 → 제목에 지금 시스템 이름(예: ‘요구사항관리’), 옆 배지에 ‘DBMS · 스키마’(예: ‘Oracle 19c · RQMS’)가 보이고 브 |
| BH-system-002 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · 주소 열기 — settings 권한이 있을 때 → [시스템 설정] 링크가 보이고 누르면 settings.html#sys로 이동 |
| BH-system-003 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · 주소 열기 — settings 권한이 없을 때 → [시스템 설정] 링크가 숨겨짐(403 화면으로 가는 링크를 두지 않음) |
| BH-system-004 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · [시스템 전체 ERD] 클릭 → model.html?sys=1로 이동해 시스템 전체 ERD(영역 묶음 보기)가 열림 |
| BH-system-005 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · [+ 업무 영역] 클릭 — area.create 있음 → ‘새 업무 영역’ 창이 열리고 이름 칸에 포커스 |
| BH-system-006 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · [+ 업무 영역] — area.create 역할(모델러 · DA)은 있지만 담당 시스템이 아닐 때 → 버튼이 흐리게(aria-disabled) + 이유  |
| BH-system-007 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 머리 · [+ 업무 영역] — area.create 역할(모델러 · DA · Admin)이 하나도 없을 때 → [+ 업무 영역]이 보이지 않음(R-17 역할 없으 |
| BH-system-008 | BH | P2 | T-P2-405 | 테스트 없음 | 머리 · [사용 중인 영역 모두 옮기기 · 복제] 표시 조건 → Admin이고 사용 중인 업무 영역이 있고 다른 사용 시스템이 있을 때만 보임 — 그 밖에는 숨김 |
| BH-system-009 | BH | P2 | T-P2-405 | 실행 결과 없음 | 요약 · 주소 열기 → ‘업무 영역’ 수, ‘테이블 · 컬럼’ 수(작업본 기준, 잠긴 영역은 제출 사본, 참조 엔터티 제외), 명명 템플릿 ‘%(EntityStd |
| BH-system-010 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · 이름이 비어 있을 때 → [만들기]가 비활성(공백만 입력해도 비어 있는 것으로 봄) |
| BH-system-011 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · 이름 입력 후 [만들기] → v1 작업 버전의 빈 업무 영역을 만들고 model.html?area=<새 id>로 이동, 다음 화면에 ‘업무  |
| BH-system-012 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · [만들기] — 다른 탭에서 역할이 바뀐 뒤 → 만들지 않고 역할 변경 안내 토스트(새로고침 요청) |
| BH-system-013 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · [만들기] — 실행 시점에 권한이 없을 때 → 만들지 않고 토스트 ‘이 시스템에 업무 영역을 만들 권한이 없습니다’ |
| BH-system-014 | BH | P2 | T-P2-405 | 테스트 없음 | 새 업무 영역 창 · [만들기] — 이 시스템을 맡은 모델러가 아무도 없을 때 → 영역은 만들되 토스트 ‘<시스템>을 맡은 모델러가 없어 아무도 이 영역을 편집할 |
| BH-system-015 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · [엑셀로 만들기] 클릭 → 입력한 이름을 가지고 import-excel.html?name=<이름>으로 이동(이름이 비었으면 import-ex |
| BH-system-016 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · [DDL로 만들기] 클릭 → import.html로 이동 |
| BH-system-017 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · [취소] 또는 Esc → 창이 닫힘 |
| BH-system-018 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 새 업무 영역 창 · 주소 system.html#new 열기(모델 트리 [+]에서 옴) → area.create가 있으면 ‘새 업무 영역’ 창이 자동으로 열리고, |
| BH-system-019 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 주소 열기 → 사용 중인 영역마다 한 행: 이름(링크) · 설명 · 상태 배지(‘검토 중 · <문서 번호>’ / ‘확정본’ / ‘작업 중’) · |
| BH-system-020 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 아직 모델 화면을 열지 않은 영역 → 준수율 · 미준수 · 예외 칸이 ‘—’로 표시 |
| BH-system-021 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 영역 이름 링크 또는 행의 빈 곳 클릭 → model.html?area=<id>로 이동(글자를 끌어 선택 중이거나 버튼 · 메뉴를 누른 경우는  |
| BH-system-022 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 주소 system.html#area-<id>로 도착(경로의 영역 링크) → 해당 행이 강조 배경 · 왼쪽 띠로 표시됨 |
| BH-system-023 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 ⋯ 메뉴 · 행 끝 ⋯ 클릭 → Admin은 ‘영역 정보 수정’ · ‘다른 시스템으로 옮기기 · 복제’ · ‘사용 중지 · 삭제’, 모델러는 ‘영역 |
| BH-system-024 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 ⋯ 메뉴 · ‘영역 정보 수정’ — area.info 없음 → 모델러인데 그 영역 담당이 아니면 메뉴 항목이 흐리게(aria-disabled) +  |
| BH-system-025 | BH | P2 | T-P2-405 | 테스트 없음 | 업무 영역 표 ⋯ 메뉴 · ‘다른 시스템으로 옮기기 · 복제’ · ‘사용 중지 · 삭제’ — Admin 아님 → 두 항목이 메뉴에 없음(Admin 전용 — R-1 |
| BH-system-026 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 ⋯ 메뉴 · 항목 실행 — 다른 탭에서 역할이 바뀐 뒤 → 이유 ‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’가 안내됨 |
| BH-system-027 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · ‘영역 정보 수정’ 클릭 → 창이 열리고 이름 · 설명 · 담당 모델러(이 시스템을 편집할 수 있는 사용자 + ‘(정하지 않음)’)가 지금 |
| BH-system-028 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · 이름을 비우고 [저장] → 칸 아래 ‘이름을 입력하세요’, 칸이 오류 표시되고 포커스 |
| BH-system-029 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · 같은 시스템에 있는 이름으로 [저장] → ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’ 오류 |
| BH-system-030 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · 아무것도 바꾸지 않고 [저장] → 창이 닫히고 토스트 ‘바뀐 내용이 없습니다’ |
| BH-system-031 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · 바꾼 뒤 [저장] → 결재 없이 바로 바뀌고 새로고침 후 ‘업무 영역 정보를 바꿨습니다 · <n>건 · 감사 로그에 기록’ 알림, 감사 로 |
| BH-system-032 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 영역 정보 수정 창 · [저장] — 실행 시점에 권한이 없거나 바뀌었을 때 → 저장하지 않고 이유 토스트(예: ‘이 영역을 바꿀 권한이 없습니다(담당 모델러 ·  |
| BH-system-033 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 확정본 · 결재 이력이 없는 영역에서 실행 → 제목 ‘다른 시스템으로 옮기기’, 안내 ‘확정본 · 결재 이력이 없어 영역을 그대로  |
| BH-system-034 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 확정본 또는 결재 이력이 있는 영역에서 실행 → 제목 ‘다른 시스템으로 복제’, 안내 배너 ‘확정본 · 결재 이력이 있어 옮길 수  |
| BH-system-035 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 창 열림 → 대상 시스템 목록에 지금 시스템을 뺀 사용 시스템이 나오고 가장 최근 등록 시스템이 골라져 있음 |
| BH-system-036 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 옮길 수 있는 다른 시스템이 없을 때 → 목록에 ‘옮길 수 있는 시스템이 없습니다’, 영향 칸에 ‘설정 › 시스템’ 링크, 버튼 비 |
| BH-system-037 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 대상 시스템 선택(바꿀 때마다) → 영향 목록 갱신: 바뀔 컬럼 타입 수(같은 DBMS면 그대로) · 변환 불가 타입과 매핑 화면  |
| BH-system-038 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 대상 시스템에 같은 이름의 영역이 있을 때(옮기기) → 영향 목록에 ‘…같은 이름의 업무 영역이 있어 옮길 수 없습니다 — 먼저 [ |
| BH-system-039 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · 결재가 진행 중인 영역에서 실행 → 경고 배너 ‘결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요’와 ‘결재함 열기’ 링크 |
| BH-system-040 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · [옮기기] 클릭 → 영역이 대상 시스템으로 옮겨지고 새로고침 후 ‘‘<영역>’을(를) <시스템>(으)로 옮겼습니다 · 컬럼 타입 < |
| BH-system-041 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · [옮기기] — 실행 중 실패 → 토스트 ‘옮기지 못했습니다 — 이름이 겹치거나 상태가 바뀌었습니다’ |
| BH-system-042 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · [복제] — 복제본 이름이 대상 시스템에 이미 있을 때 → 이름 칸 아래 ‘<시스템>에 같은 이름의 업무 영역이 있습니다’ 오류,  |
| BH-system-043 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · [복제] 클릭 → 대상 시스템에 v1 작업 중 복제본을 만들고 원본 시스템 홈에 머문 채 원본의 ‘사용 중지’ 창이 바로 열림 —  |
| BH-system-044 | BH | P2 | T-P2-405 | 테스트 없음 | 다른 시스템으로 옮기기 창 · [복제] — 실패 → 토스트 ‘복제하지 못했습니다 — 새로고침한 뒤 다시 하세요’ |
| BH-system-045 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · 이력(확정본 · 결재 문서 · 참조)이 있는 영역에서 실행 → 제목 ‘‘<영역>’ 사용 중지’, 삭제할 수 없는 이유와 숨김 · 보관  |
| BH-system-046 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · 이력이 없는 영역에서 실행 → 제목 ‘‘<영역>’ 삭제’, 위험 배너 ‘…엔터티 <n>개와 함께 지우며 되돌릴 수 없습니다. 감사 로그 |
| BH-system-047 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · 사유 없이 [사용 중지] → 사유 칸이 오류 표시 · 포커스되고 토스트 ‘사유를 입력하세요’ |
| BH-system-048 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · 사유 입력 후 [사용 중지] → 영역이 사용 중지되어 표에서 빠지고 새로고침 후 ‘‘<영역>’을(를) 사용 중지했습니다 — 아래 보관함 |
| BH-system-049 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · [삭제] 클릭 → 영역과 엔터티가 지워지고 새로고침 후 ‘‘<영역>’을(를) 삭제했습니다 · 감사 로그에 기록’ 알림 — 실패하면 ‘삭 |
| BH-system-050 | BH | P2 | T-P2-405 | 테스트 없음 | 사용 중지 · 삭제 창 · 결재가 진행 중인 영역에서 실행 → 경고 배너 ‘결재가 진행 중입니다 — 결재함에서 회수한 뒤 다시 하세요’ + ‘결재함 열기’ 링크, |
| BH-system-051 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 창 공통 · Esc 또는 [취소] → 창이 닫히고 포커스가 창을 연 ⋯ 버튼으로 돌아감 |
| BH-system-052 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 창 공통 · 주소 system.html?area=<id>&act=edit/move/off 열기(모델 트리 영역 메뉴에서 옴) → 해당 영역의 그 창이  |
| BH-system-053 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 보관함 · 이 시스템에 사용 중지한 영역이 없을 때 → ‘보관함’ 접이 영역이 숨겨짐 |
| BH-system-054 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · 사용 중지한 영역이 있을 때 → ‘보관함 <n> — 사용 중지한 업무 영역’ 아래에 영역 · 버전 · 사유 · 중지한 사람과 시각이 보이고 이름은 mo |
| BH-system-055 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · [다시 사용] 클릭 → 영역이 다시 사용 중이 되고 새로고침 후 ‘‘<영역>’을(를) 다시 씁니다’ 알림 — 같은 이름의 사용 중 영역이 있으면 토스트 |
| BH-system-056 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · Admin이 아닐 때 → [다시 사용] 버튼이 보이지 않음 |
| BH-system-057 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · [사용 중인 영역 모두 옮기기 · 복제] 클릭 → 창이 열리고 대상 시스템(가장 최근 등록 시스템 기본)과 처리 순서표(참조되는 영역 |
| BH-system-058 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 대상 시스템 바꾸기 → 처리 계획표가 다시 계산되고 확인 단계가 풀림(버튼 문구 ‘모두 처리’로 복귀) |
| BH-system-059 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 모든 영역이 건너뜀일 때 → [모두 처리] 비활성 |
| BH-system-060 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 옮길 시스템 담당자가 있을 때 → ‘담당 시스템도 함께 옮기기 — <이름들>에게 대상 시스템 담당을 더합니다’ 확인란(기본 켬)이 보 |
| BH-system-061 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · [모두 처리] 첫 클릭 → 바로 실행하지 않고 버튼이 ‘<n>개 처리 확인’으로 바뀌며 경고 ‘한 번 더 누르면 <n>개 영역을 <시 |
| BH-system-062 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 확인 버튼 두 번째 클릭 → 영역별로 옮기기/복제 실행(복제 원본은 확인란이 켜져 있으면 사용 중지), 서로 참조하던 영역은 새 영역 |
| BH-system-063 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 처리 결과 — 원래 시스템에 남은 영역이 없을 때 → 안내 배너에 ‘설정 › 시스템 › [시스템 정보]에서 이 시스템 사용 중지’ 링 |
| BH-system-064 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · 실행 후 창 닫기(Esc · [닫기]) → 페이지가 새로고침되어 표가 결과를 반영 |
| BH-system-065 | BH | P2 | T-P2-405 | 테스트 없음 | 모두 옮기기 · 복제 창 · [모두 처리] — 실행 시점에 Admin이 아닐 때 → 토스트 ‘Admin만 할 수 있습니다’ |
| BH-system-067 | BH | P2 | T-P2-405 | 테스트 없음 | 업무 영역 행 ⋯ 메뉴 · 이력(확정본 · 결재) 없는 영역에서 Admin이 [삭제(30일 보관)…] → 확인 창 — [되살리기]로 그대로 되돌릴 수 있고 <날짜 |
| BH-system-068 | BH | P2 | T-P2-405 | 테스트 없음 | 업무 영역 행 ⋯ 메뉴 · 모델러가 [Admin에게 삭제 요청…](이력 있으면 ‘사용 중지 요청’) → 요청 사유 창 → [요청 보내기] — Admin에게 알림. |
| BH-system-069 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · 삭제됨 행 · [되살리기] → 실행 직전 저장된 지금 계정 · 역할로 다시 판정(바뀌었으면 ‘권한이 바뀌었습니다…’) 후 영역을 그대로 되살리고 감사  |
| BH-system-070 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · 삭제됨 행 · [영구 삭제] → 두 번 확인(‘지금 영구 삭제하면 되돌릴 수 없습니다. 엔터티 n개…’ + 되돌릴 수 없음 확인 체크 — 없으면 ‘되돌 |
| BH-system-071 | BH | P2 | T-P2-405 | 테스트 없음 | 페이지 열기 · 삭제(30일 보관) 기간이 끝난 영역이 있을 때 → 누가 열든 자동 영구 삭제 — 감사 who ‘시스템’ · act ‘업무 영역 자동 영구 삭제’ |
| BH-system-072 | BH | P2 | T-P2-405 | 테스트 없음 | 보관함 · 삭제된 영역이 없을 때 → ‘삭제된 업무 영역이 없습니다’ / 둘 다 없으면 ‘보관함이 비어 있습니다’ · 안내 ‘삭제된 영역은 30일 동안 …’ |
| BH-system-073 | BH | P2 | T-P2-405 | 테스트 없음 | 시스템 홈 머리 · 지금 시스템이 삭제(30일 보관) · 사용 중지일 때 → 설정 권한자만 그대로 열림 — ‘삭제된 시스템(30일 보관)입니다 — 업무 영역을 열 |
| BH-system-074 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 · 버튼 ‘DB 카탈로그’ 클릭 → db-catalog.html?system=<지금 시스템>으로 이동. dbcat.view가 없으면 버튼이 보이지 않음 |
| BH-system-075 | BH | P5 | P5:DB 카탈로그 | 테스트 없음 | 머리 요약 · 시스템 홈 열기(dbcat.view 있음) → 요약에 ‘DB 카탈로그’ 칸 — 운영 원천 최신 판 기준 ‘일치율 n%(확정본) · DB 준수(전체  |
| BH-system-076 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 시스템 홈을 열 때 → ‘상태’ 열이 작성 상태와 결재 상태를 한 배지로: 작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중({단계} |
| BH-system-077 | BH | P2 | T-P2-405 | 단위 테스트만(E2E 없음) | 업무 영역 표 · 작성 상태 칩(전체 · 작업 전 · 작업 중 · 작업 완료 · 결재 전 · 검토 중 · 확정) 클릭 · 주소 ?ws= → 그 상태의 영역만 보이 |
| BH-term-wizard-001 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 · 주소 열기(?area=) → 경로에 현재 시스템 이름 · ‘영역 이름 · v버전’, 범위 배지 ‘테이블 N개 · 속성 M개’(참조 엔터티 제외). are |
| BH-term-wizard-002 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 · 동작 · ‘표준 맞추기로 돌아가기’ 클릭 → model.html?area=<영역>&then=std(모델 맥락이 있으면 &focus=)로 이동 — 모델이  |
| BH-term-wizard-003 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 모델 맥락 배너 · 주소 열기(?e=<엔터티>&a=<속성>) → 배너 ‘모델의 <엔터티.속성>에서 왔습니다 — ② 분석 결과에서 이 행을 표시합니다.’ + [모델 |
| BH-term-wizard-004 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 아래 배너 · 모델러가 아니거나 담당 시스템 밖일 때 → ‘분석만 가능 — 용어 등록·모델 반영은 모델러 역할만 할 수 있습니다’(담당 밖 모델러는 ‘내 담 |
| BH-term-wizard-005 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 아래 배너 · 작업 버전이 확정 결재 중이거나 확정본일 때 → ‘분석만 가능 — <문서> 확정 결재 중(또는 확정본)이라 모델을 고칠 수 없습니다. …’ ④ |
| BH-term-wizard-006 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 단계 표시줄 · 단계 버튼 클릭 → 5단계(대상 선택 · 분석 결과 · 단어 구성 · 용어 등록 · 모델 반영) 중 현재 단계 강조(aria-current=ste |
| BH-term-wizard-007 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 아래 고정 줄 · 단계가 바뀔 때 → [이전]은 ①에서 흐리게, [다음]은 ①에서 이름이 ‘분석’, ②~④에서 ‘다음’, ⑤에서 숨김. 이동하면 그 단계 제목으로 |
| BH-term-wizard-008 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 아래 고정 줄 · 안내 · 단계 · 선택이 바뀔 때 → ①에서는 ‘테이블 N개 선택 · [분석]을 누르면 결과를 계산합니다’, 그 뒤에는 ‘분석 N건 · 포함 M |
| BH-term-wizard-009 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 전체 · 단축키 Ctrl+Enter(맥 Cmd+Enter) → 다음 단계로 이동(①에서는 분석 실행). ⑤에서는 아무 일 없음, 창이 열려 있으면 무시 |
| BH-term-wizard-010 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 업무 영역 · 업무 영역 선택 변경 → term-wizard.html?area=<고른 영역>(from 유지)으로 다시 연다. 목록은 ‘영역 이름 |
| BH-term-wizard-011 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 테이블 목록 · 화면 열기 → 참조가 아닌 테이블마다 체크 · 이름 · 물리명 · ‘속성 N · 미준수 M’(미준수 = 공용 판정의 사전에 있음 |
| BH-term-wizard-012 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 테이블 목록 · ‘모두 선택’ / ‘모두 해제’ 클릭 → 모든 테이블 체크 / 해제, 선택 수와 아래 안내 갱신 |
| BH-term-wizard-013 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘테이블명(엔터티 용어)도 분석’ 체크 해제 후 분석 → 테이블명 행이 결과에서 빠진다(기본 체크). 테이블명 행은 엔터티 용어로 다루 |
| BH-term-wizard-014 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 분석 기준 · ‘물리명’ 선택 후 분석(?basis=p로도 미리 선택) → 현재 물리명을 단어 연결자로 나눠 약어 → 단어 역색인(사전 · 모델 |
| BH-term-wizard-015 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 대상 범위 · ‘미준수만’(기본) / ‘전체’(?range=all) 선택 후 분석 → 미준수만이면 표준 · 예외 · 비대상 항목은 빼되, 비대상 |
| BH-term-wizard-016 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘항목당 최대 결과 수’(3 · 5 · 10, 기본 5) 변경 → ③ 단어 구성에서 대안을 그 수만큼 보여 준다(선택한 대안이 범위 밖 |
| BH-term-wizard-017 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘우선순위’(긴 단어 우선 · 공통표준 우선 · 기관 우선) 변경 후 분석 → 점수 계산에서 긴 단어 우선은 조각 수 감점을 키우고,  |
| BH-term-wizard-018 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · 화면 열기 · ‘단어 연결자’ 입력 → 단어 연결자 기본값은 검수 기준의 단어 사이 기호. 최대 2자. 제안 물리명은 약어를 이 기호로 |
| BH-term-wizard-019 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘제외 문자’ 입력(띄어 써서 나열, ‘공백’ = 공백) → 논리명 기준 분석 전에 이름에서 그 문자를 지운다(기본 ‘공백 ( ) -  |
| BH-term-wizard-020 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘Suffix 목록’ 입력(한 줄에 ‘단어 = 접미’) → 테이블명 행에서 마지막 단어가 목록에 있으면 물리명 마지막 약어를 그 접미( |
| BH-term-wizard-021 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 옵션 · ‘표준 비대상 규칙’ 입력(한 줄에 패턴, * 와일드카드) → 물리명 또는 논리명이 패턴에 맞는 속성은 자동 ‘비대상’(근거 ‘비대상  |
| BH-term-wizard-022 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · 테이블을 하나도 고르지 않고 ‘분석’ 클릭 → 토스트 ‘분석할 테이블을 하나 이상 고르세요’, 단계 이동 없음 |
| BH-term-wizard-023 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · ‘분석’ 결과 항목이 0건일 때 → 미준수만이면 토스트 ‘선택한 테이블에 미준수 항목이 없습니다 — 대상 범위를 [전체]로 바꿔 다시 분석하세요 |
| BH-term-wizard-024 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ① 대상 선택 · ‘분석’ 클릭(결과 있음) → ② 분석 결과로 이동. 이미 분석한 적이 있으면 토스트 ‘조건이 바뀌어 다시 분석했습니다 — 단어 구성 선택은 새 |
| BH-term-wizard-025 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 판정 · 분석 · 대안 선택이 바뀔 때 → 상태 판정: 원래 비대상 → ‘비대상’, 예외 → ‘예외’, 모델이 표준 → ‘이미 표준’ · 용어  |
| BH-term-wizard-026 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 점수 · 근거 · 대안 계산 → 점수 = 100 − 미등록 조각 30(+글자당 4) − 1음절 15 − 승인 대기 8 − 사용 불가 25 − 새 |
| BH-term-wizard-027 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 도메인 추천 · 대안의 마지막 단어(분류어) → 모델이 이미 표준이면 현재 도메인, 이 영역 표준 속성에 같은 분류어 관례가 있으면 가장 많이  |
| BH-term-wizard-028 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 요약줄 · 표 · ②를 열 때 → 요약 ‘N분석 · 상태별 건수 · M포함’. 표에 상태 · 테이블(테이블명 행은 ‘· 테이블명’) · 현재 이 |
| BH-term-wizard-029 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 상태 칩 · 칩 클릭(전체 · 이미 표준 · 조합 가능 · 미등록 단어 포함 · 1음절 의심 · 비대상 · 예외) → 그 상태 행만 보인다(건수 |
| BH-term-wizard-030 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 포함 체크 · 행 체크 · 머리 체크 클릭 → 처리할 수 있는 행(조합 가능 · 미등록 · 1음절 의심 · 반영이 필요한 이미 표준 · 자동 비 |
| BH-term-wizard-031 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · ‘대안 N’ 클릭 → ③ 단어 구성으로 가서 그 항목을 고른 상태로 연다. 포함하지 않은 항목이면 목록 범위가 ‘전체’로 바뀐다 |
| BH-term-wizard-032 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ② 분석 결과 · 표 키보드 · 행에 초점이 있을 때 ↑↓ · Enter · Space → ↑↓ 이전/다음 행으로 초점, Enter는 ③ 단어 구성 열기, Spa |
| BH-term-wizard-033 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 목록 · ‘포함한 항목’ / ‘전체’ 클릭 → 목록이 포함한 항목만 / 모든 항목으로 바뀐다(눌림 표시). 각 항목에 ‘엔터티.이름’ · 상태  |
| BH-term-wizard-034 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 목록 · 항목 클릭 또는 ↑↓ → 그 항목이 선택 표시되고 오른쪽 상세가 바뀐다. 열려 있던 조각 편집은 닫힌다 |
| BH-term-wizard-035 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 상세 · 항목을 고를 때 → 제목 · 상태 배지 · 1음절 의심 배지 · ‘④·⑤에 포함’ 체크(처리 불가 항목은 흐리게), ‘현재 물리명 ·  |
| BH-term-wizard-036 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 상세 · ‘④·⑤에 포함’ 체크 변경 → 그 항목의 포함 여부가 바뀌어 목록 · ② · ④ · ⑤에 반영 |
| BH-term-wizard-037 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 분해 대안 · 대안 라디오 선택 → 각 대안에 조각 배지(출처별 색) · 용어 · 물리명 · 도메인(없으면 ‘도메인 미정’) · 근거 · 점수  |
| BH-term-wizard-038 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 단어 구성 · 선택한 분해 고치기 · 조각 배지 클릭 → 편집 상자가 열린다(다시 누르면 닫힘): ‘‘X’ — 사전에 없는 조각입니다 / 새 단어(약어 Y)  |
| BH-term-wizard-039 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 다른 단어로 바꾸기 · 칸을 비운 채 ‘바꾸기’ 클릭 → 아무 변경 없이 단어 칸으로 초점 |
| BH-term-wizard-040 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 다른 단어로 바꾸기 · 사전 · 공통표준에 없는 단어로 ‘바꾸기’ → 토스트(오류) ‘‘X’은/는 사전·공통표준에 없는 단어입니다 — 미등록 조 |
| BH-term-wizard-041 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 다른 단어로 바꾸기 · 아는 단어로 ‘바꾸기’(Enter도 같음, 단어 검색 목록 제공) → 그 조각을 바꾼 ‘직접 고침’ 대안이 맨 위에 생겨 |
| BH-term-wizard-042 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 새 단어 약어 · 미등록 조각을 열 때 → ‘새 단어 약어’ 칸에 후보 큐 · 유사 사례에서 가져온 제안 약어가 미리 채워짐(없으면 빈칸, 자리 |
| BH-term-wizard-043 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 새 단어로 지정 · 약어를 비우고 ‘새 단어로 지정’ → 토스트(오류) ‘약어를 입력하세요’, 약어 칸으로 초점 |
| BH-term-wizard-044 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 새 단어로 지정 · 검수 기준의 단어 약어 규칙(차단)에 걸리는 약어로 지정 → 토스트(오류)로 첫 위반 문구, 약어 칸으로 초점. 약어는 규칙 |
| BH-term-wizard-045 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 새 단어로 지정 · 올바른 약어로 ‘새 단어로 지정’(Enter도 같음) → 그 조각이 같은 모든 항목에서 ‘새 단어’로 다시 판정되고 토스트  |
| BH-term-wizard-046 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · 새 단어 · 새 단어 조각에서 ‘약어 바꾸기’ / ‘새 단어 지정 취소’ → 약어 바꾸기는 새 약어로 다시 반영. 지정 취소는 모든 항목에서 미 |
| BH-term-wizard-047 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ③ 조각 편집 · ‘닫기’ 클릭 또는 Esc → 편집 상자가 닫히고 초점이 그 조각 배지로 돌아간다 |
| BH-term-wizard-048 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 요약 · 목록 · ④를 열 때 → 포함한 항목의 선택 분해로 계산: 새 단어(새 단어 지정한 조각) · 새 용어(테이블명은 ‘엔터티 용어’) · |
| BH-term-wizard-049 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 목록 · 항목 체크 · 머리 체크 → 신청 중인 항목은 흐리게 · 체크 불가. 바구니 · 후보 큐에 이미 있는 항목은 기본 해제, 나머지는 기본 |
| BH-term-wizard-050 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 등록할 단어 · 용어가 없을 때 → ‘등록할 단어·용어가 없습니다’ + (사전에 있으면 ‘포함한 항목의 용어 N개는 이미 사전에 있습니다.’)  |
| BH-term-wizard-051 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 버튼 · 미등록 단어만 골랐을 때 → [바구니에 담기] · [바로 신청] 흐리게, ‘미등록 단어는 바구니·신청 대신 후보 큐로 보냅니다’ 표시. |
| BH-term-wizard-052 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 버튼 · 조회 전용일 때 — 모델러 역할이 없음 / 담당 밖 모델러 · 잠긴 버전 → 모델러 역할이 없으면 [바구니에 담기] · [후보 큐로]  |
| BH-term-wizard-053 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · ‘바구니에 담기’ 클릭 → 고른 단어 · 용어(미등록 단어 제외)를 사전 바구니에 담고 체크 해제, 상태 ‘바구니에 있음’. 토스트 ‘바구니에  |
| BH-term-wizard-054 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · ‘후보 큐로’ 클릭 → 고른 항목을 쓰는 곳(영역 · 엔터티 · 속성)마다 후보 큐에 등록하고 체크 해제. 토스트 ‘후보 큐에 N건(발생 위치  |
| BH-term-wizard-055 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · ‘바로 신청’ 클릭 → ‘바로 신청 (N건)’ 창: 새 단어 → 용어 순으로 정렬한 ‘구분 이름’ 배지, 미등록 단어가 섞여 있으면 ‘미등록 단 |
| BH-term-wizard-056 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 바로 신청 창 · 신청 사유가 비어 있을 때 → [신청] 흐리게 + ‘사유를 입력해야 합니다’ |
| BH-term-wizard-057 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 바로 신청 창 · dict.request 권한 없이 ‘신청’ 클릭 → 토스트(오류) ‘사전 신청 권한이 없습니다 — [후보 큐로]를 쓰세요’, 문서 만들지 않음 |
| BH-term-wizard-058 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 바로 신청 창 · 사전 신청 검사(사전 화면과 같은 제출 검사)에 걸릴 때 → 창이 닫히고 토스트(오류) ‘검사에서 N건이 막힙니다 — <이름>: <문제> · … |
| BH-term-wizard-059 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 바로 신청 창 · 진행 중인 신청과 같은 항목이 있을 때 → 창이 닫히고 토스트 ‘이미 진행 중인 신청과 겹칩니다 — <목록>. 그 항목은 선택에서 빼고 다시 신 |
| BH-term-wizard-060 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 바로 신청 창 · ‘신청’ 클릭(통과) → 사전 결재 문서 1건(‘용어 자동분석 신청 N건 (영역)’)을 만들고 창 닫힘. 토스트 ‘결재 문서를 만들었습니다 —  |
| BH-term-wizard-061 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ 용어 등록 · 안내 · ‘표준 사전’ / ‘후보 큐’ 링크 클릭 → dictionary.html?basket=1&ret=… / candidates.html?r |
| BH-term-wizard-062 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 목록 · ⑤를 열 때 → 포함한 항목 중 모델이 바뀌는 행만: 테이블 · 논리명 · 물리명 · 타입(현재 취소선 / 바뀜 굵게) · 반영 뒤 상 |
| BH-term-wizard-063 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 목록 · ⑤를 처음 열 때 → ‘이름만 맞춤’(미등록 · 신청 전) 행은 기본 체크 해제, 나머지는 체크. 체크 안 한 행은 흐리게. 요약 ‘N |
| BH-term-wizard-064 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 반영할 변경이 없을 때 → ‘반영할 변경이 없습니다 — 포함한 항목이 이미 모델과 같습니다. ②에서 포함할 항목을 고르세요.’, [모델에 반영] |
| BH-term-wizard-065 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 물리명이 바뀌는 행을 체크했을 때 → 안내 ‘물리명이 바뀌는 행은 다음 DDL 출력에서 변경분(ALTER)으로 나갑니다’ |
| BH-term-wizard-066 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 행 체크 · 머리 체크(‘모두 반영’) 변경 → 체크 상태 · 요약 · 버튼 상태 갱신. 아무것도 체크하지 않으면 [모델에 반영] 흐리게, 조회 |
| BH-term-wizard-067 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · ‘모델에 반영’ 클릭 순간 버전이 잠겼거나 작업 버전이 바뀌었거나 권한이 없어졌을 때 → 토스트(오류) ‘지금은 반영할 수 없습니다 — <문서> |
| BH-term-wizard-068 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · ‘모델에 반영’ 클릭(통과) → 완료 상자 ‘모델 반영을 준비했습니다’ + ‘N반영(표준 a · 이름만 b) · N신청 중 · N비대상 제외 · |
| BH-term-wizard-069 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ④ · ⑤ 처리 버튼 · 다른 탭에서 로그인 사용자가 바뀐 뒤 처리 → 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>) — 새로고침한 뒤 다시 처리하세 |
| BH-term-wizard-070 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 전체 · 이어서 하기 · 분석 뒤 입력 · 클릭 · 화면 떠나기 → 사용자 · 영역별로 옵션 · 새 단어 · 포함 · 대안 선택 · ④/⑤ 선택 · 필터 · 단계 |
| BH-term-wizard-071 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 배너 · 저장한 분석이 있는 채로 다시 열 때 → 배너 ‘분석을 이어서 할까요? <시각>에 저장한 분석이 있습니다 — <단계> 단계 · 포함 N건 · |
| BH-term-wizard-072 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 배너 · ‘이어서’ 클릭(또는 주소 &resume=1) → 저장한 옵션 · 선택을 되살리고 저장한 단계(②~⑤)로 이동, 토스트 ‘<시각>에 저장한  |
| BH-term-wizard-073 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 · 저장 뒤 작업 버전이 바뀐 상태에서 이어서 → 옵션 · 새 단어만 되살리고 ①에 머문다. 토스트 ‘작업 버전이 vX에서 vY로 바뀌어 입력 옵션과 |
| BH-term-wizard-074 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 · 이어서 열었는데 다시 분석한 항목이 0건일 때 → 저장 분석을 지우고 ①로. 토스트 ‘저장한 분석의 항목이 모두 정리돼 이어서 할 것이 없습니다  |
| BH-term-wizard-075 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 배너 · ‘새로 분석’ 클릭 → 배너가 닫히고 저장한 분석 삭제. 토스트 ‘저장한 분석을 지웠습니다 — 대상을 고르고 [분석]을 누르세요’, ① 제목 |
| BH-term-wizard-076 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 주소 · 주소 열기(&auto=1, 저장한 분석 없음) → 열자마자 ①의 기본 조건으로 분석해 ②로 이동 |
| BH-term-wizard-077 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 머리 아래 · 진행 띠 · 화면 열기 — 가져오기로 만들었거나 아직 확정한 적 없는 영역(목업은 ?flow=1) → 공용 ‘처음 표준화’ 띠, ③ 남은 용어가 지 |
| BH-term-wizard-078 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 넘겨받은 행 띠 · ② 분석 결과 · 표준 맞추기에서 넘어올 때(?ents=&rows=&auto=1) → 띠 ‘표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 |
| BH-term-wizard-079 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 이어서 하기 배너 · 표준 맞추기에서 행을 넘겨받았는데 저장한 분석도 있을 때 → 배너 ‘표준 맞추기에서 새로 넘긴 N건이 있습니다. <시각>에 저장한 분석도 있 |
| BH-term-wizard-080 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 진행 띠 · ④ 바로 신청 뒤 · ⑤ 모델 반영 준비 뒤 → 띠를 다시 그리고 그 아래 한 줄 — 신청 뒤 ‘용어 신청 <문서>(N건)을 만들었습니다 — ⑤에서  |
| BH-term-wizard-081 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 화면 전체 · 열람 제한 · 작업 버전이 결재 중이고 그 제출본을 볼 수 없는 사용자가 열 때(areaView) → 분석 대상 없이 띠 ‘vN은 결재 중이라 신청 |
| BH-term-wizard-082 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | ⑤ 모델 반영 · 목록 · 행 체크 · 모두 선택 · 분석 저장 후 다시 열기 → 선택 · 저장 키는 행 종류 + id(E:엔터티id / A:엔터티id.속성).  |
| BH-term-wizard-083 | BH | P4 | P3:용어 자동분석 · 공통표준 새 판, P4:위임 · 조회 범위 · 감리 | 테스트 없음 | 이어서 하기 · 예전 분석 · 형식 표시가 없는(예전 저장 방식 ‘엔터티.속성’ 키) 분석을 [이어서]로 열 때 — 새로 저장하는 분석에는 keyVer 2가 붙는 |
| BH-term-wizard-084 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 분석 결과 · 분석한 뒤 다른 사람이 대상 속성을 저장했을 때(필드 단위 비교) → 배너 ‘분석한 뒤에 바뀐 대상 n건 — 재검토’ — 해당 행은 ‘그사이 바뀜’ |
| BH-term-wizard-085 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 모델에 반영 · [모델에 반영]을 누르는 순간 또 바뀐 대상이 있을 때 → 반영하지 않고 ‘반영하기 직전에 다시 보니 분석한 뒤에 바뀐 대상 n건이 있습니다 —  |
| BH-term-wizard-086 | BH | P3 | P3:용어 자동분석 · 공통표준 새 판 | 테스트 없음 | 반영 결과 · [모델에 반영] 성공 → ‘용어 자동분석 반영 직전 · n건’ 시점을 남기고 ‘… · 반영 직전 시점을 작업본 기록에 남겼습니다’, 결과 숫자(반영 |
| BH-uploads-001 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 머리 · 버튼 ‘사전 엑셀 일괄’ 클릭 → excel-import.html 로 이동 |
| BH-uploads-002 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 · 화면 열기 → 볼 수 있는 업로드 묶음만 최근 업로드 순으로 표시 — 내가 올린 묶음 + excel.viewall이면 다른 사람 묶음까지 |
| BH-uploads-003 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 · excel.viewall 없는 사용자(모델러)가 열기 → 다른 사람이 올린 묶음은 목록에 보이지 않음 |
| BH-uploads-004 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 도구 줄 · 검색 · 검색창에 입력(파일명 · 업로드 번호 · 신청번호) → 즉시 걸러지고 선택이 풀리며 주소 q= 가 갱신됨 |
| BH-uploads-005 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 도구 줄 · 검색 · 검색창에서 Esc / ↓ → Esc: 검색어가 있으면 지우고 다시 그림. ↓: 첫 행으로 포커스 이동 |
| BH-uploads-006 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 도구 줄 · 상태 칩 · 칩(전체 · 임시 저장 · 신청됨 · 반영됨 · 반려·회수 · 취소) 클릭 → 그 상태의 묶음만 보이고 선택이 풀리며 주소 f= 갱신.  |
| BH-uploads-007 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 머리 · 필터 · 검색 상태(자동) → ‘n건’ 또는 ‘{전체}건 중 n건’ · 최근 업로드 순, 걸린 필터 칩 ‘상태: …’ · ‘검색: …’과 [모두 지 |
| BH-uploads-008 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 머리 · 필터 칩의 × 또는 [모두 지우기] 클릭 → 그 필터(또는 모두)가 풀리고 선택이 해제되며 검색창에 포커스 |
| BH-uploads-009 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 행 · 목록 표시(자동) → 업로드 번호 · 시각 · 파일 · 종류 · 올린 사람 · 기준본 · 행 수 · 결과(‘신규 n · 변경 n · 후보 n · 동일 |
| BH-uploads-010 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 행 · 보류 행이 남은 묶음(자동) → 상태 옆 배지 ‘보류 n 남음’(툴팁 ‘앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청’) |
| BH-uploads-011 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 행 · 임시 저장 · 보완 묶음이 검증 뒤 검수 기준 · 사전이 바뀜(자동) → 배지 ‘재검증 필요’(툴팁 ‘검증 뒤 검수 기준·사전이 바뀜’) |
| BH-uploads-012 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 행 · 상세 패널 · 연결 신청 링크 클릭 → approvals.html?doc={신청번호} 로 이동 |
| BH-uploads-013 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 행 · 행 클릭 · Enter → 그 행이 선택되고 오른쪽 상세 패널이 열리며 주소 sel= 갱신. 처음 열 때 자동 선택 없음 |
| BH-uploads-014 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 · 필터 · 검색으로 결과가 비었을 때 → ‘필터에 맞는 업로드가 없습니다’ + [모두 지우기] |
| BH-uploads-015 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 목록 · 볼 수 있는 업로드가 하나도 없을 때 → ‘아직 업로드가 없습니다’ · ‘사전에서 편집용 엑셀을 내려받아 고친 뒤 올리면 여기에 묶음으로 남습니다.’ + |
| BH-uploads-016 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 주소 ?b={ID} 또는 ?sel={ID} 로 열기 → 그 묶음의 상세 패널이 열린 채 시작(b= 는 예전 주소 별칭) |
| BH-uploads-017 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 없는 업로드 ID로 열기 → 경고 배너 ‘{ID} 업로드를 찾을 수 없습니다.’ |
| BH-uploads-018 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 볼 권한 없는 다른 사람의 묶음 ID로 열기 → 내용 없이 ‘다른 사람이 올린 업로드입니다 — 올린 사람과 DA만 볼 수 있습니다.’ |
| BH-uploads-019 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 머리 · 묶음 선택 → 업로드 번호 · 종류 배지 · 파일명 · ‘{올린 사람} · {시각} · 기준본 {ID}’ |
| BH-uploads-020 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 머리 · 닫기(×, ‘상세 닫기 — 묶음은 그대로’) 클릭 → 패널이 닫히고 선택 해제(주소 sel 제거), 포커스는 그 행으로 돌아감 |
| BH-uploads-021 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 검증·비교 결과 · 묶음 선택 → 신규 · 변경 · 동일 · 동일 내용 대기 · 다른 내용 대기(보류) · 버전 충돌 · 후보 선택 · 선행 승인( |
| BH-uploads-022 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 신청한 묶음 선택 → ‘신청한 내용’ — ‘신규 n · 변경 n · 후보 n · 사용 중지 n — 보류 n · 제외 n’ |
| BH-uploads-023 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 연결 신청 · 묶음 선택 → 연결 신청마다 신청번호 링크 · 단계 배지 · 건수. 없으면 ‘아직 신청하지 않았습니다’ |
| BH-uploads-024 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 재검증 필요 묶음 선택 → 경고 배너 ‘검증 뒤 검수 기준 또는 사전이 바뀌었습니다 — [이어서 작업]에서 다시 검증해야 신청할 수 있습니다. 화면 |
| BH-uploads-025 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 반려·회수된 묶음 선택 → 경고 배너 ‘반려·회수됐습니다. 이어서 보정한 뒤 다시 신청하면 새 신청번호가 만들어지고 이 묶음에 연결됩니다.’ |
| BH-uploads-026 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 · 보류 행이 있고 아직 이어지지 않은 신청 묶음 선택 → 배너 ‘보류 n행 — 앞선 신청이 끝나면 다시 검증해 새 업로드 묶음으로 이어서 신 |
| BH-uploads-027 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 · 버튼 ‘보류 행 다시 검증’ 클릭 — 진행할 수 있는 행이 있음 → 보류 행을 지금 상태로 다시 판정해 새 임시 저장 묶음 ‘{파일} (보 |
| BH-uploads-028 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 · [보류 행 다시 검증] — 모든 보류 행이 아직 대기 → 새 묶음을 만들지 않고 토스트 ‘보류 n행 모두 아직 앞선 신청이 진행 중입니다  |
| BH-uploads-029 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 · [보류 행 다시 검증] — 다시 검증할 행 상세가 없음 → 토스트 ‘이 묶음에는 다시 검증할 보류 행이 없습니다(목업 시드는 행 상세가 없 |
| BH-uploads-030 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 · 다른 탭에서 사용자가 바뀐 뒤 [보류 행 다시 검증] → 처리하지 않고 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 {이름}) — 새로 |
| BH-uploads-031 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 보류 행이 이어진 묶음 · 이어받은 묶음 선택 → ‘보류 행은 {ID}로 이어졌습니다.’ 또는 ‘원 묶음 {ID}의 보류 행입니다.’ — 링크는 u |
| BH-uploads-032 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 반영본 재업로드로 왕복 완료가 기록된 묶음 선택 → ‘왕복 완료 — 반영본 재업로드 n행 모두 동일 ({시각})’ |
| BH-uploads-033 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘이어서 작업’ 클릭 → excel-import.html?resume={ID} 로 이동. 내가 올린 임시 저장 · 보완 묶음에만 보임 |
| BH-uploads-034 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘원본’ 클릭 → 올린 원본 파일 내려받기 — 열람 기록이 감사 로그에 남음. 목업은 토스트 ‘원본_{파일} — 내려받기 시연(목업) |
| BH-uploads-035 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 하단 · 버튼 ‘보정본’ 클릭(검증 결과가 있는 묶음만 보임) → ‘보정본_{ID}.xlsx’ 내려받기 — 화면에서 고친 값 + ‘변경점’ 시트.  |
| BH-uploads-036 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 하단 · 반영됨 묶음에서 버튼 ‘반영본’ 클릭 → ‘반영본_{ID}.xlsx’ 내려받기 — 반영 시점의 새 버전·ID. 이어서 작업이 없으면 주 버 |
| BH-uploads-037 | BH | P3 | P3:사전 엑셀 일괄 | 테스트 없음 | 상세 패널 · 하단 · 반영됨 묶음에서 버튼 ‘반영본 다시 올려 확인’ 클릭 → excel-import.html?verify={ID} 로 이동 |
