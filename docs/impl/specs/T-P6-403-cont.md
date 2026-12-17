# T-P6-403 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-403 FE 화면 정리 — 미룬 화면 followups(목업 기준)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(docs/impl/roles/fe.md) — apps/web.
- worktree t-p3-105. 먼저 `git checkout -B Jake0415/t-p6-403 main`(dfe1a0d2 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`.
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: T-P6-R01 ~ R03(e2e 시험 파일) · R04(apps/collab · packages/model-doc) · 701(infra) · 403(apps/web) · 203(apps/api) · 601(scripts 시험 도구). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.
- 작업 나눔: docs/impl/p6-plan.md. **followups 행은 ID로 docs/impl/followups.md에서 직접 읽는다**(grep "^| F-xxx ").
- 각 followup마다 결과를 보고에 적는다: 고침(위치 · 시험) / 이미 고쳐짐(근거) / 못 고침(이유 — 범위 밖 · 결정 필요). 결정이 필요한 것은 추천안과 함께 보고만 한다.

## 고칠 것(followups — 목업 = 사양)
F-502 · F-503 · F-504 · F-517 · F-1185 · F-1191 · F-1192 · F-1673 · F-1679 · F-1681 · F-1683 · F-1684 · F-1686 · F-1720.
- 목업(docs/ux/mockups/*.html + assets/app.js)과 다른 점만 목업대로 고친다. 권한 영향(숨김 · 흐리게+이유)이 있으면 PERMS 그대로 쓴다(packages/rules는 바꾸지 않음).
- F-1192 등 산출물 문구가 apps/worker 몫이면 고치지 말고 보고(205 몫).

## 범위(쓰기 허용)
apps/web(src · test) · 이 작업 followup에 직접 닿는 e2e/behaviors 파일(단 R01 ~ R03이 맡은 dictionary-p3cov* · outputs-p3 · outputs-p5-302 · model-g6b06 · rbac/* · req-g6b16-* · std-import-g6b14-* · term-wizard* · scenarios/*는 금지). 금지: packages/* · apps/api · 목업 · docs/* · package.json.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/<바꾼 시험>` · 바꾼 화면을 거치는 E2E 파일만(`--workers=1`) — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거. 끝나면 커밋하고 `worker_done`. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
