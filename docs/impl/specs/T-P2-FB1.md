역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, followups F-614 · F-620 · F-634 · F-640 · F-641 · F-643 · F-645 · F-646 행(docs/impl/followups.md)
작업: T-P2-FB1 G6 전 FE 묶음 — 목업과 다른 문구 · 불안정 시험 · 작은 화면 결함
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-fb1`(main 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`. db:up 금지 · npm install 금지.
목업 = 사양(`docs/ux/mockups/*.html` + `assets/app.js`). 지적이 목업과 다르다고 판단되면 고치지 말고 근거와 함께 보고한다.

## 할 일(항목마다 RED → GREEN, 항목 id를 시험 제목에)
1. **F-614**(S-06 UX 작은 불일치 3 — 화면을 목업에 맞춤):
   - ④ 확정본 없을 때 띠 → 목업 model.html 2829 ‘v1은 … 보여 줄 내용이 없습니다.’(조사 ‘은/는’ 받침 처리 포함)
   - ② 결재 중 배지 → 목업 2842 · app.js 711 ‘v2 · 검토 중(DA 승인)’(결재 단계 이름 포함)
   - ① 역할 없는 tview에 `#ban-view` 띠 → 목업 106 · 433 조건대로 표시
2. **F-641** 표준 맞추기: 모델 맥락(e · a 쿼리)으로 들어온 뒤 진행 띠 필터 링크를 누르면 e · a가 남는 문제 — 띠 링크 목적지 쿼리로 이동 + 칩 동기화(목업 app.js 1878).
3. **F-645** 토스트 이동 단추 주소: 렌더링 전에 `new URL(to, location.origin)`으로 파싱해 같은 출처 앱 경로만 단추로(외부 · 프로토콜 상대 `//` · `javascript:` 등 · 정규화 경계는 단추 없음). 목업 app.js 3929.
4. **F-646** 단추가 있는 다른 토스트(실행 취소 등)도 목업 app.js 3728 · 3733대로 12초 + [닫기] + 초점 · 포인터 안에서 멈춤(706f의 hold를 단추 있는 토스트 기본으로). sticky 토스트 동작은 그대로.
5. **F-643** 시스템 전체 ERD(`/model?sys=1`) 영역 상자(.sys-area)가 0개 — 목업 model.html 시스템 ERD 해당 줄 · BH를 찾아 대조하고, 목업에 영역 상자가 있으면 그리게 고친다. 목업에 없으면 고치지 않고 보고.
6. 불안정 시험(시험만 고침 — 제품 코드 아님. 고정 대기 · 시간 의존을 findBy/waitFor 조건 기다림으로, 가짜 타이머면 순서 보장):
   - **F-634** `apps/web/test/dict-history-page.test.ts` [BH-dict-history-015]
   - **F-620** `apps/web/test/model-recover-page.test.ts` [TP2406r-01][BH-model-503]
   - **F-640** `apps/web/test/model-confirm-hidden.test.ts:293` — 캐시 우회 머리글을 해제를 일으킨 edit 응답의 요청에서 직접 확인(TP2604f-R4-01)
   - 고친 뒤 각 파일을 `VITEST_MAX_FORKS=2`로 **5번 연달아** 돌려 모두 통과(횟수 · 결과를 보고).
권한 영향: 권한표 변경 없음. ① `#ban-view` 띠는 열람 판정(canSeeDoc) 결과 그대로 — 볼 수 없는 내용이 띠 문구로 새지 않게.

검사(G1 — 속도 규칙 6, 명령마다 통과 · 실패 · 건너뜀 수):
- `npm run typecheck` · `npx tsc -p apps/web/tsconfig.json --noEmit` · `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web`(바뀐 앱 전체)
- 화면 확인 E2E: 맡은 파일 없음(F-614는 병합 뒤 조정자가 s06을 다시 돌린다).
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. trace:test · test:record 하지 않음. 시도는 3번 · 30분 안에서.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트로 파일 쓰기 금지).
금지: apps/web 밖 · 목업 · e2e/* · 잠금 파일 · npm install · PERMS.
보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · 항목(F)마다 고침 / 안 고침(근거) · RED→GREEN 증거 · 불안정 시험 5회 결과 · 스스로 정한 것.
