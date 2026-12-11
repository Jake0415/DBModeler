역할: be
작업: T-P3-202a 수정 1 (리뷰 1: 치명 1 · 높음 2 · 중간 2)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-202a(3f4ca30d)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 202a와 같다 + `apps/api/src/model-versions/model-check.ctx.ts`(아래 3만). 계약(packages/**) 변경이 필요하면 멈추고 ask.

## 고친다
1. **[01 치명] candidates.controller.ts:52 — 멱등 재생이 열람 권한을 잃은 신청 번호를 돌려줌.** 재생 응답의 `candidate.doc`을 지금 열람 권한으로 다시 판정해, 볼 수 없으면 `id: null, visible: false`로 가린다. 재생 응답에 신청 · 문서 · 영역 이름이 들어가는 다른 후보 operation(결정 · 신청 전환 등)도 같은지 함께 확인한다. 권한 회수 뒤 같은 키로 재생하는 통합 시험.
2. **[02 높음] candidates.sql.ts:117 — 후보 연결 이름이 결재 반영 이름과 다름.** 진행 중 신청 조회 · 기존 신청 연결 · candLinks 전환 모두 결재 반영(apply-recheck.ts:82)과 같은 최종 이름을 쓰게 한 곳으로 모은다. name ≠ after.name인 추가 항목 시험.
3. (작은 일) `model-check.ctx.ts`의 loadStdJudgeInput에 readCandWords를 연결해 확정 신청 검사가 worker 판정과 같은 W-CAND를 내게 한다. 시험 하나.

## 고치지 않음
- 03(사전 검사에 후보 단어): 목업 `checkItem`(app.js 1187)이 후보를 쓰지 않고 rules의 사전 검사 계약에도 입력이 없다 → 조정자 기각.
- 04 · 05(중간) → followups.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 범위>` · candidates · 모델 확정 신청 검사 통합. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
