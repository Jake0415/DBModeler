역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, docs/impl/specs/T-P2-602a2.md
작업: T-P2-602a2 병합 G4 실패 수정 — worktree t-p2-602a2(브랜치 Jake0415/t-p2-602a2). 먼저 `git merge --no-edit main`(main에 602a2 병합 7afdde2가 이미 있음)으로 맞춘 뒤 고친다.
모델 · effort: claude-opus-5-5 · medium
## 실패(main G4, 단독 재실행에서도 실패)
- `apps/api/test/approvals/approvals-contract.test.ts` › ‘요청 본문 · 성공 응답(200/201) 스키마와 거기서 닿는 스키마 전부(필수 칸 · 형식 · 설명)가 같다’
- AssertionError: ApprovalDetail — 계약 조각(packages/api-client/contract/fragments/approvals.openapi.json)은 602a2에서 **평평한 object**(ApprovalSummary 칸 전부 + 상세 칸 + 모델 문서 칸 ver ~ diffCount + stepApprovers, additionalProperties:false)로 바뀌었는데, 앱이 내보낸 문서(apps/api/openapi/openapi.json)는 아직 `allOf: [$ref ApprovalSummary, {...}]`.
## 할 일
- apps/api의 ApprovalDetail 응답 스키마(DTO · 스키마 정의)를 계약 조각과 같은 평평한 모양으로 맞추고, 앱 문서 생성 명령으로 apps/api/openapi/openapi.json을 다시 만든다(손으로 고치지 않는다). 계약 조각 · packages는 바꾸지 않는다(계약 담당 범위) — 조각이 틀렸다고 판단되면 고치지 말고 보고.
- RED(위 시험 실패 확인) → GREEN.
## 검사
- npm run typecheck(F-397 환경 오류는 구분) · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/api/test/approvals · npm run api:check · npm run test:integration 중 approvals 관련 파일.
- 파일은 Write/Edit 도구로, 셸 명령은 cd · heredoc 없이 한 줄로.
- 커밋 메시지에 ‘602a2 G4 수정 · opus medium’.
보고: 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN.
