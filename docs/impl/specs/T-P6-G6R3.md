# T-P6-G6R3 G6 2회차(마지막) 전 재발 위험 줄이기 — DB 복원 뒤 세션 회수 표 다시 동기화 대기 · 진행 띠 일시 오류 다시 읽기

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E 준비(e2e) (+ 필요하면 apps/api 최소). 난이도 L2 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-102. 먼저 `git checkout -B Jake0415/t-p6-g6r3 main`(`git log --oneline -1`이 2326bf9a 이후 — T-P6-G6R2 병합 포함). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-102`(기존 DB 이름 그대로).
- **공용 패키지(packages/*) · 마이그레이션 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 보고만.
- 근거: T-P6-G6R2 작업자 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g6r2.md(항목 2 · 3 · 6) · 리뷰 1 의견 D:/project/DBModeler/docs/impl/reviews/T-P6-G6R2-review.md ‘G6 마지막 회차 전 재발 위험’. G6 1회차에서 p4-g6s5-confirm:70 · rbac/p4-matrix:98(401 SESSION_REVOKED) · s18-first-standardize:822(BH-model-472 진행 띠)가 실패했고 단독으로는 재현되지 않았다. G6 2회차는 마지막이라 재발 위험을 미리 줄인다.

## 항목
### 1. DB 복원 뒤 세션 회수 표(시험 환경 — 401 SESSION_REVOKED)
- 후보 원인(리뷰 확인): E2E 파일 시작 · 끝의 DB TEMPLATE 복원(DROP WITH FORCE)으로 `sess_rev`가 낮아져도, 살아 있는 API의 메모리 회수 표(SessRevTable — `apps/api` sess-rev.listener.ts · session.service.ts:181)에 앞 파일이 올린 rev가 남는다. 리스너가 다시 붙어 resync하기 전에 새로 로그인하면 빠른 거부로 401.
- 고침(시험 환경 쪽 먼저): DB 복원 도우미(e2e 준비 · 픽스처)가 복원 뒤 **API 리스너의 다시 동기화가 끝난 것을 확인한 뒤** 다음 시험으로 넘어가게 한다. 확인 방법이 없으면(예: readyz에 리스너 상태가 없음) API에 **시험 환경에서만 켜지는** 최소 확인 경로를 두거나, 복원 직후 API에 회수 표 다시 읽기를 요청하는 기존 경로를 쓴다. 운영 동작(빠른 거부 설계 — sess-rev.listener.ts:153)은 바꾸지 않는다. 새 경로를 만들면 운영에서 꺼져 있음을 시험으로 보인다.
- 재현 시도: p4-307-expiry → (복원) → p4-g6s5-confirm → p4-matrix를 이어서 + 복원 직후 바로 로그인하는 짧은 재현 시험(가능하면 RED). 재현이 안 되면 대기 추가의 근거(코드 경로)만 보고하고 대기는 넣는다.
### 2. 진행 띠 다시 읽기(FE — BH-model-472)
- `apps/web/.../ModelFlowBand.tsx:24-25 · 68-79`: std-align 머리를 3초 × 10번(30초)만 다시 읽고, `retry: false`라 첫 조회가 일시 오류(503 · 네트워크)로 null이면 같은 화면에서 다시 읽지 않아 띠가 끝내 숨는다.
- 고침: 일시 오류(503 · 네트워크 · 시간 초과)는 같은 화면에서 제한적으로 다시 읽는다(간격을 늘리며 몇 번 — 숫자는 근거와 함께). building · stale이 30초를 넘는 경우도 띠가 사라지지 않게(목업 · `docs/ux/02-flows.md:431` 기준 — 진행 중이면 띠 유지) 다시 읽기 한도를 사양에 맞춘다. 화면을 닫으면 멈춘다. 권한 오류(401 · 403)는 다시 읽지 않는다.
- 시험: web 단위(첫 조회 503 → 다시 읽어 띠 보임 · building 30초 넘어도 띠 유지 · 403은 다시 읽지 않음 · 화면 닫으면 멈춤) RED → GREEN. E2E는 s18-first-standardize 파일만 다시.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 경로 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · API를 바꿨으면 관련 통합 파일 하나씩 · E2E는 p4-307-expiry → p4-g6s5-confirm → rbac/p4-matrix 이어 돌리기 한 번 + s18-first-standardize 하나(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 항목별 표(원인 근거 file:line · 고침 · 시험 · 결과).
