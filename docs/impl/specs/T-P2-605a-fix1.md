# T-P2-605a 수정 1 (리뷰 sol medium: 치명 0 · 높음 2 · 중간 2)

같은 worktree t-p2-605a · 같은 브랜치. claude-opus-5-5 · medium. 수정 회차 검사 = 실패했던 시험 + 고친 범위.

## 막는 실패(고칠 것) — 조정자 승인: 아래 파일은 이번 작업 범위에 넣는다
- **TP2605a-01** · apps/api/test/integration/migrate.smoke.test.ts:24 — 0010 뒤 표 목록에 `iam.user_areas`가 더해져 기존 연기 시험(표 목록 완전 일치)이 실패한다. 기대 목록에 `iam.user_areas`를 더한다(단언을 느슨하게 바꾸지 않는다). `npm run test:integration` 전체 통과 확인.
- **TP2605a-02** · packages/api-client/contract/fragments/approvals.openapi.json:1472 — 조각에 더한 이력 값 두 개가 API 내보내기 문서 · 생성 타입에 없어 apps/api/test/approvals/approvals-contract.test.ts:68 완전 비교가 실패한다. 할 일 3의 ‘생성물 갱신은 605’를 바꾼다: **이 작업에서** API 쪽 스키마(이력 값 목록 — 단일 출처에서 가져오도록)와 생성물(`npm run api:gen` 등 저장소의 생성 명령)을 맞추고 `npm run api:check`가 통과하게 한다. 605는 그대로 저장 API만.

## 같이 고칠 것(작음)
- **TP2605a-03** · packages/db/src/user-areas.ts:33 — 차집합 전에 UUID를 소문자로 정규화(catalog-input.ts:204와 같게). 대소문자 섞인 같은 UUID 시험 하나.

## 넘김
- TP2605a-04(0010 되돌림 절차 기록) → followups F-471(P6 운영 문서).

## 검사
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/db apps/api/test/approvals` · `npm run test:integration` · `npm run api:check` — 명령마다 통과 · 실패 · 건너뜀 수. 커밋(수정 1) 뒤 worker_done.
