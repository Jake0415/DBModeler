역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md(G6F12 행), 장부 docs/impl/g6b-ledger.md의 G6B07(BH-model-528 · 530 ~ 534) · G6B12(BH-system-019 · 076 · 077) 행, G6F12b 완료 보고의 ‘G6F12c에 넘길 것’(조정자가 시작 때 붙인다)
작업: T-P2-G6F12c 작성 상태(FB-3) 화면 — 모델 화면 작업 완료 표시 · 풀기 + 시스템 홈 영역 카드 배지 · 상태 칩
난이도: L3
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 t-p2-g6f12c(main 기준 — G6F12 · G6F12b 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts` — 공통표준 판 중복(23505)으로 멈추면 `-Reset -Seed -TestAccounts`로 다시(이 worktree DB만, F-679). db:up 금지 · npm install 금지.

## 합격 시험(보강 E2E — 아직 main에 없음, D-027)
- 브랜치 `Jake0415/t-p2-g6b07`의 `e2e/**/g6b07*`(BH-model-528 · 530 ~ 534) · `Jake0415/t-p2-g6b12`의 `e2e/**/g6b12*`(BH-system-019 · 076 · 077). `git show <브랜치>:<경로>`로 읽거나 `git checkout <브랜치> -- <경로>`로 worktree에만 가져와 돌린다 — **가져온 시험 파일은 커밋하지 않는다.**
- 시험 기대가 목업과 다르면 시험에 맞추지 말고 목업에 맞춘 뒤 보고에 ‘시험을 고쳐야 하는 행’으로 적는다.

## 기준(목업 = 사양)
- `docs/ux/mockups/assets/app.js` 694(WORK_NAME) · 703 ~ 719(workState · workLabel · workSet · workTouch).
- `docs/ux/mockups/model.html` 44(#work-done) · 327 ~ 344(작업 완료 표시 · 풀기 · 확인 창 · 다른 곳에서 바뀜 · 저장 안 된 편집이면 막음).
- `docs/ux/mockups/system.html` 39(상태 칩 6개) · 115(areaView) · 150 ~ 152(영역 표 배지 · 테이블 수 · 담당 · 신청일).

## 할 일
1. **모델 화면 버튼(#work-done)**: 이름 · 모양 · 자리 · 누름 상태는 목업 그대로. 판정 · 이름은 `@neodb/rules workLabel` · `canSetWork`만 쓴다(화면에서 다시 계산하지 않는다).
   - 누르면 확인 창 → `PUT /areas/{areaId}/versions/{ver}/work`(생성 클라이언트) 본문 `{ st, expectRev }`. expectRev = 지금 화면이 가진 `work.rev`(기록 없으면 0).
   - 저장 안 된 편집이 있으면 막고 목업 문구를 보인다.
   - 409 `CONFLICT_STALE_REVISION`: ‘다른 곳에서 작성 상태가 바뀌었습니다’ + detail.work로 화면 값을 바꾼다. 409 `LOCK_HELD` · `CONFLICT_STATE`: 버전 상태를 다시 읽는다(잠금 배지가 우선).
   - 권한: `model.edit`이 없으면 **숨김**, 있는데 잠김 · 보관이면 **흐리게 + 이유**(목업 문구 · `packages/rules` 판정 이유). 403이면 실패 알림.
   - 결재 중 · 확정이면 버튼 대신 목업의 잠금 표시(검토 중(단계) · 확정 v<n>).
2. **시스템 홈**(apps/web/src/pages/system): 영역 표의 배지 · 테이블 수 · 담당 이름 · 신청일과 상태 칩 6개(전체 + 다섯 상태)를 응답의 `version.work` · `tables` · `ownerName` · `reviewStep` · `submittedAt`으로 그린다 — `workLabel(version.work, { state, ver, step: reviewStep }, tables)`. 칩 수 · 걸러 내기 · 빈 상태 문구는 목업 그대로. 지금 `areaRules.ts`의 임시 추정은 이 값으로 바꾼다.
3. 다른 화면(확정 신청 패널 `model-confirm/*`)이 작성 상태를 따로 추정하고 있으면 같은 함수로 맞춘다 — 그 파일을 다른 작업(G6F02)이 고치는 중이면 고치지 말고 보고에 적는다.

## 원칙
- `apps/web`만. 목업 · `packages/*` · `apps/api` 금지. 칸 · 함수가 모자라면 `orca orchestration ask`.
- 색 · 간격 · 글자는 디자인 기준(docs/ux/01-design-guide.md) · 기존 공용 컴포넌트. 새 색 값 금지.
- 잠금 파일 · npm install · main 병합/push 금지.

## 검사(G1 — 속도 규칙 6)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web`(바뀐 경로)
- 합격 시험: 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분) 뒤 파일 하나씩 `npx playwright test <파일> --workers=1`(필요하면 `-g`로 맡은 행만). 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · worker · 브라우저를 끈다.
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. **trace:test · test:record 하지 않음.** 시도는 3번 · 30분 안에서.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · 행별 결과 표(통과 / 실패 + 원인 · 고칠 곳) · TDD 증거 · 권한 표(역할별 숨김 · 흐림 · 허용) · 스스로 정한 것 · 시험을 고쳐야 하는 행 · 다른 작업 몫으로 남은 행.
