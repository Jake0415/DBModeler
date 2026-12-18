# T-P6-G7E G7 전 묶음(D-198) 운영 — 운영 DB 계정 연결(F-1834) · 실제 nginx 큰 파일 올리기 확인(F-1580)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/worker · apps/api) + 운영(infra · scripts). 난이도 L2 · **도구 · 운영 작업(수정 2회까지)**. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-105. 먼저 `git checkout -B Jake0415/t-p6-g7e main`(`git log --oneline -1`이 65d793bb 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-105`(필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/* — packages/db 역할 · 마이그레이션 포함) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다**(지금 packages는 다른 작업이 쓰는 중). DB 역할 생성 · 권한이 packages/db에 있어 꼭 바꿔야 하면 그 부분 전에 `orca orchestration ask`로 묻는다(다른 부분은 계속).
- **비밀 값을 화면 · 로그 · 커밋 · 보고에 쓰지 않는다**(비밀번호는 비밀 파일 경로 · 변수 이름만). 실제 운영 서버 · 외부 서비스에 접속하지 않는다. `infra/`를 재귀 grep하지 않는다(필요한 파일만 이름으로).
- **실제 nginx 확인(2번)은 시작 직전 여유 메모리 7GB 이상일 때만**(5GB가 아니라 7GB). 미만이면 1분 뒤 다시, 세 번 미만이면 그 확인은 건너뛰고 보고(건너뜀은 통과가 아니다). docker 재시작 · 기존 컨테이너(개발 DB 등) 건드리기 금지 — 확인용 컨테이너는 이 작업이 띄운 것만 띄우고 끝나면 지운다.
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md` 표, `docs/impl/followups.md`의 F-1834 · F-1580 행.

## 항목
### 1. F-1834 — 운영 DB 계정 연결(높음 · 보안)
- 남은 일(T-P6-201 보고): neodb_ops_worker LOGIN · 비밀번호(비밀 파일) · `OPS_DATABASE_URL`을 compose(`compose.prod.yml`)에 연결, `OPS_READYZ_URLS` · `OPS_TLS_URL` · `OPS_HOST_SUMMARY` 설정 자리, worker 설치 스크립트가 ops.check · ops.retention 큐를 등록하게(worker:install 다시), worker 연결 예산 37 → 39 수치, 설치 매니페스트(서비스별 기대 버전 · 스키마 호환 범위 — TP6201-09).
- 기준: 기존 비밀 파일 방식(다른 DB 역할과 같은 모양 — `_FILE` 변수 · 권한 0600 등)을 그대로 따른다. ops_worker는 필요한 최소 권한(기존 정의)만 — 권한을 넓히지 않는다.
- 문서 수치(연결 예산 37 → 39)가 docs/arch · docs/ops 등에 있으면 그 파일은 바꿔도 되지만 docs/impl은 안 된다(보고에 적으면 조정자가 고침).
- 시험: worker 단위 · 통합(OPS_DATABASE_URL 있을 때 ops 연결 사용 · 없을 때 기존 동작/명확한 오류) · 설치 스크립트 정적 시험(큐 등록 · compose 변수 · 비밀 파일 참조 — 값 없음) RED → GREEN.
### 2. F-1580 — 실제 nginx로 큰 파일 올리기(높음 · 운영)
- 정적 검사 · 기동 검사는 T-P6-G6B5 수정 1이 이미 했다. 남은 일: **실제 nginx를 띄워** dbcat 미리보기 올리기 경로로 100 MiB 멀티파트가 API(또는 API를 흉내 낸 작은 받는 서버)에 닿는지, 일반 API 경로는 2 MiB 제한(413)이 그대로인지 확인한다.
- 방법: 이 worktree의 `infra/nginx/nginx.conf`를 그대로 쓰는 nginx 컨테이너 + 받는 쪽(로컬 API 또는 받은 바이트 수만 답하는 작은 서버)을 이 작업 이름의 compose 프로젝트로 띄워 curl로 확인 → 결과(HTTP 코드 · 받은 바이트)를 보고 → 내린다. 재현 가능한 시험 스크립트(`scripts/` 아래, 기본 시험 묶음에서는 빠지게 — 명시 실행만)로 남긴다.
- 설정이 틀렸으면 nginx.conf를 고치고 다시 확인.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 앱 · scripts vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 바꾼 worker 관련 통합 파일 하나씩 · 2번 실제 nginx 확인(7GB 이상) · 바꾼 파일 커버리지 80%(셸 · 설정 파일 제외) · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 항목별 표(남은 일 하나하나 — 한 일 · 파일 · 시험 · 결과 / 못 한 일과 이유) · 비밀 처리 방식 · nginx 확인 결과(코드 · 바이트) · 띄웠다 내린 컨테이너 목록.
