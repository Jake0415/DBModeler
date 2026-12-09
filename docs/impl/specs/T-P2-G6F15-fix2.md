역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F15-rereview1.md(main 체크아웃), 수정 1 지시서 docs/impl/specs/T-P2-G6F15-fix1.md, packages/rules/src/approval-flow.ts 130 ~ 172(읽기만).
작업: T-P2-G6F15 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f15, 마지막 059227a)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 2)

## 조정자 판정 — 재리뷰 1: 01 ~ 03 · 05 ~ 07 · A · B 고쳐짐, **04만 안 고쳐짐(높음)** + 문장 2개
- **R1-01(높음) approveBlock `no_final` 정의가 규칙보다 좁다**(approvals.openapi.json 2309 — 상세 `approveBlock` 설명): 지금 문장은 ‘신청자가 아닌 최종 승인 담당자가 없음’뿐이다. 규칙 `selfApprovalHasFinal`(approval-flow.ts 136)은 결재선에 **업무 검토(biz) 단계가 있으면** ‘신청자가 아닌 업무 검토자 → 신청자도 그 업무 검토자도 아닌 최종 승인자’ **조합**을 찾는다 — 최종 승인자가 있어도 적격 업무 검토자가 없으면(또는 남는 최종 승인자가 그 업무 검토자뿐이면) false다. 계약을 이렇게 고친다: `no_final` = **자기 승인은 허용(org.selfAppr = true)인데 `@neodb/rules selfApprovalHasFinal(ctx, doc, 호출자) === false`** — 풀어 쓴 조건(업무 검토 단계가 없을 때 · 있을 때 각각)을 한 문장씩 적는다. BE가 ‘최종 승인자 유무’만 따로 계산하지 않고 이 함수의 결과를 그대로 쓰게 적는다. 화면 문구(목업 approvals.html 904)는 그대로.
  - 계약 시험에 이 조합을 더한다: 자기 승인 허용 · 결재선 da → biz → final · 신청자 아닌 최종 승인자는 있음 · 적격 업무 검토자 없음 → `selfApprovalHasFinal` false → 기대값 `no_final`(계약 시험이 rules 함수를 부를 수 있으면 그 결과와 계약 문장의 예가 같은지, 못 부르면 조각의 예시 · 설명 문장이 이 조합을 담는지 확인하는 시험). 실패하는 시험 먼저.
- **R1-02(문장만)** 목록 설명(approvals.openapi.json 200 근처) ‘모든 box에서 빠진다’에 전제를 붙인다 — ‘**다른 열람 근거(신청자 · 결재선 · 끝난 문서의 참조자 · appr.viewall)가 없을 때**’. 스키마 구조는 바꾸지 않는다.
- **R1-03(문장만)** `recheck` 설명(2324 근처)에 ‘문서 type이 사전 종류면 ApprovalRecheckDict, model이면 ApprovalRecheckModelDoc만 낸다 — 종류와 다른 갈래를 내지 않는다’를 적는다. `oneOf` 구조 · if/then은 더하지 않는다.
- packages/rules는 고치지 않는다(읽기만). domain 값 목록(APPR_APPROVE_BLOCKS)은 그대로.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client packages/domain apps/api/test/approvals` · `npm run api:check`(생성물 — openapi.json · types.gen · 앱 계약 사본이 조각과 같은지. 수정 1과 같은 방법으로 다시 만든다)
- 통합 시험 · E2E는 돌리지 않는다(설명 문장 + 계약 시험만 바뀐다 — 스키마 모양이 바뀌면 보고에 적는다).
- RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고 → `worker_done`: 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스키마 모양이 바뀌었는지(예/아니오) · 커밋 해시.
