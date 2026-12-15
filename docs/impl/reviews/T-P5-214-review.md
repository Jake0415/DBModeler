# T-P5-214 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 d4074f01)

치명 0 · 높음 1 · 중간 2 · 낮음 1

- **[TP5214-01] 높음 · `apps/collab/src/batch/kinds/import-dbcat.ts:18`** — 판 ID가 `CAT-HR-OP-1`이면 시점 이름을 `DB 카탈로그 가져오기 전 — DB 카탈로그 CAT-HR-OP-1`로 저장합니다. D-168 §2에는 이 형식이 적혀 있지만, 이번 리뷰 지시와 T-P5-214 지시서 항목 1은 `DB 카탈로그 가져오기 전 — <판>`을 지정합니다. 시점 이름에 판 ID를 직접 쓰고, 통합 시험에서 전체 문자열을 단언하세요.
- **[TP5214-02] 중간 · `apps/collab/src/batch/run.ts:110`** — F-1668의 조회 기한을 타이머에만 맡깁니다. 조회 완료가 타이머 콜백보다 먼저 처리되면 이미 기한이 지났어도 다음 원본 조회를 시작하거나 성공으로 반환할 수 있습니다. 각 조회가 끝날 때와 결과를 반환하기 직전에 남은 기한과 종료 신호를 다시 확인하세요.
- **[TP5214-03] 중간 · `apps/api/test/integration/p5-209-dbcat-c3.test.ts:158`** — F-1662 시험은 300ms 안에 API가 묶음 행 잠금 대기에 들어간다고 가정합니다. CI에서 순서가 뒤바뀌면 PostgreSQL이 가짜 collab 쪽 트랜잭션을 교착 희생으로 고를 수 있습니다. API의 잠금 대기를 확인한 뒤 교착을 유도하세요.
- **[TP5214-04] 낮음 · `packages/api-client/contract/fragments/dbcat.openapi.json:6`** — F-1664로 operationId를 바꿨지만 계약 조각의 설명과 `ModelImport.kind` 설명은 여전히 `dbcatImport`를 참조합니다. 문서 참조도 `dbcatImportSnapshot`으로 맞추세요.

`main...d4074f01`을 정적으로 검토했습니다. `git diff --check`를 통과했고, model-w2의 8개 operation에서 성공 응답 헤더 스키마가 일치하는 것을 확인했습니다. 테스트는 재실행하지 않았으며, 세션에서 정확한 모델과 effort는 확인할 수 없었습니다.
### 조정자 판정
- TP5214-01(높음) **기각**: C3 계약(12-c3-contract.md) · D-168 §2가 정한 시점 이름이 'DB 카탈로그 가져오기 전 — DB 카탈로그 <판>'이고 구현은 그대로다. 지시서 항목 1의 '<판>' 표기는 계약을 줄여 쓴 것(조정자 지시서 표기 오류).
- TP5214-02 · 03(중간) → F-1674 · F-1675, 04(낮음) → F-1676.
- 막는 실패 없음 → 통과. 병합 때 api-client 생성물 재생성(271 operation).
