# T-P3-501 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 12bd0313..fda125a3)
치명 0 · 높음 4 · 중간 2 · 낮음 0  
[TP3501-01] 높음 · [outputs.ts:293](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/domain/src/outputs.ts:293) · 문제 — HMAC·120초·`running` 검사만으로는 같은 토큰이 유효 시간 동안 반복 승인됩니다. · 근거 — T-P3-501 §할 일 5의 일회 토큰 계약. · 제안 — 서명된 작업 ID와 요청 작업 ID의 일치를 검증하고 토큰을 원자적으로 한 번만 소비하도록 명시합니다.  
[TP3501-02] 높음 · [outputs.ts:157](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/domain/src/outputs.ts:157) · 문제 — 물리 ERD에 개인정보 컬럼이 포함되어도 `exportNeedsReason('erd', 양수)`는 `false`입니다. · 근거 — T-P3-501 §할 일 3, `28-erd-integrated-view.md:11`의 물리 ERD 컬럼 표시. · 제안 — 실제 출력 범위에 개인정보 컬럼이 있으면 사유를 요구하고 회귀 시험으로 확인합니다.  
[TP3501-03] 높음 · [0024_outputs_p3.sql:8](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/db/migrations/0024_outputs_p3.sql:8) · 문제 — 0009에서 허용한 500자 초과 사유가 기존 행에 하나라도 있으면 0024 적용이 실패합니다. · 근거 — `0009_snapshots_exports.sql:55`, `:67` 및 시험 계획 §0-6의 업그레이드 검증. · 제안 — 기존 사유와 진행 중 작업의 상태 전이를 보존하고, 0024 적용 전 데이터를 넣는 통합 시험을 추가합니다.  
[TP3501-04] 높음 · [outputs.openapi.json:2951](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/api-client/contract/fragments/outputs.openapi.json:2951) · 문제 — 모델에 실제로 존재하는 65자 이상 ID도 테이블 선택에서 400으로 거절됩니다. · 근거 — T-P3-501 §할 일 2와 F-808, `model-doc/src/doc.ts:77` 및 `validate.ts:79`의 ID 처리. · 제안 — 기존 모델의 ID 제약을 재사용하고 긴 기존 ID의 선택을 검증합니다.  
[TP3501-05] 중간 · [0024_outputs_p3.sql:9](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/db/migrations/0024_outputs_p3.sql:9) · 문제 — 완료 ERD에 JSON `null`이나 `{}`를 저장할 수 있고, 진행 중 행에도 메타가 허용됩니다. · 근거 — OpenAPI `ErdRenderMeta` 및 `Export.renderMeta` 계약. · 제안 — 완료 상태에서 필수 메타 필드를 검사하고 JSON `null`·빈 객체·진행 중 메타를 시험합니다.  
[TP3501-06] 중간 · [outputs.ts:278](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-501/packages/domain/src/outputs.ts:278) · 문제 — 감사 `after`에 선택 ID 최대 2,000개와 자유 입력 사유가 그대로 복제됩니다. · 근거 — T-P3-501 §할 일 3, `db/src/audit.ts:113`의 키 기반 마스킹. · 제안 — `after`에는 범위와 개수를 남기고 사유는 `why`에 한 번 기록합니다.  
결과 `failed`. 잠금 파일 변경은 `playwright-core`에 한정됩니다. 정적 리뷰를 수행했으며 시험은 미실행입니다.

### 조정자 판정
- 높음 01 ~ 04 채택 → 수정 1(+ D-095 ③ 렌더 입력 API 계약). 중간 05 → F-1014, 06 → F-1015.

## 수정 1 결과 (919fab3a)
- 높음 01 ~ 04 고침 + 렌더 입력 API. 참고 실패 4건(catalog-fragment · real-contract — apps/api 문서에 새 operation 없음)은 502 몫.

## 재리뷰 1 (gpt-6.2-sol · medium, fda125a3..919fab3a)
- 치명 0 · 높음 0 · 중간 0 · 낮음 0 — 통과. 01 ~ 04 고쳐짐. 렌더 입력 계약은 위조 토큰을 조회 전 401, render_nonce 응답 · 감사 노출 없음.
- 조정자 판정: 통과 → 502와 함께 병합(D-095).
