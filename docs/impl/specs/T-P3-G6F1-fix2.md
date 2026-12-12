역할: contract(packages/rules dict-batch.ts 허락) + be
먼저 읽기: 리뷰 docs/impl/reviews/T-P3-G6F1-review.md(재리뷰 1), 수정 1 지시서 docs/impl/specs/T-P3-G6F1-fix1.md, docs/ux/07-dict-excel-roundtrip.md §E3
작업: T-P3-G6F1 수정 2
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
worktree: t-p3-108(브랜치 Jake0415/t-p3-108, 694e18f1). env는 이미 있다.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 허락: packages/rules/src/dict-batch.ts + 시험(새 export 금지), apps/api/src/dict-batch/* · apps/worker/src/jobs/dict-batch* · 관련 시험.

## 할 일(재리뷰 1 높음 2만)
1. **G6F1-01 남은 경우** packages/rules/src/dict-batch.ts:344 부근: fileVals가 ‘파일에 있는 값’ 전부라, 파일의 B 행이 자기 오류(예: 코드값명 위반)로 신청에서 빠져도 기존 B를 덮었다고 본다 → 신청 준비는 기존 B를 막는데 검증은 같은 그룹 정상 행을 통과시킨다. **신청에 반영되는 행(오류가 아닌 행)만** 기존 값을 덮는 것으로 계산한다(신청 준비 codeListBlocks와 같은 목록). 단위 시험 RED → GREEN.
2. **G6F1-05(수정 1 회귀)** apps/api/src/dict-batch/dict-batch.service.ts:235 칸 고치기: 기존 B 위반으로 A · C가 그룹 오류일 때 C를 고치면 C만 갱신되어 A의 오류가 남고, 신청 준비가 ‘판정이 바뀐 행’으로 재검증을 요구한다. §E3 보정 흐름대로 **보정으로 판정이 달라지는 같은 코드 그룹의 행도 함께 재판정 · 갱신**한다. 통합 시험 dict-batch.test.ts:872의 ‘잔류 오류 기대’를 바른 기대(A도 풀림)로 바꾸고 RED → GREEN.
- 그 밖은 하지 않는다.

## 검사(G1)
typecheck · lint · VITEST_MAX_FORKS=2 npx vitest run packages/rules apps/api/test/dict-batch apps/worker/test/dict-batch · 통합 dict-batch.test.ts · E2E s23-dict-excel-code-chars(임시 접합, 끝나면 지움). 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.

보고 → worker_done: 항목별 결과, 바꾼 파일, RED → GREEN, 수, 커밋 해시.
