역할: be
먼저 읽기: 리뷰 docs/impl/reviews/T-P3-G6F1-review.md(재리뷰 3), 수정 3 지시서 docs/impl/specs/T-P3-G6F1-fix3.md
작업: T-P3-G6F1 수정 4
난이도: L1   모델 · effort: claude-opus-5-5 · **high**   회차: 수정 4
worktree: t-p3-108(브랜치 Jake0415/t-p3-108, cbc91cd6). env는 이미 있다.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

## 할 일(재리뷰 3 높음 1만 — 수정 3 회귀)
- G6F1-08 apps/api/src/dict-batch/dict-batch.service.ts:672: 보정 경로의 코드 그룹 조회 SQL이 btrim()으로 그룹명을 맞추는데 btrim은 U+00A0(줄바꿈 없는 공백) 등을 지우지 않는다. 신청 준비 · 기존 중복 검사는 JS trim()(유니코드 공백 포함)으로 묶는다 → 같은 그룹인데 보정은 신규, 신청 준비는 CV-DUP. **그룹 키 정규화를 신청 준비와 같은 한 함수로**(SQL에서 거르지 말고 JS에서 같은 정규화 함수로 묶거나, SQL과 JS가 같은 문자 집합을 지우게) 맞춘다. 다른 공백류(전각 공백 U+3000, 탭 등)도 신청 준비와 같은지 확인.
- 이 사례(첫 행 그룹명 앞 U+00A0 + 둘째 값을 A로)를 **불변식 시험에 추가**(RED → GREEN).

## 검사(G1)
typecheck · lint · VITEST_MAX_FORKS=2 npx vitest run apps/api/test/dict-batch · 통합 dict-batch.test.ts. 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.
보고 → worker_done: 결과, 바꾼 파일, RED → GREEN, 수, 커밋 해시.
