역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md
작업: T-P1-10 수정 1 — 리뷰 치명 1 · 높음 1(+ 같은 파일의 중간 2 · UX 작은 1 함께)
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 수정 1 (2026-12-04 모델 규칙)
worktree: t-p1-10(브랜치 Jake0415/t-p1-10) 그대로. 직전 검토 SHA: 935e213.
기준 문서: 원래 지시서 docs/impl/specs/T-P1-10.md(할 일 8 · 9 · 10) · 목업 docs/ux/mockups/audit.html · docs/ux/22-list-standard.md L-6 · R-15(29-rbac-r2.md)

고칠 것(막는 실패):
1. **TP110-01 치명** (apps/web/src/pages/audit/AuditPage.tsx:101) — 질의 키에 계정 · 조회 범위가 없다. 다른 탭에서 세션이 바뀐 뒤 이 탭이 새 `Me`를 받아도 같은 키를 써, 이전 계정(예 전체 조회)의 감사 행이 감리 계정에 보일 수 있다. → 질의 키에 사용자 id와 조회 범위(감리 좁은 범위 판정 · 시스템)를 넣고, `Me`가 바뀌는 순간 이전 키의 행을 그리지 않는다(placeholderData로 이전 행을 들고 오지 않게). 시험: Me 전환(전체 → 감리, 사용자 A → B) 중 · 뒤에 DOM에 이전 행이 없음.
2. **TP110-02 높음** (AuditPage.tsx:140) — 다음 페이지 요청(`isFetchNextPageError`)의 401 · 403에서 `authRedirect`를 건너뛰어 기존 행 · 다시 시도 단추가 남는다. → 커서 요청에도 같은 authRedirect 적용. 시험: 다음 페이지 401 → 로그인 이동, 403 → 403 화면 이동(각 code 갈래).

함께 고칠 것(같은 파일 · 작음 — 회차로 세지 않음):
3. **TP110-03 중간** (AuditPage.tsx:124) — 다음 페이지 실패 뒤 표 끝 감시 행이 보이는 동안 같은 커서를 반복 요청할 수 있다. → 이어 받기 오류가 보이는 동안 자동 요청을 멈추고 [다시 시도]로만 재개. 시험: 실패 뒤 감시 행 교차가 다시 일어나도 요청 수 그대로.
4. **TP110-04 중간 = UX-1** (AuditPage.tsx:263) — 첫 요청 실패 때 건수 줄이 '불러오는 중'으로 남는다. → 실제 요청 중일 때만 그 문구, 실패면 건수 줄을 목업 L-6 er fail 상태에 맞게(건수 줄 숨김 또는 비움 — 목업 audit.html apply() 기준으로 고르고 보고).
5. **UX-2 작은** — 감리(taud) 빈 목록에서 머리줄을 숨기고 '+' 아이콘 상자를 보여 만들기 행동처럼 읽힌다. 목업은 머리줄을 둔 채 `tr.er first` 문구만. → 목업대로(머리줄 유지 · 아이콘 없음). 근거 audit.html apply()의 er first. 스크린샷: C:\Users\ysh\AppData\Local\Temp\claude\s\442877561444\scratchpad\impl-taud.png

고치지 않는 것: UX-3(403 화면 버전 · 빌드 줄 — 공용 오류 화면) → 후속 F-201. UX-4(글꼴) = F-191.

완료 기준:
- TDD: 1 · 2(및 3)를 RED 확인 → GREEN. 바뀐 파일 줄 커버리지 80% 이상.
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0.
- 실제 서버 확인(이 worktree): tda로 목록 → 다른 탭에서 taud로 다시 로그인 → 원래 탭에 이전 행이 남지 않는지, 감리 빈 목록 모양.
- G1: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-10 --gate G1 --round 수정1 --model "claude-opus-5-5 · medium"` → 요약 커밋.
금지: 범위 밖 파일(apps/web/** · docs/impl/test-runs/ 밖) · 목업 수정 · npm install · main 병합 · push.
보고: 완료 보고 형식 + 지적별 처리(파일:줄 · 시험 이름) + TDD 증거 + 새 SHA.
