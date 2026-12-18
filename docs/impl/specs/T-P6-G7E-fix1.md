# T-P6-G7E 수정 1 — 리뷰 1 높음 2(기존 설치 역할 맞춤 · 스키마 수준 점검 권한)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 운영(infra · scripts · apps/worker ops). 모델 claude-opus-5-5 · medium · **수정 1**(도구 · 운영 작업 — 수정 최대 2회). worktree t-p3-105, 브랜치 Jake0415/t-p6-g7e(지금 HEAD 64808e8d에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7E.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7e.txt · 작업자 보고(앞 회차): C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7e.md
- **공용 패키지(packages/*, packages/db/migrations 포함) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.** 마이그레이션이 꼭 필요하다고 판단되면 고치지 말고 orca orchestration ask로 조정자에게 묻는다. **비밀 값은 화면 · 로그 · 커밋 · 보고에 쓰지 않는다.**

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7E-01 높음** `infra/neodb.sh:500` · `cmd_install`(810 ~ 855) — 설치 홈 · 같은 compose 프로젝트가 있으면 사전 검사에서 끝나 **기존 설치는 sync_roles에 닿지 못한다**. 새 설치도 게시 뒤 DB 기동 · 역할 맞춤이 실패하면 다음 install이 같은 검사에서 막힌다.
   - 고침: 기존 설치에 역할 맞춤(neodb_ops_worker 로그인 · 비밀)을 적용하는 길을 만든다(예: install이 같은 버전 · 기존 설치를 알아보고 역할 맞춤 · 재기동으로 이어 가기, 또는 명시 하위 명령 — 기존 명령 체계 · 복원 절차 문구와 맞게, 고른 방식과 이유를 보고). 실패한 설치를 이어 실행할 조건을 둔다. **역할 맞춤이 실패하면 전체 기동을 하지 않고 멈추고 알린다.**
   - 시험: 기존 설치에 적용 · 역할 맞춤 실패 뒤 다시 실행 · 실패 시 전체 기동 안 함(정적 · 스크립트 단위 시험 — 기존 neodb.sh 시험 방식).
2. **TP6G7E-02 높음** `apps/worker/src/ops/measure.ts:223` — 점검 연결(neodb_app)이 drizzle.__drizzle_migrations를 읽을 권한이 없어 오류가 null로 처리 → 스키마가 범위를 벗어나도 못 잡고 늘 ‘확인 안 됨’.
   - 고침: 마이그레이션 기록의 기존 권한(0002_db_roles.sql:52)은 넓히지 않고, 점검 쪽에 **적용 수준만** 읽히게 한다 — 권장: 점검을 운영 역할 연결(OPS_DATABASE_URL, neodb_ops_worker)로 읽고 그 역할에만 필요한 최소 SELECT를 infra 역할 스크립트(10-roles.sql)에서 준다. 권한 오류는 null로 삼키지 말고 ‘확인 안 됨 + 이유’로 구분한다.
   - 시험: 운영과 같은 권한(실제 역할)으로 일치 · 불일치 둘 다 판정하는 통합 시험(apps/worker/test/integration/ops.test.ts), neodb_app으로는 여전히 기록을 못 읽음.
- 중간 03 ~ 05는 고치지 않는다(followups F-1938 ~ F-1940).

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/worker/test scripts/test --exclude scripts/test/release-bundle.test.ts` · 통합 `apps/worker/test/integration/ops.test.ts`(5GB 이상) · neodb.sh를 바꾸면 release-bundle 시험에서 관련 묶음 · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 1’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
