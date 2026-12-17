# T-P6-701 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-701 운영 compose 완성 — collab · worker 서비스, 이미지 · 설정(도구 작업)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 계약 담당(infra) — docs/impl/roles/contract.md. 먼저 읽기: docs/arch/03-infrastructure-design-v1.md §5 · §11 · §14, docs/arch/01-backend-architecture-v1.md §13.7 · §13.9, specs/T-P1-15a.md(설치 묶음 앞 작업).
- worktree t-p3-104. 먼저 `git checkout -B Jake0415/t-p6-701 main`(dfe1a0d2 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`.
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L4.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: T-P6-R01 ~ R03(e2e 시험 파일) · R04(apps/collab · packages/model-doc) · 701(infra) · 403(apps/web) · 203(apps/api) · 601(scripts 시험 도구). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.
- 작업 나눔: docs/impl/p6-plan.md. **followups 행은 ID로 docs/impl/followups.md에서 직접 읽는다**(grep "^| F-xxx ").
- 각 followup마다 결과를 보고에 적는다: 고침(위치 · 시험) / 이미 고쳐짐(근거) / 못 고침(이유 — 범위 밖 · 결정 필요). 결정이 필요한 것은 추천안과 함께 보고만 한다.

## 고칠 것(followups — 도구 작업, 수정 2회까지)
- **F-528(높음)**: 운영 compose(infra/compose.prod.yml)에 collab · worker 서비스가 없다 — 운영에서 공동 편집 · 배치가 동작하지 않는다. Dockerfile(infra/docker) · compose 서비스 · 건강 검사 · 환경 변수 · 의존 순서를 api와 같은 방식으로 추가.
- F-1196(Dockerfile model-doc 복사) · F-494(collab 환경 변수 목록) · F-1038 · F-1024(공식 ERD 서버 Chromium + 한글 글꼴 이미지, ERD_RENDER_SECRET 등 설정) · F-991 · F-1153(nginx 거친 SSE — 버퍼링 끄기 · 시간 제한) · F-1054(인쇄 토큰: nginx 로그에서 rt 가리기로 닫음).
- .env.example · 설치 묶음 내용(release-bundle-lib)에 새 서비스 · 이미지 · 설정을 반영.

## 범위(쓰기 허용)
infra/compose.prod.yml · infra/docker/* · infra/nginx/* · scripts/prod-* · scripts/release-bundle-lib*(+ 그 시험) · .env.example. 금지: infra/neodb.sh · infra/release/INSTALL.md(702 몫) · apps/* · packages/* · e2e · docs/*.
- Docker는 이 작업 이름이 붙은 compose 프로젝트 · 볼륨 · 이미지 태그만 만든다(개발 DB 컨테이너 neodb-dev-postgres · 관문 DB · 다른 프로젝트 건드리지 않음). 끝나면 만든 컨테이너 · 볼륨 · 이미지 태그를 지운다.

## 제출(G1)
npm run typecheck · npm run lint · 바꾼 scripts 시험 vitest · `docker compose -f infra/compose.prod.yml config` 통과 · **설치 묶음 시험(scripts/test/release-bundle.test.ts, 약 30분)은 여유 메모리 5GB 이상일 때 한 번**(통과 · 실패 · 건너뜀 수, 메모리가 모자라 못 돌렸으면 그렇게 보고). 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + opus-5-5 medium · 처음.
