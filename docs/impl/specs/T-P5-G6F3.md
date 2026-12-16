# T-P5-G6F3 P5 G6 1회차 실패 — 알림 · 메일이 오지 않음(BH-login-027 · BH-mypage-040 · F-1709)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: BE(docs/impl/roles/be.md) — apps/api · apps/worker.
- worktree t-p3-104. 먼저 `git checkout -B Jake0415/t-p5-g6f3 main`(514390d4 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L3.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 메일 시험 서버(mailpit) · 모의 IdP는 main에서 이미 떠 있다 — 컨테이너를 재시작하지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 952(e2e, t-p3-102) · G6F1(apps/collab, t-p3-103) · G6F2(e2e fixtures · states, t-p3-101) · G6F4(apps/web, t-p3-105). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## G6 1회차 결과(실행 폴더 D:/project/DBModeler/.trace/runs/2026-12-16T03-08-46-517Z/playwright.json · 로그 %TEMP%/g6p5-test.log)
1. e2e/behaviors/p4-307-notice-mail.spec.ts:127 [BH-login-027] — `메일이 오지 않았습니다 — 받는 사람 tadm@test.localhost`(e2e/fixtures/mailpit.ts:52). 같은 묶음 191 · 209 건너뜀.
2. e2e/behaviors/p4-204-mypage.spec.ts:178 [BH-mypage-040] — 앱 알림을 끈 종류는 안 오고 다시 켜면 와야 하는데 202줄 `expect(true)` 실패(다시 켠 뒤 알림이 오지 않음으로 보임). 직렬 묶음 13건 연쇄 건너뜀.
3. followups F-1709: 결재 알림이 E2E 환경에서 만들어지지 않음(worker를 띄워도 0건).
- 두 시험 모두 P4 G6에서는 통과했다 → P5 병합 중 회귀일 가능성. 먼저 원인을 가린다: ① 알림 · 메일을 만드는 경로(api outbox · worker 작업 · 알림 끔 설정 판정)의 P5 변경(P4 G6 실행 기준 a4a70ce8 이후 — `git log --oneline a4a70ce8..main -- apps/api apps/worker` 등으로 범위를 좁힌다) ② trace:test E2E 환경에서 worker가 떠 있는지 · 메일 설정(.env) ③ 시험 순서 의존.

## 할 일
- 원인을 재현(위 두 시험 파일 하나씩)하고 고친다. 제품 회귀면 apps/api · apps/worker에서 고치고 통합 시험(RED → GREEN)을 더한다. E2E 환경(시험 도구 · 설정) 문제면 고칠 곳이 범위 밖일 수 있다 — 고치지 말고 근거(파일:줄)와 추천안을 `orca orchestration ask`로 조정자에게.
- F-1709(결재 알림 0건)가 같은 원인이면 함께 닫고 보고에 적는다.

## 범위(쓰기 허용)
apps/api · apps/worker · apps/api/test · apps/worker/test. 금지: apps/web · packages/* · 목업 · docs/* · e2e/*(필요하면 ask) · package.json.

## 제출(G1)
npm run typecheck · npm run lint · 바뀐 앱의 vitest(`VITEST_MAX_FORKS=2 npx vitest run <경로>`) · 관련 통합 시험(파일 지정) · E2E 두 파일 하나씩 `--workers=1` — 명령마다 통과 · 실패 · 건너뜀 수. RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(원인 · 고친 위치 · 시험 수 · 남은 것 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
