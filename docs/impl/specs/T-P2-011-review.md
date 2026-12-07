역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-011.md, 결정 docs/impl/decisions/D-034-idempotency-common-and-catalog-order.md, docs/arch/05-api-contract.md 31줄
작업: T-P2-011 리뷰 — 범위 `0d423f1...ccf4f3a`(worktree t-p2-011, 마이그레이션 0006 · packages/db idempotency · apps/api 인터셉터 · 정리 작업)
모델 · effort: gpt-6.2-sol · medium
## 볼 것
- 동시성: 같은 키 동시 두 요청에서 claimIdempotency가 하나만 new를 주는지(INSERT ON CONFLICT · 행 잠금), STALE 처리 중 행 재차지가 정상 처리 중 요청을 빼앗지 않는지, 업무 커밋과 끝남 기록 사이 틈(파일 머리 설명)이 업무 고유 제약으로 막히는지.
- 지문: 메서드 + 경로 + 정규화 본문(키 순서) — 경로 매개변수 · 쿼리가 빠져 다른 대상에 같은 응답을 주는 일이 없는지, 범위가 (사용자 · operationId · 키)인지.
- 응답 재생: 상태 · 본문 · ETag · Location이 같은지, 실패(예외) 시 행 삭제로 재시도 가능, 4xx 성공 아닌 응답이 저장되지 않는지.
- 보안: 응답 본문 저장 대상에 비밀(임시 비밀번호 등)이 들어가지 않는지(iamCreateUser 미적용 — 조정자 결정 대기), 표 권한(neodb_app만 · ro/backup 없음), 다른 사용자의 키로 남의 응답을 받을 수 없는지.
- 인터셉터가 가드 뒤에서만 돌고(403 시 행 없음), 판별이 계약 @ApiHeader 기준(하드코딩 없음)인지.
- 마이그레이션 0006 · roles.ts · drizzle 스냅숏 일치, 데이터 삭제 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2011-). outcome: 막는 실패 0이면 succeeded. 보고 전송
