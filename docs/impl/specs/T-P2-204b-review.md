역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-204b.md, 결정 docs/impl/decisions/D-039-t-p2-204-adopt-after-shape.md
작업: T-P2-204b 리뷰 — 범위 `cf368b3...173f743`(worktree t-p2-204b, 브랜치 Jake0415/t-p2-204b)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 신청 after(values.ts)가 서버 반영 apps/api/src/approvals/apply.sql.ts FIELDS · dict-check.ctx.ts toCheckItem과 칸 이름 · 형식이 같은지(배열 · boolean · 정수, 빈 값 생략, 변경은 바뀐 칸만). 미리 검사 입력(check.ts)이 같은 값에서 만들어지는지.
- 조정자 답 반영: 보안 속성 → personal · encrypted · encryptMethod('양방향' | '단방향' | null), 도메인그룹 · 분류 안 보냄(F-398), 논리 타입 C · V · N · D · T · L · B → CHAR · VARCHAR · NUMERIC · DATETIME · TIMESTAMP · CLOB · BLOB, 물리 타입 'TYPE(n[,s])' 파싱. **dict-request-fix3.test.ts 기대값이 {dataType:'N', length:null, scale:null}로 바뀐 것이 이 규칙과 맞는지** 확인.
- 변경 · 사용 중지 항목에 지금 약어를 싣는 수정(E2E에서 찾은 결함)이 맞는지.
- 웹 단위 시험이 서버 pickAfter · toCheckItem을 동적 import로 부르는 방식 — 빌드 · 번들에 서버 코드가 섞이지 않는지(시험 파일에만 있는지).
- E2E e2e/behaviors/dict-request.spec.ts(실제 API: 신청 → DA 승인 → 마지막 승인 → 사전 반영 값)가 데이터 준비 · 정리 규칙을 지키는지.
- 범위: apps/web · e2e/behaviors 1 파일.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2204b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
