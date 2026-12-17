# T-P6-301 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-301 공동 편집① 여러 인스턴스 · 이동 막기 · 남은 정합성(apps/collab)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 공동 편집(docs/impl/roles/collab.md) — apps/collab만.
- worktree t-p3-109. 먼저 `git checkout -B Jake0415/t-p6-301 main`(f3082afd 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`.
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L3(제품 작업).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: 101(packages 계약 — t-p3-107) · R01 · R02 · R03(e2e) · 701(infra) · 403(apps/web). **packages/*는 101 몫 — 이 작업은 건드리지 않는다**(공용 패키지 변경이 꼭 필요하면 고치지 말고 보고).
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.
- 작업 나눔: docs/impl/p6-plan.md. **followups 행은 ID로 docs/impl/followups.md에서 직접 읽는다**. 각 행마다 결과(고침 · 이미 고쳐짐 · 못 고침 — 이유와 추천안)를 보고에 적는다.

## 고칠 것(followups)
- **여러 인스턴스 이동 막기**(D-162): F-1609(이동 중 편집 막기가 프로세스 메모리에만 — 재시작 · 여러 인스턴스에서 유실) · F-1615(tx.ts:172) · F-1616(move-recover.ts:222) · F-1617(move-hold.ts:72) · F-1628(move-run.ts:73). 막기 상태를 DB(기존 표 · 잠금 — 새 마이그레이션이 필요하면 고치지 말고 설계안 보고)나 주기 확인으로 인스턴스 사이에 맞춘다.
- F-1674(run.ts:110 원본 조회 기한) · F-1701(sec-audit.ts:158 참조 사본 실체화 속성 ID 재사용) · F-1730(import-excel.ts:87 DB 카탈로그 가져오기 엔터티 cls) · F-544(30일 넘은 자동 시점을 하루 하나로) · F-1415(collab 쪽 SESSION_IDLE_MIN 최소값을 api와 같게) · F-1123(COLLAB_UNLOAD_IDLE_MS 최소값 검증 > 0 — 기본 60초는 그대로).

## 범위(쓰기 허용)
apps/collab(src · test). 금지: packages/*(101 몫) · apps/api · apps/web · apps/worker · 목업 · docs/* · package.json · 마이그레이션.

## 제출(G1)
npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/collab` · 관련 통합 시험(이동 · 복구 · 일괄) — 통과 · 실패 · 건너뜀 수, RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 못 고친 행 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + opus-5-5 medium · 처음.
