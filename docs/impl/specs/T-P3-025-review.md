역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-025.md, 결정 D-093(남은 실패 묶음) · D-091(단언 약화 금지) · D-092 덧붙임 5, followups F-856 ~ F-860
작업: T-P3-025 리뷰 — `git diff main...Jake0415/t-p3-025`(끝 커밋 725b9c69). worktree t-p3-025. scripts(states-gen · trace-test) + E2E 시험 고침.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **‘시험 잘못’으로 고친 단언이 목업 근거 줄과 맞는지 · 약하게 하지 않았는지**: shell(dictionary.html 44 · system.html 22), s02 · s04(approvals.html 1011 · 919), s03(844), s06(model.html 332). poll · 기다림으로 바꾼 곳(system-g6b12 623 · std-import-g6b14-b 549 · s18 501 · s19 576)이 경합만 없애고 결함을 덮지 않는지(시간 제한 · 기대값 그대로).
- **제품 결함으로 넘긴 것**(F-856 ~ F-860)이 실제로 제품 쪽 차이인지, 시험이 실패한 채 남는지(fixme · skip 없음 확인).
- **F-836** states-gen.mjs: P3 배정 상태를 phase 판정으로 fixme 처리 — 생성물(e2e/states/mockup-states.spec.ts)과 일치, 실행 수 그대로.
- **F-831** trace-test.mjs: maxBuffer · git 실패 처리 — 판정 실패를 meta에 남기되 관문 판정이 ‘바뀐 입력 없음’으로 잘못 통과하지 않는지.
- F-835를 환경 문제로 본 근거가 타당한지(성능 기준 초과는 G6에서 다시 잼).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3025-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
