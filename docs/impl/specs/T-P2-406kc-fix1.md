역할: collab
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-406k.md § 406kc · 수정 1 규칙, 리뷰 원문 docs/impl/reviews/T-P2-406kc-review.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406kc 수정 1 — worktree t-p2-406kc(마지막 09cd63d)에서 이어서. 리뷰(sol medium, 범위 a639e92...09cd63d)의 높음 7건(TP2406kc-01 ~ 07)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 막는 실패 7건 모두 채택
- **01** 확정본 근거 변환은 기존 `docFromBase`(schemaVer 없는 submissionOf 본문 지원) 규칙을 재사용한다. 통합 시험의 확정본은 실제 저장 모양(submissionOf 본문)으로 넣는다.
- **02** 서버도 화면과 같은 `lone` 규칙을 적용한다(목업 model.html 2558 · app.js 2324 — 엔터티를 남기고 관계 삭제만 고르기 허용). 관계만 지워지는 성공 경로 통합 시험.
- **03** 엔터티 삭제 되돌리기 때 살아 있는 소속 속성에도 같은 `del`(같은 grp)을 붙인다. 먼저 지워져 있던 속성의 기존 grp는 그대로 둔다 — 시험으로 단언.
- **04** FK 짝은 선택한 관계들의 **최종 상태**를 기준으로 계산한다. 관계 처리 순서(id 순서)를 바꿔도 같은 결과임을 시험으로.
- **05** `defaultPick`은 동료가 고친 행을 강제로 다시 끌어오는 상위 선택(bound 규칙)도 기본 해제한다.
- **06** 쓰기 차례를 얻은 뒤 계획을 만들기 **전에** 같은 요청 키 재응답을 조회한다. 겹친 두 요청이 같은 changeBatchId · applied를 받는 통합 시험.
- **07** 종속 규칙 통합 시험을 실제 딸린 행(관계 · 속성)으로 다시 쓴다: 부모 키를 뺀 요청 → 409 review · 문서 · 저장 순번 불변.
- 중간 08(base_ver null → 404 대신 409 stale) · 09(재검토 행 kind · id)는 followups F-587 · F-588. 같은 곳을 고치는 김에 고쳐도 된다(고쳤으면 보고).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양 · 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab packages/model-doc`
- 통합: apps/collab/test/integration/checkpoint.restore.test.ts · batch.import.test.ts 파일만
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406kc-01 ~ 07’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done. 계약(함수 시그니처 · 오류)이 바뀌었으면 406kb · 406r이 이어받을 변경을 따로 적는다.
