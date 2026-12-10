역할: fe (통합 수정)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-102-p3-105-undo-overlap.md, 105 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-105-fix5.md, 106 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-106-fix5.md
작업: T-P3-106 통합 — 최신 T-P3-105(수정 5)를 106에 합치고 충돌을 푼다
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 통합(회차 세지 않음)
worktree: t-p3-106(같은 브랜치, 끝 커밋 3d4b586d에 이어서). **db:up · npm install 금지. docker 컨테이너 재시작 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다**(임시 설정은 이 worktree 안에서만, 끝나면 지우고 보고).
> **명령은 한 줄짜리 단순 명령만. heredoc(cat <<EOF) 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다. vitest는 `VITEST_MAX_FORKS=2`. 합치는 브랜치는 아래 하나뿐이다.

## 할 일
1. `git merge --no-edit Jake0415/t-p3-105`(끝 커밋 54976576). 충돌 예상: ExcelImportPage.tsx · ReviewStep.tsx.
2. 두 쪽 동작을 **모두** 살린다.
   - 105: 저장 본문 saveNow · undo · undoNow(D-102 — 차례 줄 안 실행 직전 한 곳 판정) · onBatch=takeReviewBatch.
   - 106: 저장 충돌 onConflict(saveConflict) · stopped(계정 바뀜 잠금 때 대기 사유 버림 — saveNow 안의 fail 세부 전달 포함) · roReason={roWhy || RO_REASON} · 사용자 바뀜 처리.
   - 특히 saveNow 안에서도 106의 fail(head, r, 부분 저장 정보) 전달이 남아야 하고, 잠금 뒤에는 저장 · 되돌리기 요청이 나가지 않아야 한다.
3. 105 · 106의 시험을 모두 통과시킨다. 새 동작이 필요하면 시험을 더한다(RED 먼저).

## 검사(G1)
- typecheck(이 worktree 임시 설정 — 확인 · 삭제 · 보고) · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/excel-import apps/web/test/actor apps/web/test/session`
- 명령마다 통과 · 실패 · 건너뜀 수를 보고한다. **trace:test · test:record 금지.**

보고 → `worker_done`: 충돌을 푼 방법(파일별), 명령별 수, 커밋 해시.
