치명 0 · 높음 2 · 중간 1 · 낮음 0

T-P2-G6F19 재리뷰 1 · `4e6542c3` · 결과 `failed`

| 이전 지적 | 판정 | 근거 |
|---|---|---|
| 01 | 고쳐짐 | `approvals.service.ts:200–204,355–363,392`. 재생 전과 생성 트랜잭션에서 같은 검사로 영역의 존재·사용 상태와 `model.view`를 확인합니다. 트랜잭션 안에서는 영역 행을 잠급니다. 형식이 잘못된 본문은 저장된 성공 응답과 지문이 일치할 수 없으며, 새 요청이면 처리기 파서가 400을 반환합니다. |
| 02 | 고쳐짐 | `std-est.ts:65`. 이름 목록 전체를 `ANY`의 `text[]` 매개변수 하나로 넘깁니다. |
| 03 | 안 고쳐짐 | `std-align.service.ts:158–161`. 이름·종류·반려 상태 검사는 추가됐으나, 시스템 DBMS에 따라 유효한 속성 연결을 누락합니다. |
| 04 | 고쳐짐 | `rules/src/std-align.ts:121,162–168`, `collab/src/batch/kinds/bulk.ts:89,144–148`. 승인 완료 엔터티의 `reqDoc`이 지워집니다. 유효한 진행 중 연결은 `T-WAIT`에서 `apply_term`이 거절돼 유지됩니다. 다른 bulk 처리의 쓰기 필드에는 변화가 없습니다. |
| 06 | 고쳐짐 | `std-est.ts:23,59–61`. `blocking > 0`이면 반영 가능한 테이블이 있어도 `cols`는 0입니다. |

**[TPG6F19-R1-01] 높음(회귀) · `apps/api/src/std-align/std-align.service.ts:160`**  
문제 — 연결 재판정에 시스템 DBMS를 전달하지 않아 Oracle 기본값을 씁니다. PostgreSQL에서 컬럼 물리명이 `ROWID`인 속성은 유효한 진행 중 신청이 있으면 투영에서 `T-WAIT`이지만, 목록 재판정에서는 Oracle 예약어 검사로 `P-RULE`이 되어 문서 링크가 빠집니다.  
근거 — D-057 §2 연결 판정, F-740/BH-standardize-015, `apps/worker/src/judge/context.ts:163`, `packages/rules/src/std-judge.ts:144`.  
제안 — 투영과 같은 시스템 DBMS를 `liveLinks`에 전달하고 비Oracle 속성 연결을 회귀 시험으로 확인합니다.

**[TPG6F19-R1-02] 높음(회귀) · `packages/domain/src/std-align.ts:195`**  
문제 — `doc`이 `was` 필수 키가 되면서 배포 전에 성공한 엔터티 용어 적용을 같은 키와 본문으로 재시도하면, 기존 결과를 조회하기 전에 `400 VALIDATION_REQUIRED_INPUT`이 반환됩니다.  
근거 — `std-align.service.ts:250–257`의 검증 순서와 `std-align-contract.ts:1816`의 같은 키 재시도 계약.  
제안 — 커밋된 요청은 기존 지문으로 재생할 수 있게 하고, 새 쓰기에는 `doc` 비교를 유지합니다.

**[TPG6F19-R1-03] 중간(참고) · `apps/api/src/std-align/std-align.service.ts:158–160`**  
문제 — 연결 후보가 한 건만 있어도 전체 `extra`에서 문서·용어 ID를 모으고 사전과 열린 신청까지 다시 조회합니다. 판정에는 선택된 엔터티의 모든 속성이 들어갑니다.  
제안 — 신청 연결 확인에 필요한 문서만 읽도록 조회를 좁힙니다.

지정 커밋을 정적으로 검토했습니다. 시험은 실행하지 않았습니다.