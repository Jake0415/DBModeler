# Orca 실행 안내 (Runbook)

> 2026-11-25 · 2026-12-01 일괄 구축용 갱신(§2-1 설정 점검 · §9 일괄 구축 시나리오 · 시험 [03-test-plan.md](03-test-plan.md))
> 규칙: [00-orchestration-plan.md](00-orchestration-plan.md) · 작업: [01-task-list.md](01-task-list.md) · 시험: [03-test-plan.md](03-test-plan.md) · 진행: [progress.md](progress.md)

## 1. 구조
- Orca에는 역할별 에이전트를 미리 등록하는 기능이 없다. 등록된 것은 **에이전트 종류**(Claude · Codex)뿐이고, **역할은 작업 지시서(spec)**로 정한다.
- 사람은 **조정자 하나**만 띄운다. 조정자가 작업마다 `orca orchestration worker-start`로 작업 에이전트를 띄우고(역할 지시서 + 모델 · effort), `worker_done` 보고를 받아 판정 · 병합한다. 작업 에이전트는 다른 에이전트를 띄우지 않는다(하위 에이전트 단계 = 1).

| 역할 | 지시서 | 에이전트 |
|---|---|---|
| 조정자 | [roles/coordinator.md](roles/coordinator.md) | Claude Opus 5.5 · high |
| 계약 담당 | [roles/contract.md](roles/contract.md) | Claude |
| BE 개발자 | [roles/be.md](roles/be.md) | Claude |
| FE 개발자 | [roles/fe.md](roles/fe.md) | Claude |
| 공동 편집 담당 | [roles/collab.md](roles/collab.md) | Claude Opus 5.5 · medium(수정 3회부터 high) |
| UX 담당 | [roles/ux.md](roles/ux.md) | Claude |
| 역할 시나리오 QA | [roles/scenario-qa.md](roles/scenario-qa.md) | Claude |
| 리뷰어 | [roles/reviewer.md](roles/reviewer.md) | Codex — **읽기 전용 터미널**(`codex -s read-only -a never …`, 조정자가 띄움) |
| QA | [roles/qa.md](roles/qa.md) | Codex |
| 권한 감사관 | [roles/rbac-auditor.md](roles/rbac-auditor.md) | Codex |

- 공통 규칙: [roles/_common.md](roles/_common.md) · 작업 지시서 양식: [roles/_spec-template.md](roles/_spec-template.md)
- 모델 · effort는 난이도에 따라 조정자가 매번 지정한다(계획 §3 · coordinator §4).

## 2. 처음 한 번 (설정 — 2026-11-25 완료)
| 항목 | 값 |
|---|---|
| Orca 에이전트 | Claude(기본 모델 Opus 5.5, 권한 전체 액세스) · Codex(기본, GPT-6.2-Sol, 권한 ‘대신 승인’, 인수 `-c windows.sandbox=unelevated`) |
| 오케스트레이션 | 켜짐 · 스킬 설치됨 · 하위 에이전트 최대 단계 1 |
| DBModeler 저장소 | 설정 스크립트 `worktree-env.ps1 -Seed -TestAccounts` · 아카이브 스크립트 `worktree-env.ps1 -Drop` · 설정 완료 뒤 에이전트 시작 · 기준 `origin/main` |
| CLI | Claude Code 2.1.332 · Codex 0.172.0 · `orca` 사용자 PATH |

## 2-1. 설정 점검 (일괄 구축을 시작하기 전 · 버전을 올린 뒤 매번)
2026-11-25에 한 번 맞춘 설정이 그대로인지 사람이 확인한다. 하나라도 다르면 고친 뒤 시작한다(조정자도 시작할 때 일부를 다시 본다 — coordinator §2).

| # | 확인 | 명령 · 위치 | 기대 |
|---|---|---|---|
| 1 | Orca 실행 · CLI | `orca status --json` | `app.running: true` |
| 2 | 오케스트레이션 · 스킬 | Settings → Experimental(Orchestration · CLI 켜짐), `orca skills get orchestration --full` | 안내가 나온다(없으면 `orca skills install --skill orca-cli --skill orchestration`) |
| 3 | 하위 에이전트 단계 | Settings → 오케스트레이션 | 최대 단계 1 · 완료된 워커 자동 닫기 켜짐 · 코디네이터 권한 승인 켜짐 (Orca 1.4.284부터 Heartbeat 설정 없음) |
| 3-1 | 버전 기준선 | [백엔드 01 §14](../arch/01-backend-architecture-v1.md) — 구축 시작 때 규칙 1(최신 안정 · LTS)로 다시 확인하고 표를 갱신 · 커밋, 적용은 T-P0-04 | 표 날짜가 구축 시작 주 |
| 4 | Claude Code 버전 | `claude --version` | 2.1.332 이상. 업데이트는 모든 CLI 세션을 닫고 `--allow-scripts`로(§7 첫 줄) |
| 5 | Codex 버전 · 샌드박스 | `codex --version` · Orca Codex 인수 | 0.171.0 이상 · 인수 `-c windows.sandbox=unelevated`(npm 업데이트 뒤 다시 적용) |
| 5-1 | Codex Security 플러그인 | `$null | codex plugin list`(PowerShell)에서 `codex-security@openai-curated-remote` | `installed` · 0.1.33 이상(없으면 `codex plugin add codex-security@openai-curated-remote`) — 보안 판정 역할(security-triage)의 `triage-finding` |
| 6 | 모델 4종 실제 응답 | `claude -p --model claude-opus-5-5 --output-format json "ping"` · `--model claude-fable-5-2` · `codex exec -m gpt-6.2-sol --sandbox read-only "ping"` · `-m gpt-6.2-astra` | 응답 모델 이름이 같고 경고 없음(‘Model metadata not found’면 중단) |
| 7 | 에이전트 권한 | Settings → Agents → Agent Permissions | Claude 전체 액세스 · Codex ‘대신 승인’. **리뷰어만** 읽기 전용 터미널로 띄움(coordinator §4). 권한 감사관 · QA는 `e2e/` 시험 코드를 쓰고 커밋하므로 쓰기 가능 Codex(기준 파일 `perm-matrix.json`은 고치지 않음) |
| 8 | 저장소 설정 스크립트 | Orca → DBModeler 저장소 설정 | 설정 `scripts/worktree-env.ps1 -Seed -TestAccounts` · 아카이브 `worktree-env.ps1 -Drop` · 설정 완료 뒤 에이전트 시작 · 기준 `origin/main` |
| 9 | Docker · 개발 DB | Docker Desktop 실행 → main에서 `npm run db:up` → `docker ps` | `neodb-dev-postgres` 실행 중 |
| 10 | main 상태 | `git status --short` · `git log origin/main -1` | **완전히 깨끗함** · 로컬 = origin. `trace:test`는 추적되지 않는 파일도 거부하므로 사람 개인 파일(예: 목업 zip · 루트 `model.html`)은 저장소 밖으로 옮기거나 `.git/info/exclude`(커밋되지 않는 로컬 제외 목록)에 적는다 |
| 11 | 목업 기준 스크린샷 · 상태 목록 | main에서 `node scripts/mockup-baseline.mjs --shots` | `e2e/baseline/mockups/*.png`(저장소 제외 — 조정자가 지시서에 절대 경로) · `screen-manifest.json` 갱신(추적 입력이라 **다음 줄보다 먼저**) |
| 12 | 기본 검사 | main에서 `npm ci` → `npm run build` → `npm test` → `npm run trace:extract` → (바뀐 파일 커밋 · push) → `npm run trace:check -- --phase P1 --gate start` | 모두 통과 |
| 12-1 | 저장소 스킬 · 브라우저 도구 | `npx playwright-cli --version` · `.claude/skills` · `.agents/skills`에 `tdd-workflow` · `playwright-cli` | 0.1.25 · 두 폴더에 같은 내용(playwright-cli를 올리면 `npx playwright-cli install --skills` · `--skills=agents`로 다시 만들고 커밋) |
| 13 | 사용량 | Orca 사용량 표시 | 98% 미만(2026-12-16, 넘으면 새 배정 중지) |

## 3. 실행할 때마다
0. **지시서가 main에 커밋 · push됐는지**: 새 worktree는 `origin/main`에서 만들어진다. `docs/impl/*`를 고쳤으면 먼저 커밋 · push(조정자도 시작할 때 확인한다).
1. **개발 DB 컨테이너**: main 체크아웃(`D:\project\DBModeler`)에서 `npm run db:up` (Docker Desktop 실행 중이어야 함). worktree에서는 실행하지 않는다.
2. **Orca**에서 DBModeler **기본 워크스페이스(main)**를 연다.
3. **새 에이전트 → Claude(CLI)**, 모델 **Opus 5.5**, effort **high**로 띄운다.
4. [coordinator-kickoff.md](coordinator-kickoff.md)의 프롬프트를 붙여 넣는다(‘이번 실행 목표’만 바꿈).
5. 조정자가 시작 전 확인(모델 · 버전 · DB · 사용량)을 보고하고 Run을 만든 뒤 작업 에이전트들을 띄운다. 사이드바에 작업별 worktree가 생긴다.

## 3-1. 빠짐없이 — 시험 · 요구사항 추적 (계획 §15 · [03-test-plan.md](03-test-plan.md))
- 시험 층(T1 정적 ~ T13 운영) · 관문(G1 작업 제출 ~ G7 최종 인수) · 단계별 범위 · 실패 처리는 [03-test-plan.md](03-test-plan.md)가 기준이다. **실행하지 않은 시험 · 건너뛴 시험 · 예상된 실패는 통과가 아니다.**
- 모든 기능 행(요구 · 화면 · 메타 규칙 · RBAC · 시나리오 · 목업 상태 · 화면 동작)이 `docs/impl/trace/requirements.json`에 있고, 테스트 이름의 `[ID]`로 연결된다.
- 조정자는 **단계 시작**에 `npm run trace:check -- --phase Pn --gate start`(전부 배정), **단계 끝**에 `npm run trace:test` → `npm run trace:check -- --phase Pn --gate end --report`(전부 통과)를 통과해야 넘어간다.
- 현황: `docs/impl/trace/coverage.md`(단계 끝마다 갱신).
- **E2E DB 초기화(T-P1-11c)**: worktree 시드(`worktree-env.ps1 -Seed -TestAccounts`) 뒤 `npm run e2e:db:reset -- --snapshot` 한 번 → 시나리오 · 권한 감사마다 `npm run e2e:db:reset`(fixture는 `scripts/e2e-db-reset-lib.mjs`의 `resetScenarioDb()`). 시드 · 마이그레이션을 다시 하면 `--snapshot`도 다시. main 관문은 `e2e:db:prepare`가 `neodb_gate_tpl`을 만들므로 `--snapshot` 없이 `npm run e2e:db:reset`(main 브랜치의 기본 체크아웃에서만). 종료 0 성공 · 2 거부(아무것도 안 바꿈) · 1 실행 실패.
- **E2E 일괄 실행(T-P1-01b — `npm run ci:e2e [-- --phase Pn]`)**: G3 묶음 통합 · G6 main 관문에서 `npm run ci` 다음에 실행한다(단계 끝 관문은 그 단계를 넘긴다, 기본 P1). 시작 전에 `.env`와 환경 변수의 두 DB 주소를 **각각** 기대 DB(worktree = 배정 DB, main = `neodb_gate`)와 대조하고 `current_database()`로 실제 접속을 확인하며, E2E 중 서버 접속 DB를 `pg_stat_activity`(PGAPPNAME)로 확인한다. 판정은 시험마다 — 실패 · `test.fail` · skip · fixme 0(배정 단계가 뒤인 MS fixme만 예외, 목록 보고) · 설정 프로젝트마다 실행 > 0. 서버는 Playwright webServer가 내리고, 남은 점유는 이번 실행 자손만 끄며 남의 프로세스는 보고만 한다. 결과: `playwright-report/ci-e2e.json`(가린 판). 이 체크아웃의 `API_PORT` · `WEB_PORT`에 서버가 떠 있으면 실패하니 먼저 끈다. main에서는 내부에서 `e2e:db:prepare`를 실행한다.

### 3-2. 관문(G6 · G7) 전 — 모의 IdP를 main에서 띄우기 (2026-12-14, D-157)
- 관문 시험 API는 모의 IdP 인증서(`infra/data/mock-idp/`)를 main 체크아웃 기준으로 읽는다. worktree에서 띄운 `neodb-sso-mail` compose 묶음이 있으면 먼저 내린다(작업 폴더 라벨로 확인).
1. main 루트(D:/project/DBModeler)에서 `docker compose -p neodb-sso-mail -f infra/dev/compose.sso-mail.yml up -d mock-idp-data mock-idp`.
2. 인증서는 처음 시작할 때 `D:/project/DBModeler/infra/data/mock-idp/`에 생긴다(saml-idp.pem · tls-ca.pem · tls-server.* · oidc-* — .gitignore).
3. 확인: `docker ps --format "{{.Names}} {{.Status}} {{.Label \"com.docker.compose.project.working_dir\"}}"`에서 mock-idp가 healthy이고 작업 폴더가 D:\project\DBModeler\infra\dev인지, `saml-idp.pem`이 있는지, `curl -sk https://localhost:18443/_mock/state`가 응답하는지.
4. main .env에 NEODB_SECRETS_DIR를 넣지 않는다. 넣으면 mockIdpServerEnv가 비켜 선다. 꼭 넣어야 하면 드라이브 글자 없는 경로(/project/DBModeler/infra/data/mock-idp)로 넣는다.

## 4. 사람이 보는 것
- **[progress.md](progress.md) 맨 위 ‘확인 필요’** — 자체 결정 · 보류. ‘응답’ 칸에 확인 / 뒤집기 / 방향 제시를 적고 조정자에게 “확인 필요 응답 반영하고 계속해”.
- Orca 알림(작업 끝 · 입력 필요) · 사용량 표시(98%면 조정자가 새 배정을 멈춘다).
- 작업 worktree의 브라우저로 화면을 직접 볼 수 있다. 역할별로 볼 때는 역할마다 브라우저 프로필.

## 5. 멈추기 · 이어 가기
- 멈추기: 조정자에게 “새 배정 멈추고 진행 중인 것만 마무리해”. 급하면 Orca에서 작업 worktree를 Sleep.
- 이어 가기: Orca를 다시 켜면 조정자 프롬프트를 다시 붙여 넣는다(목표만 바꿈). 조정자는 progress.md에서 이어 간다.
- 작업 worktree는 `orca worktree rm --worktree <선택자> --run-hooks --delete-branch`로 지운다. **`--run-hooks`가 있어야 아카이브 스크립트가 전용 DB를 지운다**(없으면 건너뜀 — 2026-11-25 확인). 이미 그냥 지웠다면 main에서 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Prune -Target <지운 worktree 경로>`로 그 하나만 정리한다. 보류 작업의 worktree는 지우지 않는다.

## 6. 직접 한 역할만 시험할 때 (조정자 없이)
```powershell
orca worktree create --name try-be --no-parent --agent claude --model claude-opus-5-5 --effort high --prompt "docs/impl/roles/_common.md 와 docs/impl/roles/be.md 를 따른다. 작업: <내용>"
```
보고 · 회차 · 병합은 사람이 직접 관리해야 한다.

## 7. 문제 해결
| 증상 | 확인 · 조치 |
|---|---|
| Claude 실행 시 “claude.exe를 찾을 수 없음” | `Documents\Codex\Tools\ClaudeCode\node_modules\@anthropic-ai\claude-code\bin`에 `claude.exe`가 없고 `.old.*`만 있으면 낡은 버전의 자동 업데이트 실패. 공식 `@anthropic-ai/claude-code-win32-x64` 최신 실행 파일을 넣는다(progress.md 기록 참고) |
| Codex 실행 때 관리자 권한 팝업 | Orca Codex 인수에 `-c windows.sandbox=unelevated`가 있는지 확인 |
| worktree 준비 실패 | 개발 DB 컨테이너가 꺼짐 → main에서 `npm run db:up`. 같은 이름 DB가 기록 없이 남아 있으면 그 worktree에서 `worktree-env.ps1 -Adopt` |
| `orca` 명령을 못 찾음 | 새 터미널을 연다(PATH는 새 셸부터) |
| 지운 worktree의 DB가 남음 | main에서 `worktree-env.ps1 -Prune -Target <그 worktree 경로>`(지정한 하나만, 폴더가 이미 없을 때만) |
| 보고 · 답장이 거부됨 | Windows에서는 `orca.exe orchestration send/reply`(`orca.cmd`는 거부) |


## 7-1. 무한 대기 막기 (2026-12-08, 사용자 지시)
> 근거: Codex 리뷰어(read-only 샌드박스)는 `orca orchestration brief` · `worker_done`이 `runtime_access_denied (EPERM)`으로 막혀 **끝나도 완료 알림이 오지 않는다**. 2026-12-08 리뷰 5건이 이미 끝났는데 조정자가 알림만 기다려 1시간 넘게 멈췄다.
- **리뷰어는 감시 스크립트로만 띄운다**: `bash docs/impl/tools/rv.sh <worktree> "역할: reviewer" <spec> <effort>`를 **백그라운드로 실행**한다. 스크립트는 ① 지시 원문을 터미널로 직접 보내고 ② 1분마다 codex 세션 기록(`~/.codex/sessions/<오늘>/rollout-*.jsonl`)에서 첫 줄 ‘치명 n · 높음 n …’ 보고를 찾고(`rvx.js`) ③ 찾으면 보고를 `$TEMP/rvr_<작업>.md`로 저장 · 터미널 닫기 · 리뷰 작업 completed 후 끝난다 → 백그라운드 끝남 알림으로 조정자가 깨어난다. 90분(`RV_MAXMIN`) 넘거나 터미널이 보고 없이 끝나면 그 사실을 출력하고 끝난다(이때도 깨어남).
- 리뷰어 첫 턴의 ‘Worker stopped without reporting … EPERM’ 알림은 정상(지시 원문을 받기 전 턴) — 무시한다. 리뷰어 터미널을 닫을 때 오는 같은 알림도 무시.
- 보고 원문은 화면 읽기(`terminal read` · `worker-read`)로 뽑지 않는다 — 잘린다. 항상 `rvx.js` 결과 파일을 쓴다.
- rv.sh 실패 코드: 4 = 핸들 · 작업 · 배정 중 하나라도 비어 시작 실패, 5 = 지시를 보내고 3분 안에 작업 시작이 안 보여 한 번 다시 보냈는데도 없음, 3 = 90분 넘음, 2 = 터미널이 보고 없이 끝남. **띄운 뒤 첫 출력(`tag= H= T= D=` · ‘전달 확인’)을 한 번 확인한다.**
- 경로 주의: Git Bash에서 `$TEMP`(C:\…)를 node 문자열에 그대로 넣지 않는다(백슬래시가 사라진다) — `cygpath -m`으로 바꾼 뒤 쓴다. 2026-12-08 이 버그로 리뷰 5건이 시작부터 실패한 채 약 40분을 잃었다.

### 7-2. 멈춤 막기 — 감독 · Stop 훅 (2026-12-08, 사용자 지시 ‘근본 방지책’)
> 근거: 위 두 번의 멈춤은 뿌리가 같다 — **조정자가 ‘알림이 올 것’이라는 가정 하나에만 기대어 턴을 끝냈다.** 알림이 안 오는 경우(EPERM · 스크립트 시작 실패 · 작업자 입력 대기)는 계속 새로 생기므로, 알림과 무관하게 조정자를 깨우는 장치를 두 겹으로 둔다.
1. **감독(상시 감시)** — `node docs/impl/tools/sup.js 30`을 **백그라운드로 항상 하나** 띄워 둔다. 1분마다 Run의 살아 있는 작업자와 터미널 화면을 보고, 사건이 생기면 바로 끝나 조정자를 깨운다.
   - E1 작업자 0명(다음 배정 · 병합 차례) · E2 입력 대기(권한 확인 · 선택지 · 질문) · E3 Claude 작업자 화면 20분 그대로 · E4 Codex 리뷰어 6분 그대로 + 입력 대기(보고를 썼거나 멈춤) · E5 orca 명령 3번 연속 실패.
   - 사건이 없으면 30분 뒤 상태 요약을 내고 끝난다(심장 박동 — 예전 `wd.sh 40`을 대신한다).
   - **깨어나면 사건을 처리하고 감독을 다시 띄운다.** 매 분 `$TEMP/neodb-sup.alive`에 생존 시각을 쓴다.
   - 2026-12-08 첫 가동에서 406g 작업자의 확인 요청(heredoc 명령)을 E2로 잡았다.
2. **Stop 훅(강제)** — `.claude/settings.local.json`의 Stop 훅이 `bash docs/impl/tools/stop-guard.sh`를 실행한다. main 체크아웃(D:/project/DBModeler)에서 생존 파일이 3분보다 오래됐으면 **턴 끝내기를 막고** ‘감독을 띄우라’고 돌려보낸다(같은 턴 두 번째부터는 경고만). 모든 일을 마쳐 감시가 필요 없을 때만 `$TEMP/neodb-sup.off` 파일을 만들어 끈다.
- 작업자 확인 요청 처리: 화면에서 명령 **전체**를 읽을 수 있고 위험하지 않을 때만 승인한다. 잘려서 다 볼 수 없으면 거절(`2`)하고, 파일은 Write/Edit 도구로 · 명령은 `cd` 없이 한 줄로 다시 하라고 터미널로 알려 준다.
### 7-3. 멈춤 막기 보강 — 외부 감시 · 감독 사건 추가 (2026-12-08, 사용자 지시 ‘1 ~ 3번 적용’)
> 근거: 감독 · Stop 훅은 **조정자 세션 안**에서만 돈다. 조정자 세션 자체가 멈추면(사용량 한도 · 감독 없이 턴 끝남 · 오류) 깨울 것이 없었다.
1. **외부 감시(조정자 밖)** — Windows 작업 스케줄러 `NeoDB-ExtWatch`가 10분마다 `node docs/impl/tools/ext-watch.js`를 한 번 실행한다.
   - 감독 생존 파일이 5분 안이면 아무것도 하지 않는다. 아니면 조정자 터미널(`$TEMP/neodb-coordinator.json` → 없으면 main 체크아웃의 가장 최근 터미널)의 마지막 출력 시각을 보고, 10분 넘게 조용하면 그 터미널에 ‘progress.md 이어서 할 일부터 계속 + 감독 다시 띄우기’를 보낸다(30분에 한 번만). **`[외부 감시 HH:MM]`으로 시작하는 입력은 이 스크립트가 보낸 것이다 — 지시대로 점검하고 이어 간다.**
   - 사용량 한도로 멈춘 경우 30분마다 다시 보내므로 한도가 풀리면 저절로 이어 간다.
   - 화면 끝이 선택지 · 권한 확인 · 로그인 대기이거나 claude가 꺼져 셸 프롬프트면 글을 보내지 않고 알림 창만 띄운다(사람이 봐야 함). Orca에 닿지 않을 때 · 조정자 터미널이 없을 때도 같다.
   - 기록 `$TEMP/neodb-extwatch.log`(깨움 · 알림만) · 마지막 실행 한 줄 `$TEMP/neodb-extwatch.last`. 시험: `EXT_WATCH_DRY=1 node docs/impl/tools/ext-watch.js`(보내지 않고 판단만 출력).
   - 등록: `schtasks /create /f /sc minute /mo 10 /tn NeoDB-ExtWatch /tr "conhost.exe --headless \"C:\Program Files\nodejs\node.exe\" D:\project\DBModeler\docs\impl\tools\ext-watch.js"` · 잠시 끄기: `$TEMP/neodb-sup.off` 파일(감독 · Stop 훅과 같이 꺼짐) 또는 `schtasks /change /tn NeoDB-ExtWatch /disable` · 지우기: `schtasks /delete /tn NeoDB-ExtWatch /f`. **구축을 다 마치면 지운다.**
2. **Stop 훅 보강** — 조정자가 아닌 세션은 막지 않는다(Claude 데스크톱 앱 세션 · `NEODB_NO_GUARD=1`로 띄운 세션). 같은 턴 두 번째 시도라 그냥 보낼 때는 `$TEMP/neodb-sup.unguarded`를 남긴다 → 외부 감시가 10분이 아니라 2분만 보고 깨운다. 감독이 시작하면 이 표시를 지운다.
3. **감독 보강** — 사건 두 가지 추가.
   - E6 작업자 부족: 작업 중인 worktree가 `MIN_WORKERS`(기본 4 — 속도 규칙 4)보다 적은 채 15분(`SHORT_MIN`). 30분에 한 번만 낸다. 사용량 98% · 계약 잠금 등으로 **일부러 줄였으면 `MIN_WORKERS=0 node docs/impl/tools/sup.js 30`** 으로 띄운다.
   - E7 한도 · 인증: 작업자 화면 끝 25줄에 사용량 한도 · 로그인 만료 · 폴더 신뢰 확인이 떠 있음.
   - Run ID는 `docs/impl/tools/RUN` 파일 한 곳(환경 변수 `NEODB_RUN`이 있으면 그것이 우선) — `sup.js` · `wd.sh` · `rv.sh`가 같이 읽는다. **Run을 새로 만들면 이 파일만 바꾼다.**

## 8. 확인된 동작 (2026-11-25)
- `orca worktree create --setup run`으로 만든 새 worktree: `node_modules`가 main과 접합 지점으로 공유, `.env` 복사, 설정 스크립트가 전용 DB 생성 · 마이그레이션 · 관리자 · 시험 계정 13개까지 성공.
- `orca agent launch`가 `--model` · `--effort`를 그대로 넘김(Claude Opus 5.5 max · Fable 5.2 high, Codex GPT-6.2-Sol 확인).
- 같은 브라우저 프로필의 탭은 쿠키 · 저장소를 공유, 프로필을 나누면 분리.
- `orca worktree rm --run-hooks --delete-branch`: 아카이브 스크립트가 돌아 전용 DB · 배정 기록 · 브랜치 · 폴더가 모두 정리됨. `--run-hooks` 없이 지우면 아카이브 스크립트가 돌지 않아 DB가 남음.

## 9. 일괄 구축 시나리오 (P0 → P6)
사람은 단계마다 조정자를 한 번 띄우고(또는 이어서 진행을 허용하고), 단계 끝 관문 보고를 확인한다. 각 단계의 작업 · 시나리오는 [01-task-list.md](01-task-list.md), 시험은 [03-test-plan.md](03-test-plan.md) §3.

| 순서 | 사람이 할 일 | 조정자 목표(킥오프 ‘이번 실행 목표’) | 멈추는 곳 · 확인 |
|---|---|---|---|
| 0 | §2-1 설정 점검 13항목 · progress ‘확인 필요’에 응답이 필요한 것이 없는지(아래 ‘시작 전 사람 결정’) | — | 점검 통과 |
| 1 | 조정자 띄우기(§3) | **P0 준비** — 시험 계획 §3 P0 줄(추적표 · 기준 스크린샷 · 시험 계정 · 권한표 기준 일치) 확인 · **도구 작업 T-P0-01 ~ 03 · 05**(러너 실패 · 목업 지문 · 태그 없는 실패 · 시험 결과 기록) 배정 · 병합 · P1 작업을 01-task-list §3대로 Run에 만듦 | P0 끝 보고 |
| 2 | — | **P1 기반 — T-P1-01 ~ T-P1-16**(T-P1-01b · 11a 포함) | 관문 G6(P1) 통과 · 역할별 로그인 → 메뉴 · 403이 목업과 같음 · 오프라인 설치 · 복원 리허설 |
| 3 | 묶음마다 결과 확인(선택) | **P2 W1 완주 — 묶음 ① → ② → ④-계약 → ③ → ④ → ⑤ → ⑥ → ⑦** | 관문 G6(P2) · S-18 한 데이터 완주 |
| 4 | — | **P3 W1 마무리** — 단계 시작 때 묶음을 작업으로 나눠 01-task-list를 갱신한 뒤 배정 | 관문 G6(P3) |
| 5 | — | **P4 관리 · 외부 계정** | 관문 G6(P4) · 29-rbac 시나리오 전체 |
| 6 | P5 시작 전: DB 카탈로그 C3 계약 · FB 미결 항목 결정 | **P5 W2** — DDL 가져오기 · 영역 이동 · 통합 보기 · DB 카탈로그 C1 ~ C3 등 | 관문 G6(P5) · S-21 · S-22 · 추출 SQL 실제 DBMS 실행 |
| 7 | 최종 인수 체크리스트(시험 계획 §6) 확인 | **P6 운영 준비** | 관문 G7 최종 인수 |

- **단계 사이 진행**: 킥오프의 ‘단계 사이’를 `단계마다 멈춤`(기본)으로 두면 조정자가 단계 끝 관문 뒤 요약을 보고하고 기다린다. `관문 통과 · 확인 필요 없음이면 이어서`로 두면 관문을 통과하고 새 ‘확인 필요’가 없을 때 다음 단계 목표로 스스로 넘어간다(관문 실패 · 보류 · 사람 결정이 생기면 멈춘다). **2026-12-06부터 `위임 — 관문 통과면 이어서`**: 멈추지 않는다 — 관문 실패는 고치며 계속, 민감 영역 · 사람 결정은 조정자가 결정(D-xxx)하고 사후 검토 목록에 올린다(계획 §6.2).
- **시작 전 사람 결정(progress ‘확인 필요’)**: 해당 단계 전에 답해야 하는 것 — 고객 피드백 FB-2 ~ FB-6 · FB-9 ~ FB-11 · FB-7a(업무 담당자 세부)와 FB-7의 권한표 변경 승인(P2 시작 전 권장 — 모델 상태 · 결재 화면에 걸림), DB 카탈로그 C3 계약(P5 전). 답이 없으면 조정자는 그 항목에 걸린 작업을 보류하고 나머지를 진행한다. 위임 모드에서는 보류 대신 추천안으로 결정하고 진행한다(고객 원본이 필요한 것은 자리만 두고 followups).
- **중간에 멈췄을 때**: §5. 조정자는 progress.md의 Run ID · 작업 표에서 이어 간다.
- **시험 결과 보기**: 단계 끝마다 `docs/impl/trace/coverage.md`(추적 통과 n / 전체 n) · progress 단계 요약 · `.trace/runs/<시각>/`(실행 결과 원본).
