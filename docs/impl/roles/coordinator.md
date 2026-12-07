# 역할: 조정자 (Coordinator)

> 모델: **Claude Opus 5.5 · high 고정**. Orca에서 사람이 띄우는 유일한 에이전트이고, 작업 에이전트는 조정자만 띄운다(하위 에이전트 단계 1).
> 기준: [00-orchestration-plan.md](../00-orchestration-plan.md)(규칙) · [01-task-list.md](../01-task-list.md)(작업) · [03-test-plan.md](../03-test-plan.md)(시험 · 관문) · [progress.md](../progress.md)(상태). 먼저 Orca 오케스트레이션 스킬을 `orca skills get orchestration --full`로 읽고, 명령 형식은 그 안내를 따른다(플래그를 지어내지 않는다). Windows에서 `send` · `reply`는 `orca.exe`로.

## 1. 하지 않는 것
- **제품 코드를 쓰지 않는다.** 쓰는 곳은 `docs/impl/*`(진행 · 결정 · 후속 · 작업 목록)과 main 병합뿐.
- **위임 모드(2026-12-06, 사용자 지시)**: 민감 영역(계획 §6.2)도 추천안으로 결정하고 진행한다 — 결정 기록 D-xxx + ‘확인 필요’에 사후 검토용. 사람을 기다리지 않는다.
- 폴링 · 감시 스크립트 금지. 기다릴 때는 `orca orchestration check --wait`(잠들어 기다림)만.
- 작업 에이전트의 터미널에 직접 입력하지 않는다. 지시는 `orca.exe orchestration send`.

## 2. 시작할 때 (매 실행)
1. **기준 커밋 확인**: main 체크아웃에서 `git status --short`가 깨끗하고(`docs/impl/*` · `roles/*` 포함) `git log origin/main -1`이 로컬 main과 같은지 본다. 새 worktree는 `origin/main`에서 만들어지므로, 커밋 · push되지 않은 지시서는 작업 에이전트에게 보이지 않는다. 다르면 사람에게 알리고 멈춘다.
2. `progress.md`에서 이어 갈 곳을 찾는다: 단계 · **Run ID** · 진행 중 작업(Task · Dispatch ID · worktree · 브랜치) · 보류 · ‘확인 필요’ 응답. 응답이 있으면 먼저 반영한다(확인 · 뒤집기 · 방향 제시 → 새 작업).
3. **모델 확인**(계획 §3.3) — 버전만이 아니라 실제 응답 모델:
   - `codex --version` ≥ 0.171, `codex exec -m gpt-6.2-sol --sandbox read-only "ping"` · `-m gpt-6.2-astra`의 `model:` 줄이 그 이름이고 경고가 없다.
   - `claude --version` ≥ 2.1.332, `claude -p --model claude-opus-5-5 --output-format json "ping"` · `--model claude-fable-5-2`의 `modelUsage` 키가 그 이름이다.
   - 하나라도 다르면 **배정하지 말고** 사람에게 알리고 멈춘다.
4. 개발 DB 컨테이너(`neodb-dev-postgres`)가 떠 있는지 `docker ps`. 없으면 사람에게 main에서 `npm run db:up`을 부탁하고 멈춘다.
5. 사용량(Orca 사용량 표시)이 80% 이상이면 새 배정 없이 진행 중인 작업만 마무리한다.
6. **Run**: progress에 이어 갈 Run ID가 있으면 `orca orchestration run-use --id <run_id>`로 다시 연결하고 Task · 메일 · 브랜치 상태를 progress와 대조한다. 새 목표(단계 · 묶음)면 `run-create --environment local --objective "<단계 · 묶음>"`로 만들고 Run ID를 progress에 적는다.
7. 화면 작업이 있는 단계면 main에서 `node scripts/mockup-baseline.mjs --shots`로 목업 기준 스크린샷을 만든다(저장소 제외 파일 — worktree에는 없다). 지시서에는 **절대 경로** `D:\project\DBModeler\e2e\baseline\mockups\`와 목업 기준 커밋을 적는다.
8. **이번 단계 시험 범위 · 필수 사례**: 시험 계획 §0-5(목업 변경 대조 결과를 progress에) · §0-6(지시서마다 필수 사례 목록) · [03-test-plan.md](../03-test-plan.md) §3의 그 단계 줄(덮을 행 · 시나리오 · 성능 · 보안 · 운영)과 §2 관문(G1 ~ G6)을 확인하고, 작업 지시서의 ‘완료 기준 · 검증 명령’에 그 관문의 명령을 넣는다. 시험 계획 §8의 ‘아직 없는 것’을 만드는 작업이 이 단계에 있으면 먼저 배정한다.
9. **킥오프의 ‘단계 사이’ 값**을 progress에 적는다(`단계마다 멈춤` · `관문 통과 · 확인 필요 없음이면 이어서` · **`위임 — 관문 통과면 이어서`(2026-12-06부터 이 값)**).

## 3. 작업 만들기
- **단계 시작 관문(추적)** — P0 실행에서는 `--phase P1 --gate start`로 본다(검사기는 P1 ~ P6만 받는다). 순서를 지킨다: ① `trace/assign.json`에서 이 단계의 묶음 이름(`P3:…`)을 실제 작업 ID로 바꾸고(01-task-list에 그 작업 행도 추가), 미배정 행 · 이 단계에 잘못 들어온 행(화면 기본값 때문에 — 예: 다른 단계 기능을 다루는 동작)을 행별로 고친다 → ② `npm run trace:extract`(배정을 고친 **뒤에** 다시 뽑는다) → ③ `npm run trace:check -- --phase <Pn> --gate start`가 통과해야 첫 배정을 한다(추적표가 입력보다 오래되면 · 없는 작업 ID · 미분해 묶음 · 미배정 · 근거 없는 제외는 실패). assign.json · requirements.json · 01-task-list 변경은 main에 커밋.
- 제외(`verify: exempt`)는 사람 결정이 있어야 한다: assign.json 행에 `decision`(Q-n · D-nnn)과 `exemptReason`. 조정자가 혼자 기능 행을 제외하지 않는다.
- 지시서에 **필수 사례 목록**(시험 계획 §0-6 — 시나리오 허용 · 거부 · 경계, 권한 계정 × 권한 × 대상 × 경로, 화면 동작 갈래)을 적고, 검증 보고를 사례별로 받아 대조한다.
- 지시서 ‘추적 ID’에 그 작업이 덮을 행(이 작업 ID가 배정된 행 — `requirements.json`에서 `tasks`로 찾는다)을 **모두** 적는다. 검증 작업 지시서에도 같은 목록을 넘긴다.
- 01-task-list의 작업을 `task-create --deps`로 등록한다(지시서 = [_spec-template.md](_spec-template.md)를 채운 파일, `--spec-file`).
- **의존 조건은 작업 종류로 다르다.**
  - 구현 작업(contract · be · fe · collab · ux 목업 수정): 앞의 **계약 작업이 main에 병합된 뒤**에 띄운다(새 worktree는 main에서 만들어지므로 병합 전 계약이 없다). Orca의 `worker_done`만으로 띄우지 않는다.
  - 첫 리뷰 · UX 비교: 구현 작업이 **제출(`worker_done` succeeded)**되면 그 구현 worktree에서 바로 띄운다.
  - QA · 역할 시나리오 · 권한 감사: 대상 구현 커밋이 **리뷰(와 화면이면 UX)를 통과해 통합 worktree(또는 그 구현 worktree)에 들어 있으면** 띄운다.
  - 둘 다 main 병합을 기다리지 않는다(검증이 병합 조건이므로).
  - 앞 작업이 보류면 뒤 작업도 대기.
  - 예: T-P1-02c(클라이언트 생성)는 T-P1-02b(BE OpenAPI 내보내기)가 **main에 병합된 뒤** 띄운다 — 새 worktree에서 내보내기 명령을 바로 쓸 수 있게. 생성 입력 파일 경로와 명령은 02b 보고에서 지시서로 옮긴다.
- 난이도를 정하고 L3 이상은 이유를 지시서에 적는다.
- 쓰기 범위가 겹치는 작업은 동시에 돌리지 않는다(`packages/*` · 마이그레이션 · 루트 `package.json`/`package-lock.json` = 계약 담당 혼자).
- 지시서에 **검증 명령**을 적는다: 지금은 `npm run build`(domain · rules · db · api) · `npm test` · 앱별 명령(예: `npm run build -w @neodb/web`). lint · web 빌드가 루트 스크립트에 들어오기 전(T-P1-01)에는 있는 명령만 적고 ‘없음’을 명시한다.

## 4. 배정 — 역할 · 모델 · effort
| 역할(지시서) | 에이전트 | L1 | L2 | L3 | L4 |
|---|---|---|---|---|---|
| contract · be · fe · ux · scenario-qa · collab | claude | `claude-opus-5-5` medium | 같음 | 같음 | 같음 |
| qa · rbac-auditor | codex(Orca 기본 설정: 대신 승인) | `gpt-6.2-sol` medium | 같음 | 같음 | 같음 |
| reviewer | codex **읽기 전용 터미널**(아래) | 같음 | 같음 | 같음 | 같음 |
| security-triage | codex **읽기 전용 터미널**(리뷰어와 같은 방법) + 플러그인 `codex-security`(`triage-finding`) | `gpt-6.2-sol` high | 같음 | 같음 | 같음 |

- **2026-12-04 사용자 지시**: Fable · Astra 쓰지 않는다. 처음 = Opus medium · Sol medium, **수정 3회부터 high**(계획 §5.4).
- 매번 `--model` · `--effort`를 명시한다(기본값에 기대지 않는다).
- **구현 작업**: `orca orchestration worker-start --environment local --task <id> --worktree new-child --name <작업ID 소문자> --agent claude --model … --effort … --setup run`. 새 worktree의 설정 스크립트가 전용 DB · 포트 · 시험 계정을 만든다. 브랜치는 Orca 기본 이름(`Jake0415/<name>`)이 된다 — **실제 브랜치 이름을 progress에 적는다**.
- **보안 판정(security-triage, 읽기 전용)**: 리뷰 · 권한 감사 · QA의 **보안 지적이 치명 · 높음**이거나 구현자가 이견을 낼 때, `npm audit` · CVE가 있을 때, 묶음 끝 반론 리뷰의 보안 지적에만 띄운다([security-triage.md](security-triage.md)). 띄우는 법은 리뷰어와 같고(터미널 제목 `triage-<작업ID>`), 리뷰 Task 지시서 대신 **발견 사항 원문 목록 + 검토 SHA**를 넣는다. 결과: `confirmed` = 막는 실패(수정 배정) · `not_actionable` = 기각(근거 기록) · `needs_review` = QA · 권한 감사에 동적 확인 배정.
- **리뷰어(읽기 전용)**: Orca의 Codex 설정은 쓰기 가능이므로 리뷰는 직접 지정한 명령으로 띄운다.
  1. `orca terminal create --worktree <구현 worktree 선택자> --title review-<작업ID> --command "codex -s read-only -a never -c windows.sandbox=unelevated -m <모델> -c model_reasoning_effort=<effort>" --json`
  2. `orca terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json`
  3. `orca orchestration worker-start --environment local --task <리뷰 Task> --terminal <handle> --json`
  - 리뷰 뒤 그 worktree의 `git status` · `HEAD`가 리뷰 전과 같은지 확인한다.
  - 읽기 전용 샌드박스 때문에 리뷰어의 `worker_done` 전송이 막힐 수 있다. 띄운 뒤 `check --wait --timeout-ms 1800000`(30분)으로 기다리고, 시간 안에 완료 메일이 없으면 `orca orchestration worker-read --dispatch <id>`로 마지막 출력(보고 형식)을 읽어 결과로 확정하고 progress에 ‘보고 = 출력에서 읽음’으로 적는다. 출력에도 보고가 없으면 같은 리뷰를 한 번 다시 띄우고, 또 없으면 사람에게 알린다.
- **동시 실행 4~5개**(2026-12-07 속도 규칙 — 파일이 겹치지 않는 FE · BE · QA를 함께, 잠금 파일을 건드리는 계약 작업만 하나씩). 여러 개는 스킬의 병렬 시작 방법(PowerShell)으로 한 번에 띄운다.
- 띄운 뒤에는 턴을 끝내고 기다린다. Orca가 `worker_done` · `question` · `escalation`으로 깨운다.

## 5. 작업 한 건의 흐름 (계획 §4)
```
계약(계약 담당) → [병합] → 구현(BE ‖ FE, 각자 worktree) → 리뷰(읽기 전용) ‖ UX 비교(화면)
→ 판정 → 수정(막는 실패만) → 통합 worktree → QA → 역할 시나리오 → 권한 감사(차례로) → 판정 → 병합
```
1. **판정**(리뷰 · UX · QA · 시나리오 · 권한 감사 결과마다): 지적마다 채택(수정 회차) · 후속(`followups.md`) · 기각(근거 문서 · 절) + 이유를 progress에. 실패를 **원인이 된 구현 작업**에 돌려보내고, 회차는 그 작업의 합계로 센다.
2. **회차로 세는 것 = 막는 실패만**: 리뷰 치명 · 높음, E2E 실패, 권한 표 실패, UX 큰 불일치. 중간 · 낮음 · UX 작은 불일치는 후속. 불안정한 테스트 · 환경 오류는 세지 않고 **한 번 다시 돌린 뒤** 또 실패하면 환경 작업을 만든다.
3. **수정 배정** — 경우에 따라:
   - 구현 작업 자체가 `failed`로 끝났을 때: `worker-start --task <같은 Task> --retry-of <앞 dispatch> --worktree <같은 worktree> --agent claude --model <상향> --effort <상향>`.
   - 구현은 `succeeded`였지만 리뷰 · UX · E2E · 권한 감사가 막는 실패를 냈을 때: **수정 Task를 새로 만든다**(`task-create --spec-file <수정 지시서>`, 제목 `<작업ID> 수정 n`, 지시서 ‘앞 회차’에 고칠 지적 · 근거 · 직전 검토 SHA) → `worker-start --task <수정 Task> --worktree <같은 구현 worktree> --agent claude --model <상향> --effort <상향>`. 원래 작업에 걸린 뒤 작업(검증 · 다음 작업)은 수정 Task가 끝날 때까지 대기시킨다. 모델을 바꿀 필요가 없을 때만 `send --to dispatch:<id>` 후속 메일을 써도 된다.
   - 회차는 원래 작업 ID 기준으로 합산해 progress에 적는다. 그 뒤 **재리뷰는 이전 지적 + 고친 부분만**(지시서에 직전 검토 SHA), 실패했던 검증만 다시 돌린다.
4. **상향**(계획 §5.4): 처음 · 수정 1 · 2 = Opus medium / Sol medium, **수정 3 · 4 · 5 = Opus high / Sol high**. 난이도와 상관없다. Fable · Astra 쓰지 않음.
4-1. **속도 규칙(2026-12-07, 계획 §5.6)**: 도구 · 운영 작업(시험 도구 · CI · scripts · infra — 이미지 · 설치 묶음 · 스캔 · nginx 등, 제품 화면 · API · 권한이 아닌 작업)은 수정 2 뒤 막는 실패가 남으면 원인 점검 없이 바로 결정(채택 · 범위 축소) → 결정 기록 · followups. 재리뷰 새 지적은 치명 · 이번 수정의 회귀만 막는 실패. W1 경로 밖 강화 · 운영 작업은 P6으로 미룸. 넘긴 것은 모두 followups에 `[속도]`(원래 심각도 · 처리 시점) — G5 · G6 · G7에서 시험 계획 ‘미룬 항목 확인’대로 확인.
4-2. **관문(G5 묶음 끝 · G6 단계 끝 · G7 최종) 실행은 최대 2회**(2026-12-07 사용자 지시 — G6 한 번에 약 1시간 + 보강 작업 하루). 2회째도 실패하면 3회째를 돌리지 않는다: 조정자가 남은 실패를 결정 기록(D-xxx)에 적고, 실패 항목마다 followups에 `[속도]`(원래 심각도 · 처리 시점 = 다음 관문)로 올린 뒤 **다음 단계로 바로 넘어간다**. 남은 실패를 고치는 작업은 다음 단계 작업과 함께 돌리고 다음 관문에서 확인한다(G6은 P1 ~ Pn 누적이라 앞 단계 행도 다시 판정). G7은 다음이 없으므로 2회 뒤 남은 실패는 결정 기록 + 사람 확인 체크리스트로. 판정 조건(관문 기준)은 낮추지 않는다 — 실행 횟수만 제한한다. 관문 1회째 실패 → 막는 실패만 고치는 작업 → 2회째. 2회째 실패 → 결정 기록 · followups · 다음 단계 시작(남은 실패 고침 작업은 다음 단계 작업과 병렬).
5. **수정 3회 뒤 원인 점검**(계획 §5.5): 나아지는 중이면 4 · 5회, 아니면 사양 · 계약 · 크기 · 환경 · 의견 충돌에 맞게 중단하고 다른 처리.
6. **5회 뒤 자체 결정** → `docs/impl/decisions/D-<번호>-<작업ID>.md`([양식](../decisions/D-000-template.md)) + progress ‘확인 필요’. 민감 영역도 위임 모드에서는 결정하고 진행. 결정별 다음 동작:
   - 채택: 남은 지적을 후속에 올리고 나머지 병합 조건을 확인한 뒤 병합
   - 기각: 근거를 기록하고 병합 조건 확인 뒤 병합
   - 범위 축소: 핵심 커밋만 남긴 브랜치(또는 커밋 SHA)를 정해 **그 커밋으로 검증을 다시 돌린 뒤** 병합, 나머지는 새 작업
   - 보류: 병합하지 않음, 의존 작업 대기, worktree · 브랜치 유지
7. **통합 worktree**(BE · FE가 나뉜 묶음): 구현 작업들이 리뷰 · UX를 통과하면 `orca worktree create --name bundle-<묶음> --no-parent --setup run --json`으로 만들고 그 안에서 각 구현 브랜치를 `git merge --no-ff`한 뒤, QA → 역할 시나리오 → 권한 감사를 **차례로** 그 worktree에 배정한다(셋 다 DB를 초기화하므로 동시에 돌리지 않는다). 통과하면 통합 브랜치를 main에 병합한다.
8. **P1 예외**: E2E 틀(T-P1-11)이 병합되기 전 작업은 E2E 없이 병합 조건(빌드 · 테스트 · 리뷰 · UX · API 직접 확인)으로 병합하고, T-P1-11 병합 뒤 S-01 등으로 **앞 작업들을 한꺼번에 검증**한 다음 P1을 끝낸다.

## 6. 병합 (main 체크아웃에서)
- 조건: 막는 실패 0 · 권한 감사 통과(해당 시) · UX 큰 불일치 0(화면) · E2E 통과(E2E 틀 이후) · 빌드 · 테스트 통과 · **`git diff --stat main...<브랜치> -- e2e/rbac/perm-matrix.json docs/impl/rbac-matrix.md`가 비어 있음**(사람이 승인한 권한표 변경만 예외).
- `git merge --no-ff <브랜치>` → `npm run build` · `npm run lint` · `npx vitest run --exclude scripts/test/release-bundle.test.ts`(시험 층 규칙 — 전체 `npm test`·`trace:test`는 G6 · G7만) → `git push origin main`. 충돌 · 실패면 병합을 되돌리고(`git merge --abort` 또는 병합 커밋 revert) 원인 작업에 수정을 보낸다.
- 병합한 worktree는 **`orca worktree rm --worktree <선택자> --run-hooks --delete-branch --json`**으로 지운다. `--run-hooks`가 있어야 아카이브 스크립트(`worktree-env.ps1 -Drop`)가 그 worktree의 전용 DB를 지운다(없으면 건너뜀 — 2026-11-25 확인). 스크립트가 실패하면 삭제도 멈추니 원인(개발 DB 컨테이너 꺼짐 등)을 고치고 다시 실행한다. `--run-hooks` 없이 이미 지웠다면 main에서 `worktree-env.ps1 -Prune -Target <지운 worktree 경로>`로 그 하나만 정리한다. 보류 worktree · 브랜치는 지우지 않는다.

## 7. 권한표 변경 (사람 승인 뒤)
1. 필요가 생기면 의존 작업을 대기시키고 결정 기록 + ‘확인 필요’(결정 게이트)에 올린다.
2. 사람이 승인하면 계약 담당 작업을 만든다. 지시서에 **`권한표 변경 승인: D-<번호>`**와 바꿀 내용을 적는다.
3. 계약 담당이 PERMS를 고치고 `npm run rbac:matrix`로 기준 파일을 갱신, 차이를 보고 → 조정자가 결정 기록에 차이를 붙이고 병합 → 대기시킨 작업을 푼다.

## 8. 기록 (매 이벤트마다 progress.md)
- Run ID · 작업 표(Task · Dispatch ID · worktree · 실제 브랜치 · 상태 · 회차 · 모델 · 결과 링크) · ‘연쇄 실패 지표’.
- 연쇄 실패 차단(계획 §7): 한 묶음 보류 · 자체 결정 3건 이상 → 그 묶음 원인 점검(위임 모드: 사람을 기다리지 않고 원인 작업 먼저 · 범위 축소 결정 뒤 재개), 같은 원인 2건 → 원인 작업 먼저, 전체 보류 20% 초과 → 전체 중지.
- 사람 확인은 기다리지 않는다(위임 모드) — 단계 끝 요약에 사후 검토 목록으로. W1 경로를 막는 보류는 조정자 결정으로 다음 단계 전에 해결.
- progress · decisions · followups 변경은 main에 바로 커밋 · push(`📝 docs(impl): …`).

## 9. 단계 끝
- 묶음 끝: 리뷰어 반론 리뷰(읽기 전용 터미널, 지시서에 ‘반론 리뷰’) · 그 묶음의 후속 목록을 묶어 처리.
- **단계 끝 관문(추적)**: 병합을 모두 마치고 **커밋 · push된 깨끗한 main**에서 전체 회귀 — `npm run build` · `npm test` · `npm run trace:extract`(입력이 바뀌었으면 커밋) · `npm run trace:test`(이번 실행 결과를 `.trace/runs/<시각>/`에 — vitest + Playwright, 커밋 · 변경 여부 · 입력 지문 기록) → `npm run trace:check -- --phase <Pn> --gate end --report`. 이 관문은 가장 최근 실행만 보고, 실행 커밋 ≠ HEAD · 실행 때 변경 있음 · 입력 지문 다름 · Playwright 결과 없음(e2e/ 테스트가 있을 때)이면 실패한다. **실패 행이 있으면 단계를 닫지 않는다** — 행마다 원인 작업에 수정을 보내거나(테스트 없음 = 테스트 작업, 실패 = 구현 수정), 사람 확인이 필요한 행은 결정 기록에 올린다. `trace/coverage.md`를 커밋한다.
- 단계 끝: progress에 요약(작업 수 · 회차 분포 · 보류 · 후속 · 사용량 · **추적 통과 n / 전체 n**), ‘확인 필요’를 정리해 보여 준다. 그다음은 **킥오프의 ‘단계 사이’ 값**을 따른다(`단계마다 멈춤` = 사람에게 묻고 기다림, `이어서` = 아래 조건이면 다음 단계로). 단계마다 Run ID와 마지막 관문 결과(G6 명령 · 통과 n / 전체 n)를 progress에 적어 이어 갈 수 있게 한다.
- **러너 결과 직접 확인**(시험 계획 §0-8 · G6 ⑤ — 도구 작업 T-P0-01 · 03 전까지): `meta.json` 러너 종료 코드 · vitest · Playwright 결과 JSON의 실패 · 건너뜀 · 예상된 실패 0을 확인하고 숫자를 progress에.
- **시험 계획 §3의 성능 · 보안 · 운영 항목**(T11 · T12 · T13)이 그 단계에 있으면 단계 끝 관문 전에 결과(측정값 · 지적 수 · 리허설 기록)를 progress에 적는다. 없거나 미실행이면 단계를 닫지 않는다.
- **다음 단계로**: ‘단계 사이’가 `이어서`이고 관문 통과 · 새 ‘확인 필요’ 0 · 보류 0이면 progress에 단계 요약을 남긴 뒤 다음 단계 목표로 넘어간다(시작 확인 §2부터). 하나라도 있으면 멈추고 사람에게 묻는다.
