역할: be
작업: T-P3-014b 수정 1 (리뷰 1: 치명 0 · 높음 3 · 중간 4)   모델 · effort: claude-opus-5-5 · medium
worktree: t-p3-014b — 조정자가 main 58d203be(202a 포함)를 합쳐 두었다(충돌: model-check.ctx.ts · judge/context.ts에 후보 단어 cands를 이어 붙임 — 맞는지 먼저 확인).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 시험 먼저 → RED → GREEN.
범위: 014b와 같다(+ 01에 필요한 DDL 넘김 자리).

## 막는 지적 — 고친다
1. **[01] outputs.service.ts:177 — 작업본 · 반영본 DDL에 DEFAULT와 UNIQUE가 빠짐.** 먼저 어디까지 빠지는지 확인한다(반영본만인지, 확정본 · 작업본 DDL 전체인지). 렌더러가 읽는 extra를 물리 모델에서 만들어 넘긴다. 원인이 공용 buildDdl이면 거기서 한 번에 고친다. BH-ddl-042 시험에서 SQL 절(DEFAULT …, UNIQUE …)까지 단언.
2. **[02] std-align-calc.ts:44 — head.check가 미반영 변경을 많게 셈.** 관계의 card · opt가 목록용 모델에서 빠져 반영 직후에도 syncPend가 생긴다. 확정 신청 검사와 같은 변환을 쓰고, 반영 직후 집계 0을 시험한다.
3. **[03] outputs.service.ts:249 — 사용 중지만 된 엔터티 용어.** worker는 미준수, 작업본 준수율은 준수로 센다. 두 경로가 같은 활성 상태 · 물리명 규칙(한 함수)을 쓰게 한다.
4. (병합 뒤 작은 일) 목록 응답의 candSt: 이제 W-CAND 행이 생기므로 단어의 후보 상태를 채운다. 후보 조회에 필요한 열람 규칙(202a의 candidates 조회)과 어긋나면 null로 두고 보고에 적는다.

## 고치지 않음(followups)
04(신청 검사에 엔터티 용어 — 03을 고칠 때 같은 함수로 저절로 풀리면 함께) · 05 · 06 · 07.

## 검사(G1)
typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 범위>` · std-align · outputs · model-versions · worker judge · candidates 통합. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.** 보고 → worker_done: 항목별 결과 · RED→GREEN · 수 · 커밋 해시.
