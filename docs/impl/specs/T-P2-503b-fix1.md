역할: be
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: 지시서 docs/impl/specs/T-P2-503.md § 503b · 조정자 결정, 결정 D-055 · D-057(602s 표준 판정 강화 — 병합 전), 리뷰 원문 docs/impl/reviews/T-P2-503b-review.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-503b 수정 1 — worktree t-p2-503b(마지막 e56dd96)에서 이어서. 리뷰(sol medium, 범위 16fdaaf...e56dd96)의 치명 1 · 높음 5(TP2503b-01 ~ 06)를 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 막는 실패 6건 채택
- **01(치명)** 목록 · 미리보기 · 적용 · 이름 판정 모두, 투영 · 가져오기 요약을 읽기 전에 **기존 결재 중 버전 열람 판정**(신청자 · 결재선만 — §13.2, standardize.html 144 ~ 145, 602 · 603이 쓰는 같은 함수)을 적용한다. 숨길 버전은 404 NOT_FOUND. 9계정 판정표에 ‘결재 중 버전 · 결재선 밖 계정 = 404’ 행을 더해 통합 시험으로 고정.
- **02** 결과 불명 뒤에도 요청 지문을 남기고(406kb 수정 1의 감사 after.fp 방식과 같게 — 묶음 감사 after에 지문, 마이그레이션 · 공용 패키지 변경 없음), 재시도 때 **원본 재계산보다 먼저** 기존 커밋(request_key)과 지문을 확인한다: 같은 본문 = 같은 결과(200 · 같은 changeBatchId), 다른 본문 = 409 CONFLICT_DUPLICATE. 지연 커밋 시나리오 통합 시험(같은 본문 · 다른 본문).
- **03** 처리 목록(wait_term 노출)은 투영의 s가 아니라 **실제 신청 연결 여부**(문서 표시 reqDoc — 원본 스냅샷 → model-doc toDdlExtra)로 계산한다. 속성 · 엔터티 각각 연결 전 · 후 시험.
- **04** wait_term의 docId는 미리보기 · 적용 공통 계산에서 **진행 중 사전 신청 문서 + 용어 종류 + 해당 용어 항목**인지 확인하고, 아니면 skip: no_doc(D-055 ⑧). 602s 수정 1(D-057 ①)과 같은 판정 기준을 쓴다 — 602s가 아직 병합 전이니 같은 규칙을 이 모듈 안에서 조회하고, 602s 병합 뒤 공용 함수로 바꿀 자리를 주석으로 남긴다.
- **05** 같은 엔터티 안 속성 순서는 모델 속성 순서(ord 우선)로, 페이지를 나누기 전에 적용한다. 투영에 순서 칸이 없으니 **원본 스냅샷(서비스가 이미 읽는 근거)에서 순서를 가져온다**. 마이그레이션 없이 안 되면 고치지 말고 근거와 함께 보고한다(조정자가 계약 작업으로 처리). id 순서와 속성 순서가 다른 데이터로 시험.
- **06** 사전에 없는 용어 제안의 domainId를 분류어 · 영역 관례로 추정해 현재 사전 id로 연결한다(standardize.html 136 ~ 141 U-14). rules에 같은 추정 함수가 있으면 그것을 쓴다(찾아서 보고). 공용 패키지를 고쳐야만 되면 `orca orchestration ask`.
- 중간 07(생성 OpenAPI 성공 응답 예시 빠짐) · 08(멱등 DB 행 · 판정 수치 직접 단언)은 followups F-592 · F-593. 같은 곳을 고치는 김에 고쳐도 된다(고쳤으면 보고).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다. 지적이 사양 · 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint · npm run api:check(생성물을 바꿨으면 api:export · api:generate 뒤)
- `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/std-align apps/api/test/openapi.test.ts`
- 통합: apps/api/test/integration/std-align.test.ts 파일만
- 커밋 메시지에 ‘수정 1 · opus medium · TP2503b-01 ~ 06’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
