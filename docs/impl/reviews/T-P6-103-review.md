# T-P6-103 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 8b3c843c..f71541b1)

치명 0 · 높음 3 · 중간 4 · 낮음 1

T-P6-103 1차 리뷰 · `Jake0415/t-p6-103` · `8b3c843c..f71541b1`

**[TP6103-01] 높음 · [idempotency.ts:195](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/idempotency.ts:195)**  
F-352의 하트비트 보호가 실제 만료 정리 경로에 적용되지 않습니다. `IdempotencySweeper`는 `staleMs` 없이 호출하므로 TTL이 지나면 하트비트가 살아 있는 `processing` 행도 지웁니다. 다음 요청은 같은 키로 업무를 다시 실행할 수 있습니다. 기본 호출에서는 완료 행만 정리하고, 처리 중 행을 정리하는 호출에는 차지 판정과 같은 `staleMs`를 적용하세요. 작업자 보고에 적힌 201 연계를 포함해 실제 sweeper 경로를 검증해야 합니다. [현재 sweeper 호출](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/common/idempotency.sweeper.ts:40)

**[TP6103-02] 높음 · [0045-notes.md:31](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/rollback/0045-notes.md:31)**  
F-1657 복원 절차가 `applied_seq` 고유 인덱스에 걸릴 수 있습니다. 0045를 재적용하면 이미 반영된 모든 항목에 순번을 다시 채웁니다. 그 상태에서 보존 순번을 덮으면 다른 행이 같은 순번을 점유해 `23505`로 실패할 수 있습니다. 문서에서 `NULL`이라고 설명한 롤백 기간 중 반영 행에도 재적용 시 순번이 생깁니다. 쓰기를 통제한 트랜잭션에서 재적용으로 채워진 순번을 먼저 비우고, 보존값을 복원한 뒤 시퀀스 위치를 맞추세요. 순번이 서로 뒤바뀐 사례로 검증이 필요합니다. [0045 기존 행 순번 채우기](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0045_p5_402_w2.sql:18)

**[TP6103-03] 높음 · [ddl.ts:643](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:643)**  
F-410과 달리 MySQL에서는 타입이나 컬럼 주석을 함께 바꾸면 `MODIFY COLUMN`이 새 `nn`·`pk` 값으로 정의를 다시 만들어 NULL 허용 여부까지 바꿉니다. 같은 출력에 해당 변경을 ALTER에 넣지 않았다는 확인 주석도 붙을 수 있습니다. 기존 컬럼의 전체 정의를 다시 쓸 때 비교본의 NULL 허용 여부를 유지하고, 타입 변경과 NULL 허용 여부 변경이 동시에 있는 MySQL 사례를 추가하세요. [DDL 목업의 ALTER 범위](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/docs/ux/mockups/ddl.html:270)

**[TP6103-04] 중간 · [ddl.ts:713](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:713)**  
새 테이블의 FK 확인 주석이 다대다 관계와 컬럼 매핑이 빠진 관계까지 셉니다. 해당 관계는 CREATE에서도 FK 문장을 만들 수 없어 주석의 안내를 따를 수 없습니다. CREATE와 같은 `fkOf` 판정으로 실제 생략된 FK만 세고, 매핑 누락은 별도로 표시하세요. [CREATE의 FK 판정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:726)

**[TP6103-05] 중간 · [ddl.ts:658](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/rules/src/ddl.ts:658)**  
PK·UK 구성 비교에 물리명을 사용해, 키 구성은 그대로인 컬럼 이름 변경에도 운영 DB에서 키를 직접 바꾸라는 주석이 나옵니다. 이미 생성한 컬럼 이름 변경을 비교에 반영하거나 짝지은 컬럼 ID로 키 구성을 비교하세요. 이름만 바뀐 PK·UK 사례를 확인하면 됩니다.

**[TP6103-06] 중간 · [upgrade-checks.ts:98](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/upgrade-checks.ts:98)**  
0010 되돌림을 점검할 때 `ROLLBACK_PRECHECKS` 전체를 넘기면, 0045를 이미 되돌린 DB에서 후속 점검이 `excl_types`나 `applied_seq`를 조회하다 실패합니다. 테이블은 남아 있으므로 현재의 존재 검사로는 건너뛸 수 없습니다. 문서에 대상 마이그레이션으로 필터링한 호출을 명시하고, 0010 시험에 새 이력과 할당 행을 실제로 넣어 건수를 단언하세요. 현재 통합 시험은 두 건수를 검증하지 않습니다. [되돌림 통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/test/integration/p6-103-hygiene.integration.ts:150)

**[TP6103-07] 중간 · [upgrade-checks.ts:34](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/src/upgrade-checks.ts:34)**  
F-562 안내대로 `reason`을 비우면 0014 제약은 통과하지만, 투영 테이블을 직접 갱신해도 `judge_dirty`에 재판정 요청이 생기지 않습니다. 최신 상태로 표시된 투영에 사유가 빈 채로 남을 수 있습니다. 위반 행이 속한 영역·버전을 기록하고 0014 적용 뒤 해당 투영을 재구축하는 절차를 명시하세요. [판정 갱신 트리거](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/migrations/0013_judge_projection.sql:209)

**[TP6103-08] 낮음 · [x509.mjs:93](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/infra/dev/mock-idp/x509.mjs:93)**  
새 `serial` 옵션에 빈 버퍼를 넘기면 양수 보정이 적용되지 않아 일련번호 `0`인 인증서가 생성됩니다. 빈 버퍼를 거부하거나 `1`로 정규화하세요. Node에서 빈 버퍼와 정상 DER 경계값을 직접 확인했습니다.

0049의 토픽 제약은 기존 허용값을 모두 유지하면서 `ops.alert`를 추가합니다. 마이그레이션과 `10-roles.sql`의 worker 권한 문장이 일치하고, 지정된 열·테이블·시퀀스 권한을 확인했습니다. F-380 시험은 중간 실패 뒤 롤백과 재실행 시 저널 1회 기록을 단언합니다. F-1671의 8배 미만 기준도 유지됩니다. `git diff --check`는 통과했습니다. DB 통합 시험과 전체 테스트 스위트는 이 리뷰에서 재실행하지 않았으며 파일 변경은 없습니다.

### 조정자 판정(2026-12-18)
- 막는 실패: TP6103-01 · 02 · 03(높음 3) → 수정 1(T-P6-103-fix1.md, opus-5-5 medium).
  - 01은 packages/db 쪽 기본 동작(staleMs 없으면 완료 행만 정리)을 103이 고치고, sweeper가 staleMs를 넘기는 부분은 201 할 일(이미 전달) — 103 · 201 함께 병합.
- 후속: TP6103-04 → F-1824, 05 → F-1825, 06 → F-1826, 07 → F-1827, 08 → F-1828.

## 재리뷰 1 (gpt-6.2-sol · medium, f71541b1..f5387a6f)

치명 1 · 높음 0 · 중간 0 · 낮음 0

**[TP6103-RR1-01] 치명 · [0045-notes.md:20](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/rollback/0045-notes.md:20)**  
0045 되돌림 SQL은 `appr.doc_items`만 잠근 뒤 `catalog.system_columns.excl_types`를 복사합니다. 복사 이후 열을 삭제하기 전에 시스템 컬럼 설정 저장이 커밋되면, 방금 저장한 값은 보존표에 없고 원본 열과 함께 사라집니다. 재적용 후 복원에서도 설정 쓰기가 열 재생성과 보존값 복원 사이에 들어오면 최신 값을 덮어쓸 수 있습니다. F-1657의 값 보존과 수정 지시서의 쓰기 통제를 충족하려면 보존 전에 `catalog.system_columns`에도 쓰기를 차단하는 잠금을 잡고, 재적용 직전부터 복원 커밋까지는 결재 반영과 시스템 컬럼 설정 쓰기를 모두 중지하도록 절차를 명시해야 합니다. [시스템 컬럼 설정 저장](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/apps/api/src/catalog/system-life.service.ts:360)

- **TP6103-01 해결.** `staleMs`를 생략하면 만료된 `done` 행만 삭제합니다. 임계값을 넘기면 만료된 `processing` 행 중 차지 판정과 같은 하트비트 기준을 충족한 행도 삭제합니다. 기존 운영 호출처인 sweeper의 인자 전달은 T-P6-201 범위입니다.
- **TP6103-02 미해결.** 재적용 순번을 비운 뒤 보존값을 복원하고, 되돌림 기간에 추가된 행은 `NULL`로 남기며, 시퀀스 위치를 맞추는 순서를 확인했습니다. 0045가 마지막 적용 항목이라는 전제에서 기록 삭제는 저널의 0045 타임스탬프만 대상으로 합니다. 통합 시험은 문서의 두 SQL 블록을 그대로 읽어 실행합니다. 시스템 컬럼 쓰기 통제가 남아 있습니다.
- **TP6103-03 해결.** MySQL `MODIFY COLUMN`은 비교본의 `nn`과 `pk`로 NULL 허용 여부를 결정합니다. 타입 변경과 NULL 허용 여부 변경이 겹치는 양방향 사례, 주석 변경, PK 편입 사례의 단언을 확인했습니다.

`f71541b1..f5387a6f`의 `git diff --check`는 통과했습니다. 단위·통합 시험은 재실행하지 않았습니다.

### 조정자 판정(2026-12-18)
- TP6103-01 · 03 해결. TP6103-02는 시스템 컬럼 쓰기 통제가 남음(RR1-01 치명 — 02의 미해결분) → 수정 2(T-P6-103-fix2.md, opus-5-5 medium, 문서 SQL 잠금 + 시험).

## 재리뷰 2 (gpt-6.2-sol · medium, f5387a6f..e3a59e61)

치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과

**TP6103-RR1-01 해결.** `f5387a6f`와 `e3a59e61` 사이의 변경분을 검토했습니다. 되돌림과 복원 SQL 모두 데이터를 변경하기 전에 `appr.doc_items` → `catalog.system_columns` 순서로 `EXCLUSIVE` 잠금을 획득합니다. 절차서에는 0045 재적용 직전부터 복원 트랜잭션 커밋까지 API와 워커를 중지하도록 명시돼 있습니다. [되돌림 SQL](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/rollback/0045-notes.md:24) · [중지 절차 및 복원 SQL](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/rollback/0045-notes.md:43)

통합 시험은 문서의 두 SQL 블록을 그대로 사용하며, 각각 잠금 중 별도 앱 연결의 `UPDATE`가 `55P03`으로 실패하고 커밋 후 설정값이 보존·복원되는지 확인합니다. [통합 시험](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-107/packages/db/test/integration/p6-103-hygiene.integration.ts:202)

`git diff --check`는 통과했습니다. 통합 시험은 재실행하지 않았으며, 작업자 보고는 7건 통과, 실패·건너뜀 0건입니다.

### 조정자 판정(2026-12-18)
- 통과. 단독 병합하지 않고 201 수정 1에서 201 브랜치로 합쳐(ops.alert 토픽 · sweeper staleMs 켬) 함께 병합.
