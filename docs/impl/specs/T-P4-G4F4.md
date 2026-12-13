# T-P4-G4F4 G4 2회째 단위 실패 — 결재함 화면 안내 순서(p3-044 BH-_shell-053)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109(main d65db60b에 맞춰 둠). 역할 fe. 모델 claude-opus-5-5 · medium · 처음. 작은 작업(L1).
- G4(main d65db60b) vitest 실패 1건: apps/web/test/p3-044.test.ts:192 [BH-_shell-053] — '.page-header' 다음 형제가 '결재함 화면 안내' 영역이어야 하는데 #pol-props-note(T-P4-106의 PropsNote)가 먼저 온다.
- 목업 기준: docs/ux/mockups/assets/app.js 2858 ~ 2870(화면 안내를 머리 줄 바로 뒤 afterend로 넣음) · approvals.html 106(#pol-props-note는 그 뒤). **시험이 맞고 화면 순서가 틀렸다.**

## 고칠 것
- apps/web/src/pages/approvals/ApprovalsPage.tsx:662 근처 — `{guide?.panel}`을 `<PropsNote />` 앞(머리 줄 바로 뒤)으로 옮긴다. 시험은 바꾸지 않는다.
- 같은 순서 문제가 다른 화면(PropsNote를 쓰는 곳)에도 있으면 함께, 없으면 보고에 '없음'.

## G1
- RED 확인(지금 실패) → 고침 → `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/p3-044.test.ts apps/web/test`(결재함 관련 시험 — approvals · p4-106 이름 포함 파일).
- 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: 기존 형식 + `opus-5-5 medium · 처음`.
