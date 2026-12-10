역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/roles/qa.md(E2E 규칙), 원래 지시서 docs/impl/specs/T-P2-G6F34.md, 리뷰 docs/impl/reviews/T-P2-G6F34-review.md, 결정 D-072 · D-091 덧붙임 13 · 23
작업: T-P2-G6F34 수정 1 — 리뷰 치명 1 · 높음 4(TPG6F34-01 ~ 05) + 관문 영향 중간 2(06 · 07)
난이도: L3 (제품 · E2E — 수정 5회까지)
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: 기존 t-p2-g6f34(환경 준비됨). db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다.

## 고칠 것(막는 실패)
1. **TPG6F34-01 (치명)** apps/web/src/pages/dictionary/DictionaryPage.tsx 208줄: ?redo로 불러온 뒤 신청 사유 · 행을 고치고 같은 링크를 다시 열면, 행의 backDoc만 보고 초안 보관을 생략해 사용자가 고친 내용을 덮어쓴다(데이터 잃음). 목업 dictionary.html 828 예외는 ‘중복 초안 방지’뿐. 고침: 바구니의 행 내용 · 사유가 그 문서 원본과 **같을 때만** 보관 생략, 하나라도 고쳤으면 초안 보관. 단위 시험 RED→GREEN(고친 사유 → 보관됨 / 그대로 → 보관 안 함). 201 E2E 단언은 그대로 통과해야 한다.
2. **TPG6F34-02 (높음)** apps/web/src/pages/approvals/checkPort.ts 94줄: 신규 단어에 반려 표시를 하고 그 단어를 쓰는 용어를 남기면, 용어에는 반려 전 통과 결과가 그대로 보인다. 근거 approvals.html 415 · 471 · 644(반려 표시를 반영한 묶음으로 다시 검사). 고침: 반려 표시를 반영한 묶음으로 재검사, 결과를 못 받으면 옛 통과 표시를 지움. 단위 시험 RED→GREEN.
3. **TPG6F34-03 (높음)** apps/web/src/pages/dictionary/request/check.ts 85줄: 결재 중 항목을 종류 구분 없이 넘겨, 동명 단어 · 용어가 다른 문서에 있으면 다른 종류의 신청번호를 안내할 수 있다. 근거 apps/api/src/dict/dict-check-context-contract.ts 789 openForKind. 고침: 서버와 같은 종류 필터. 단위 회귀 시험(동명 문서 두 건 — 단어 · 용어).
4. **TPG6F34-04 (높음)** apps/web/src/pages/dictionary/request/SameDialog.tsx 15줄: 새로 연 이름 변경 칸이 형식만 검사해, 이미 있는 이름으로 여러 행을 바꿔도 미리보기에서 빠지지 않고 담긴다. 근거 BH-dictionary-070 · dictionary.html 749 ~ 755(자기 자신 제외 사전 대조로 막힌 행 제외). 고침: 새 칸에 사전 문맥(동명 대조) 적용 + 단위 시험 · 해당 E2E 단언.
5. **TPG6F34-05 (높음)** e2e/perf/dict-search-perf.spec.ts 288줄 SC-10: 첫 쪽 재조회 · 같은 커서 응답까지 합산해, 다음 커서가 남아도 완주로 통과할 수 있다. 근거 03-test-plan §1 T11 · §3-1, 성능 사양 23 §6 #3. 고침: 첫 응답부터 이어지는 커서 사슬과 **고유 행 id** 수로 진척을 판정(중복 응답 제외), 마지막 응답에 다음 커서 없음 확인, DOM 행 기준도 판정에 연결(기준 수치를 낮추지 않음).

## 함께 고칠 것(관문 영향)
6. **TPG6F34-06 (중간 — 권한)** checkPort.ts 97줄: recheck 응답 칸이 빠지면 dict.request 없는 열람자도 POST /dictionary/check를 불러 403. D-072대로 권한 없으면 ‘검사 제외’ 표시 + POST 0회 단위 단언.
7. **TPG6F34-07 (중간 — 관문 안정)** DictionaryPage.tsx 328줄: 머리 체크만 눌러도 단어 상세 요청 500개가 나간다(062 · 064 시간 초과 원인 후보). 목업 dictionary.html 333 ~ 337 선택 흐름에 맞춰 삭제 가능 여부 조회를 묶거나 동시 요청 수 제한(예: 6). 단위 시험으로 동시 요청 상한 확인.
- 중간 08(g6b08 637 대기 한도에 응답 시간 미포함)은 followups F-822 — 고치지 않아도 된다.

## 범위
- apps/web · 맡은 시험 파일(dictionary-g6b08 · g6b09 · approvals-g6b10 · e2e/perf/dict-search-perf). 계약 · api · 공용 패키지 · 목업 금지(필요하면 ask).

## 검사(G1 — 고친 범위만)
- 먼저 main을 병합.
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험 파일>` · `npx playwright test e2e/behaviors/dictionary-g6b08.spec.ts e2e/behaviors/dictionary-g6b09.spec.ts e2e/behaviors/approvals-g6b10.spec.ts e2e/perf/dict-search-perf.spec.ts`(실패 0 · fixme 외 건너뜀 0 — 성능 F-333 두 행이 부하로 실패하면 숫자 · p50/p95만 보고). 출력은 파일로 받아 `grep -a`로 요약만. 시도는 3번 · 60분 안에서(Playwright 실행 시간 제외).
보고 → `worker_done`: 지적별 고친 파일 · 줄, RED→GREEN, 명령별 통과/실패/건너뜀 수, 커밋 해시.
