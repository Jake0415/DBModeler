역할: be
작업: T-P3-602a 수정 2 (재리뷰 1: 높음 2 — 03 · 04 해결, 01은 조정자가 지금대로 유지로 결정)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-707(6d0e5eef에 이어서)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다(main도).** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침.**

## 고친다
1. **[02 높음] common-apply.ts:285** — 변경 코드를 다시 검사할 때 **기존 코드값을 싣지 않아** 원본 · 최종값 모두 ‘코드값이 없음’이 나오고, 원본에도 있던 막음으로 빠져 실제 길이 위반을 놓친다. 지금 코드값(묶음이 바꾸면 바뀐 값)을 읽어 최종 도메인 규격으로 검사한다. 시험: 신청 뒤 참조 도메인 길이가 줄어 기존 코드값이 넘치면 되돌려 failed.
2. **[07 높음, 수정 1 회귀] common-editions-submit-check.ts:35** — 새 용어의 구성 단어가 **다른 문서에서 승인 대기 중**이면 신청이 400으로 막힌다. 계약 §4-10의 checkItem 판정대로 신청 때는 접수(경고)하고, 반영 때 사용 중인지 확인한다(이미 수정 1의 반영 검사가 되돌린다). 대기 중도 아니고 사전 · 묶음에도 없는 단어만 지금처럼 400. 같은 이유로 분류 · 도메인 · 코드 참조가 다른 문서에서 대기 중인 경우도 같은 규칙인지 확인해 맞춘다. 시험.
- 새로 고칠 것을 더 찾지 않는다.

## 검사(G1)
lint · typecheck(예정된 dist 2건만 남아야 함) · common-editions 단위 · 통합. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 커밋 뒤 보고 → worker_done: RED→GREEN · 수 · 커밋 해시.
