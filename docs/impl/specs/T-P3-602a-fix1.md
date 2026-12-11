역할: be
작업: T-P3-602a 수정 1 (리뷰 1: 치명 1 · 높음 3 · 중간 2)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-707(103103d5에 이어서)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다(main도).** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. **시험 먼저 → RED 확인 → GREEN**(이번에는 순서를 꼭 지킨다).
범위: 602a와 같다.

## 고친다
1. **[01 치명] common-read.ts:44** — 열람 범위 밖 시스템 전용 도메인이 이름 · 약어 충돌에 걸리면 묶음 행 · 집계 · CSV에 그 항목의 ID · 이름 · 건수가 나온다. 충돌 판정(막음)은 그대로 하되, 응답(행 · 집계 · CSV · 멱등 재생)에서는 보는 사람이 볼 수 있는 것만 상세를 싣고 나머지는 ‘볼 수 없는 항목과 충돌’처럼 있다는 사실만. 볼 수 있는지의 기준은 사전 목록 · 사전 검사가 쓰는 것과 같은 함수로(사전 목록에서 이미 보이는 것이면 가리지 않는다 — 먼저 확인하고 보고에 근거를 적는다).
2. **[02 높음] common-apply.ts:270** — 변경 항목의 최종값도 공통 모드로 다시 검사한다. 지정한 참조(도메인 분류 · 도메인 등)가 없거나 중지됐으면 null로 바꾸지 말고 반영 전체를 되돌려 failed(이유에 항목 이름).
3. **[03 높음] :373** — 같은 묶음에 신규 용어와 그 구성 단어의 폐기가 함께 있을 때 word_ids가 빈 배열로 저장된다. 반영 뒤의 사용 중 단어 기준으로 구성을 검증하고, 안 되면 되돌린다(신청 때도 미리 막으면 더 좋다).
4. **[04 높음] read-common.ts:45** — 원본 코드값의 ‘(미사용)’ 상태를 active로 덮는다. parseCodeLines가 준 상태를 지키고, 미사용 값이 반영 뒤에도 미사용인지 단언.

## 고치지 않음 → 후속
05(코드마다 폐기 SQL — 952 성능 점검에서) · 06(읽는 동안 rowsDone 0).

## 검사(G1)
typecheck(dist 때문인 2건 빼고 0) · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 범위>` · common-editions 통합(api · worker). 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record · E2E 금지.**
보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
