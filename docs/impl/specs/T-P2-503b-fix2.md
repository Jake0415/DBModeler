역할: be
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
작업: T-P2-503b 수정 2 — worktree t-p2-503b(마지막 f1bb7dd)에서 이어서. 재리뷰 1(docs/impl/reviews/T-P2-503b-rereview1.md, main 체크아웃에서 읽음)의 치명 1 · 높음 3을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 4건 모두 채택
- **01(치명) 멱등 재생 경로의 결재 열람 검사**: 공용 멱등 인터셉터(idempotency.interceptor.ts 175)가 저장된 200을 서비스 호출 전에 돌려준다. 적용 재생 **전에도** 버전 열람 판정(결재 중 버전 = 결재선 · 신청자만, 아니면 404)을 거치게 한다 — 컨트롤러 · 가드 · 서비스 사전 검사 중 골라도 된다(공용 인터셉터를 바꾸면 다른 API 영향 없음을 시험으로). 시험: 편집 중 적용 200 저장 → 결재 중으로 전환 → 결재선 밖 계정 같은 키 재요청 404 · 결재선 계정 재생 정상.
- **02(높음) 결과 불명 분기의 지문 대조**: std-align.service.ts 234 — RPC 결과 불명 뒤 requestKey로 찾은 커밋도 감사 fp를 대조한다(같음 = 같은 결과, 다름 = 409 CONFLICT_DUPLICATE). 시험: 사전 조회 직후 첫 커밋이 보이는 경우 + 다른 본문 → 409.
- **03(높음) 속성 연결 판정**: 속성도 s === 'req'만이 아니라 실제 reqDoc 유무로 연결을 본다(s: 'req'인데 reqDoc 없음 → wait_term 있음). apps/api 입력 정리로 해결한다. packages/rules(std-align.ts 68) 변경이 꼭 필요하면 고치지 말고 `orca orchestration ask`. 시험: s req · reqDoc 없음 → wait_term / reqDoc 있음 → 없음.
- **04(높음) 엔터티 문서 이름 검증**: 엔터티는 적용 뒤에도 유지되는 이름(지금 이름)으로 신청 문서를 검증하고, 다르면 docId를 빼서 no_doc. 속성(제안 이름) 규칙은 그대로. 시험: 엔터티 지금 이름과 다른 이름의 신청 문서 → no_doc.
- 중간 TP2503b-R1-01(늦은 커밋 복구 경로 pg_notify)은 followups F-597로 보냈으니 고치지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align apps/api/test/openapi.test.ts`(인터셉터를 바꾸면 그 시험도)
- `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/std-align.test.ts`(인터셉터를 바꾸면 멱등 통합 시험도)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 2 · opus medium · TP2503b-01 ~ 04’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
