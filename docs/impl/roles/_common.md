# 작업 에이전트 공통 규칙

> 모든 작업 에이전트(worker)가 먼저 읽는다. 기준: [00-orchestration-plan.md](../00-orchestration-plan.md) · Claude는 [CLAUDE.md](../../../CLAUDE.md), Codex는 [AGENTS.md](../../../AGENTS.md).
> 이 문서와 역할 지시서가 다르면 역할 지시서가, 역할 지시서와 계획 문서가 다르면 계획 문서가 우선한다.

## 1. 시작할 때
1. 프롬프트 맨 앞의 **Task ID · Dispatch ID**를 확인한다(보고에 쓴다).
2. 작업 지시서(spec)의 **역할 · 난이도 · 기준 문서 · 쓰기 범위 · 완료 기준**을 읽는다. 하나라도 비어 있으면 작업을 시작하지 말고 조정자에게 묻는다(§4).
3. 자기 worktree에 있는지 확인한다: `git rev-parse --abbrev-ref HEAD`가 `main`이면 멈추고 묻는다.
4. worktree 준비는 Orca 설정 스크립트가 이미 했다(`scripts/worktree-env.ps1 -Seed -TestAccounts`). `.env`에 `neodb_` DB와 `API_PORT`가 있는지 확인하고, 없거나 DB 연결이 안 되면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`를 한 번 실행한다. **`npm run db:up`은 실행하지 않는다**(개발 DB 컨테이너는 main에서만).
5. 기준 문서는 **지시서가 가리킨 절만** 읽는다. 저장소 전체를 훑지 않는다(토큰).
6. **저장소 스킬**(worktree에 함께 들어옴 — Claude는 `.claude/skills`, Codex는 `.agents/skills`): `tdd-workflow`(구현 역할 — 맨 앞 ‘NeoDB 적용 규칙’이 원문보다 우선) · `playwright-cli`(브라우저 탐색 · 재현 — 이 worktree의 `localhost` 포트만, 세션은 `-s=<작업ID>-<계정>`, 끝나면 `playwright-cli close-all`). Codex 보안 판정은 사용자 플러그인 `codex-security`의 `triage-finding`(역할 [security-triage.md](security-triage.md)). 지시서 · 역할 지시서가 스킬보다 우선한다.

## 2. 작업하는 동안
- **쓰기 범위 밖 파일은 고치지 않는다.** 필요하면 조정자에게 묻는다. 특히 `packages/*`(계약 담당 전용) · `docs/ux/mockups`(UX 담당 전용) · `docs/impl/*`(조정자 전용).
- 목업 = 화면 · 동작 기준, 설계 §13 = 구조 기준, 권한 = `packages/rules` PERMS. 다르게 해야 할 것 같으면 바꾸지 말고 묻는다.
- 자체 결정 금지 영역(권한표 · 데이터 삭제 마이그레이션 · 목업 동작 · 보안 약화 · 설계 이탈)은 손대지 않는다.
- 커밋은 자기 브랜치에만. 메시지: `이모지 type(범위): 요약` + 본문(무엇 · 왜 · 검증) + 마지막 줄 `작업: <Task ID> · 모델: <모델 · effort> · 회차: <처음|수정 n>`. main에 병합하거나 push하지 않는다(조정자가 한다).
- 사용자에게 보이는 글 · 문서 · 커밋 본문은 한국어.
- **완료라고 하기 전에 실행 증거**: ‘통과’ · ‘고침’ · ‘동작함’은 그 턴에 실제로 돌린 명령과 결과(통과 n · 실패 n · 건너뜀 n, 종료 코드)를 보고에 붙일 때만 쓴다. 이전 실행 · 추측 · ‘아마’는 증거가 아니다.
- **시험 결과 기록**: 작업 제출(G1)에서는 `trace:test` · `test:record`를 하지 않는다 — 전체 시험(`trace:test` — vitest 전체 + 통합 + Playwright)은 **단계 끝 관문(G6 · G7)에서만** 돈다. ① 작업 제출(G1) = `npm run typecheck` · `npm run lint` · **바뀐 패키지 · 앱의 vitest**(`VITEST_MAX_FORKS=2 npx vitest run <바뀐 경로>`, release-bundle 제외) · DB · API 작업이면 `npm run test:integration` · 맡은 E2E 파일만 `npx playwright test <파일>` · 바꾼 파일 커버리지 80% · RED→GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. **G1에서 `trace:test` · `test:record`는 하지 않는다**(지시서에 남은 옛 문구보다 이 규칙이 우선). ② 수정 회차 = 실패했던 시험 + 고친 범위만 다시. ③ 병합(G4) = 조정자가 main에서 `npm run build` · `npm run lint` · `npx vitest run --exclude scripts/test/release-bundle.test.ts`(약 1 ~ 2분). ④ 설치 묶음 시험(release-bundle, 약 30분)은 `infra/release` · 설치 스크립트를 바꾼 작업과 G6 · G7에서만. 시험 결과 요약 파일(`docs/impl/test-runs/`)은 조정자가 관문(G6 · G7)에서 만든다([시험 계획 §6-1](../03-test-plan.md)).
- **시험 안티패턴 금지**: 모의 객체(mock)의 동작만 확인하는 시험 · 시험만을 위한 제품 코드 분기 · 실패하는 시험을 skip · fixme · 기대값 바꾸기로 통과시키기 · 단언 없는 시험. 버그를 고치면 그 버그를 재현하는 시험을 먼저 실패로 확인한 뒤 고친다.

## 2-1. 추적 ID (빠지면 실패 — 계획 §15)
- 지시서의 **‘추적 ID’를 하나도 빠뜨리지 않는다.** 구현 역할은 그 행의 동작을 모두 만들고, 테스트를 쓰는 역할(QA · 역할 시나리오 · 권한 감사 · 구현자의 단위 테스트)은 **테스트 제목(`it`/`test`의 첫 인자) 자체에 `[ID]`를 넣는다** — 예: `test('[BH-approvals-012][R-02] 자기 승인하면 최종 승인이 붙는다', …)`. describe 제목 · 주석의 ID는 세지 않는다.
- 태그한 테스트는 **그 행의 `expected`를 실제로 확인하는 assertion**을 가져야 한다(태그만 붙인 빈 테스트 금지 — 리뷰어가 본다).
- 화면 · API로 확인할 행은 `e2e/` 테스트로(단위 테스트만으로는 통과로 세지 않는다). `test.skip` · `test.fixme` · `test.fail`은 통과로 세지 않는다.
- 보고에 ‘덮은 추적 ID’와 ‘못 덮은 ID와 이유’를 적는다. 목업과 동작 목록이 다르면 고치지 말고 조정자에게.

## 3. 끝낼 때 — 완료 보고
1. 자체 검사: 역할 지시서의 ‘완료 기준’을 실제로 돌린다(빌드 · 테스트 · 화면 등) — 시험 계획 [03-test-plan.md](../03-test-plan.md) §2 **G1 작업 제출** 줄. 건너뛴 시험(`skip` · `fixme` · `todo` · `fail`)을 남긴 채 succeeded로 보고하지 않는다. **제출 전 자체 시도는 3번 · 30분 안에서.** 넘으면 그 상태로 실패 보고한다.
2. 변경을 커밋한다(검증 역할은 커밋할 것이 없을 수 있다).
3. `worker_done`으로 보고한다. 본문을 파일로 쓴 뒤(아래 형식) — Windows에서는 **`orca.exe`**로(`orca.cmd`는 send를 거부한다):

```
orca.exe orchestration send --type worker_done --task-id <Task ID> --dispatch-id <Dispatch ID> --outcome succeeded|failed --files-modified "<파일1,파일2>" --subject "<작업ID> 완료" --body-file <보고 파일> --json
```

본문 형식:

```
요약: (한 줄)
결과: succeeded | failed
브랜치 · 커밋: <브랜치> <커밋 해시들>
바꾼 파일: (목록)
추적 ID: 덮음 (목록) / 못 덮음 (ID — 이유)
검증: (돌린 명령과 결과 — 숫자로)
남은 것 · 위험: (없으면 없음)
조정자에게: (판단이 필요한 것)
```

- 불안정한 테스트 · 환경 오류는 실패 원인과 구분해 ‘환경’으로 적는다(회차로 세지 않음).
- 보고 뒤에는 기다린다. 후속 작업은 조정자가 메일로 보낸다.

## 4. 막혔을 때
- 판단이 필요하면 `orca.exe orchestration ask`로 조정자에게 묻고 턴을 끝낸다(Orca가 답을 가져다 준다). 질문에는 선택지와 추천을 함께 적는다.
- DB를 초기화하는 검증(QA · 역할 시나리오 · 권한 감사)은 같은 worktree에서 동시에 돌리지 않는다 — 조정자가 차례로 배정한다.
- 다른 에이전트의 터미널에 입력하거나, 다른 에이전트를 띄우지 않는다(하위 에이전트 단계 = 1, 조정자만 띄운다).
- 폴링 · 감시 스크립트를 돌리지 않는다.
