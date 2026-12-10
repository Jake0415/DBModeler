역할: be
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 앞 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-014a.md
작업: T-P3-014a 수정 1 — 리뷰 1(gpt-6.2-sol · medium) 높음 1 + 중간 2
난이도: L3   모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: t-p3-014a(머리 d8360fb1). **db:up · npm install 금지. docker 컨테이너 재시작 금지. 다른 worktree의 DB 접속을 끊지 않는다. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.**
> **명령은 한 줄, heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 유료 명령(`/usage-credits` 등) 금지. **`VITEST_MAX_FORKS=2`.** 시험 먼저 → RED 확인 → 고침.

## 고칠 것
1. **[TP3014a-02] 높음** model-edit.service.ts:107 — reflectPhys의 undoTo 기준 확인(DB 조회)이 권한 · 세션 재검사 **뒤**에 있다. 재검사가 RPC 바로 앞에 오도록 순서를 바꾸고(다른 메서드도 같은지 확인), 조회 중 권한이 회수되면 RPC가 불리지 않는 시험을 더한다.
2. [TP3014a-03] 중간 search-cursor.ts:18 — 커서의 날짜 · 위치 · 인코딩을 엄격히 검사해 잘못된 값(연도 0000 · 음수 · 비정규 인코딩)은 400.
3. [TP3014a-05] 중간 model-p3.test.ts:182 — 재생 차단 시험을 **같은 사용자**의 담당 시스템을 회수한 뒤 같은 키로 다시 요청해 403 + RPC 미호출로 바꾼다.
- [TP3014a-01](감사 실패 500 매핑)은 collab(013)이 사유를 실어 준 뒤 014b에서 한다 · 04(trigram 색인)는 계약 후속 — 고치지 않는다.

## 검사(G1)
- typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 시험>` · 통합 model-p3 · search. 명령마다 통과 · 실패 · 건너뜀 수. **trace:test · test:record 금지.**

보고 → `worker_done`: 지적별 고친 방법, RED → GREEN, 명령별 수, 커밋 해시.
