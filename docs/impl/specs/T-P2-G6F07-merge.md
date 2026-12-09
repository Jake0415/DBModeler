역할: fe
작업: T-P2-G6F07 main 충돌 해결 — 같은 worktree · 브랜치(t-p2-g6f07 · Jake0415/t-p2-g6f07, 마지막 e364aa44). 재리뷰 2 통과 뒤 main 병합에서 충돌이 나 조정자가 병합을 취소했다.
모델 · effort: claude-opus-5-5 · medium (충돌 해결 — 회차로 세지 않음)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/fe.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 할 일
- `git merge --no-edit main` → 충돌: `apps/web/src/pages/system/SystemPage.tsx` · `apps/web/src/pages/system/areaRules.ts`(main 쪽은 T-P2-G6F12c 작성 상태 — 시스템 홈 영역 카드 작성 상태 · 확정 신청 문서 표시 등, 이 브랜치 쪽은 G6F07 사용자 바뀜 재확인 · 담당 후보 · 무담당 경고 · 쓰기 성공 목록 반영).
- **양쪽 동작을 모두 살린다.** 한쪽을 버리지 않는다. 어느 쪽을 골라야 하는 충돌(같은 줄의 다른 의미)이면 멈추고 조정자에게 묻는다.
- 해결 뒤 양쪽 시험이 모두 통과해야 한다(G6F12c의 system 관련 시험 + G6F07의 system-page · system-rules 시험).

## 검사
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/system- apps/web/test/ddl- apps/web/test/settings- apps/web/test/model-work.test.ts`
보고 → `worker_done`: 충돌 해결 방법(파일별 · 양쪽에서 살린 것) · 명령별 통과/실패/건너뜀 수 · 병합 커밋 해시.
