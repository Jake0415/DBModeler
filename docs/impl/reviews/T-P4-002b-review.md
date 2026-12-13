# T-P4-002b 리뷰

## 리뷰 1(커밋 08e716b6, gpt-6.2-sol · medium)
```
• 치명 0 · 높음 4 · 중간 1 · 낮음 0
• [TP4002b-01] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:384 · 재검사에서 약어가 겹친 두 행을 오류로 저장
  한 뒤 한 행의 약어를 고쳐도 신청이 막힙니다. 나머지 행은 개별 재판정에서 신규로 돌아오지만 저장 상태는 오류여서,
  계획 조회가 이를 판정 변경으로 잡습니다. BH-excel-import-123에 맞게 묶음 내 중복 오류도 함께 갱신하고, 충돌 한쪽을
  고친 뒤 바로 신청에 성공하는 경로를 검증하세요.
• [TP4002b-02] 높음 · apps/api/src/dict-batch/dict-batch.service.ts:249 · X-DUPID 복사 행에 ‘ID 지우고 새 항목으
  로’를 눌러도 이름과 약어가 같으면 서버가 방금 지운 ID를 다시 붙입니다. 반대로 현재 API는 X-DUPID가 아닌 일반 행의
  ID도 지울 수 있습니다. BH-excel-import-087과 목업의 행 되돌리기에 맞게 null을 허용할 상태를 명시하고, 새 항목으로
  전환한 의도가 다음 판정에도 유지되도록 하세요.
• [TP4002b-03] 높음 · packages/rules/src/dict-batch.ts:72 · 최초 판정에서 명 그룹의 약어 NM_V91을 계산한 행을 사전에
  분류 단어가 없는 그룹으로 바꾸면, 기존 약어를 재사용해 NM_V93을 만듭니다. F-1351과 D-131 ①에 맞게 자동 계산 약어는
  수정된 분류 단어를 기준으로 다시 판정하고, 분류 단어가 없는 경우를 추가로 검증하세요.
• [TP4002b-04] 높음 · docs/impl/03-test-plan.md:9 · BH-excel-import-087·088·123과 BH-import-excel-089는 verify: e2e
  인데 대응하는 E2E가 없습니다. 새 통합시험은 API 응답과 저장 상태를 검증합니다. 두 ID 버튼과 토스트, 재검사 후 5단
  계 오류 필터, 첫 단계 준비도 띠의 숫자도 브라우저에서 단언해야 합니다.
• [TP4002b-05] 중간 · packages/api-client/contract/fragments/dict-batch.openapi.json:1136 · 매핑 요청 스키마와 구현
  은 @desc+를 받지만 operation 설명은 허용값을 키 또는 null로만 안내합니다. operation 설명에도 @desc+와 코드값 묶음
  의 400 조건을 명시하고 문서를 재생성하세요.
기존 시험의 단언과 건너뜀 설정을 약화한 변경은 없었습니다. git diff --check를 통과했고 OpenAPI의 고유 operation 168
개와 두 계약 조각의 HeaderColumn 일치를 확인했습니다. 기존 빌드에서 메모리로 다시 만든 OpenAPI와 operations.gen.ts는
커밋 파일과 바이트 단위로 일치했습니다. 타입 생성물 전체 재생성과 통합시험의 RED→GREEN 기록은 확인하지 못했습니다.
환경 · 작업자 보고상 p4-008-excel-import.spec.ts와 전체 test:integration은 메모리 부족으로 미실행입니다. typecheck 1
건은 main의 api-client 빌드 산출물 불일치로 보고됐으며, 이번 리뷰에서 재현하지 않았습니다.
```
- 조정자 판정: 막는 실패 4(01 ~ 04) → 수정 1([지시서](../specs/T-P4-002b-fix1.md)). 05(중간)는 같은 곳이라 함께. E2E · 전체 통합은 메모리 부족으로 미실행 → 수정 1에서 실행.
