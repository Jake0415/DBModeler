# T-P5-G6F1 P5 G6 1회차 통합 시험 실패 3건

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 계약 담당 + 공동 편집(docs/impl/roles/contract.md · collab.md) — packages/db/test · apps/collab.
- worktree t-p3-103. 먼저 `git checkout -B Jake0415/t-p5-g6f1 main`(`git log --oneline -3`에 514390d4 이후인지 확인). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- **지금 main에서 P5 G6 관문(분리 프로세스, Playwright 단계)이 돌고 있다.** main 체크아웃 · neodb_gate DB · main .env를 건드리지 않는다. **통합 시험 실행은 조정자가 메시지로 알린 뒤에만**(그 전에는 원인 조사 · 코드 읽기 · 수정 · typecheck · lint까지). 백그라운드 대기 감시를 띄우지 말고 그대로 기다린다(메모리 부족으로 꺼짐).
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 실패(G6 run 폴더 D:/project/DBModeler/.trace/runs/2026-12-16T03-08-46-517Z/integration.json)
1. apps/collab/test/integration/p5-412.test.ts — ‘[D-175][P5A-2] 기본 설정 — 다른 시스템(FIN) 원본 참조 사본은 거부’ AssertionError: expected 1 to be +0. T-P5-412 작업자 worktree에서는 통과했다 — 관문 환경(main .env · 관문 DB neodb_gate · 시드 · 다른 시험과의 순서 · 공유 상태)에서 왜 다른지 원인을 찾는다. **제품이 거부를 못 하는 것(보안 회귀)인지, 시험 준비가 환경에 기대는 것인지 먼저 가린다** — 제품 결함이면 apps/collab에서 고친다.
2. packages/db/test/integration/p3-301-upgrade.integration.ts — ‘0029 → 0030 업그레이드 — appr.doc_items 행도 값도 그대로’ 기대 14칸 · 실제 15칸. 뒤 마이그레이션이 칸을 더해 기대가 낡은 것인지 확인하고(어느 마이그레이션 · 칸), 업그레이드 보존 단언을 약하게 하지 않는 방식(비교 칸을 0030 시점 칸으로 고정 등)으로 고친다.
3. packages/db/test/integration/p5-402-w2.integration.ts — ‘[BH-model-552] outbox 토픽 model.lib_changed는 아직 쓸 수 없다’ 기대 '23514 events_topic_ck' · 실제 'ok'. 뒤 작업(404 · 407 등)이 토픽을 켰는지 확인(어느 마이그레이션 · 커밋)하고, 켜졌으면 시험을 지금 사양(토픽 사용 가능 + 발행 · 처리기 존재)에 맞춘다. 켜면 안 되는데 켜졌으면 보고.
- 각 실패의 원인 · 근거(파일:줄 · 커밋)를 보고에 적는다.

## 범위(쓰기 허용)
packages/db/test/** · apps/collab/** (마이그레이션 · packages 소스를 바꿔야 하면 멈추고 ask). 금지: apps/web · apps/api · e2e/* · 목업 · docs/* · package.json · main 병합/push.

## 제출(G1)
npm run typecheck · npm run lint · 고친 통합 시험 파일 3개(조정자 알림 뒤) · apps/collab vitest — 명령마다 통과 · 실패 · 건너뜀 수. 끝나면 커밋하고 `worker_done`. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
