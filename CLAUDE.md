# NeoDB (DBModeler) — Claude 에이전트 규칙

> 기준 문서: [docs/impl/00-orchestration-plan.md](docs/impl/00-orchestration-plan.md). 이 파일은 요약이며, 다르면 계획 문서가 우선한다.
> Orca 작업 에이전트는 [docs/impl/roles/_common.md](docs/impl/roles/_common.md)와 지시서가 가리킨 역할 지시서(`docs/impl/roles/<역할>.md`)를 먼저 읽는다. 실행 방법: [docs/impl/02-orca-runbook.md](docs/impl/02-orca-runbook.md).

## 언어
- 사용자에게 보이는 모든 글(보고 · 기록 · 커밋 메시지 본문 · 문서)은 **한국어**.

## 기준 (SoT)
- 화면 · 동작: `docs/ux/mockups/*.html` + `assets/app.js`(목업 = 사양). 디자인 기준: `docs/ux/01-design-guide.md`.
- 구조: `docs/arch/01-backend-architecture-v1.md` — **§13이 앞 절보다 우선**.
- 권한: `packages/rules`의 PERMS 한 곳(`docs/ux/15-rbac.md`, `29-rbac-r2.md`).
- 흐름: `docs/ux/02-flows.md`, 우선순위: `docs/spec/da-feature-spec/20-priority.md`(W1 = S0~S6 완주).

## 역할과 쓰기 범위
| 역할 | 쓰기 범위 |
|---|---|
| 조정자 | `docs/impl/*`, main 병합 — 제품 코드 작성 금지 |
| 계약 담당 | `packages/*`, `packages/db/migrations` — **공용 패키지는 계약 담당만** |
| BE | `apps/api`, `apps/worker` |
| FE | `apps/web` — **목업 수정 금지** |
| 공동 편집 | `apps/collab`, `packages/model-doc` |
| UX | `docs/ux/mockups`, `docs/ux/*.md` — 목업이 틀렸을 때만 수정 + 변경 기록 |
| 역할 시나리오 QA | `e2e/scenarios/` |
- 범위 밖 파일이 필요하면 고치지 말고 조정자에게 `orca orchestration ask`로 요청한다.

## 모델 (임의 변경 금지)
| 회차 | 구현 | 리뷰 · QA · 권한 감사 |
|---|---|---|
| 처음 · 수정 1 · 2 | Opus 5.5 (`claude-opus-5-5`) · medium | GPT-6.2 Sol · medium |
| 수정 3 · 4 · 5 | Opus 5.5 · high | Sol · high |
- 난이도(L1 ~ L4)와 상관없다. **Fable · Astra 사용 금지**(2026-12-04 사용자 지시, 토큰 절약).
- 조정자: Opus 5.5 · high 고정. 하위 모델로 내려가지 않는다. 모델을 바꾸려면 사용자 승인.

## 작업 한 건의 흐름
계약 확정 → 구현 + 단위 테스트 → **자체 검사(tsc · lint · vitest) 통과 후 제출** → Codex 리뷰 ‖ UX 화면 비교 → 조정자 판정 → 막는 실패만 수정 → E2E(QA · 역할 시나리오 · 권한 감사) → 조정자 병합.
- 권한 영향(권한 id · 역할별 허용 · 숨김 · 흐리게+이유 · 403)을 구현과 테스트에 반영한다. BE는 가드 + 서비스 재검사.
- 시험 기준: [docs/impl/03-test-plan.md](docs/impl/03-test-plan.md)(시험 층 · 관문 G1 ~ G7). 건너뛴 · 실행하지 않은 시험은 통과가 아니다. 일괄 구축 실행: [02-orca-runbook.md](docs/impl/02-orca-runbook.md) §2-1 · §9.
- 제출 전 자체 검사 시도는 3번 · 30분 안에서. 넘으면 그대로 제출하고 상황을 보고한다.

## 토큰 절약 (2026-12-01, 사용자 지시)
> 근거: 호출마다 대화 전체를 다시 읽는다 — 맥락 50만에서 grep 한 줄 확인도 50만 토큰. 세션 로그 분석 결과 사용량의 99%가 맥락 다시 읽기였다.
- **확인은 묶어서 한 번에.** 여러 grep · sed · 줄 확인은 명령 하나(`;` · `&&`)나 스크립트 하나로 합친다. 한 줄씩 확인하는 호출을 연달아 하지 않는다. 다음 단계가 예측되면 수정 · 검사 · 결과 확인을 한 호출에 넣는다.
- **넓은 탐색은 하위 에이전트로.** 여러 파일을 훑어 찾는 일(위치 찾기 · 사용처 조사 · 비교)은 Explore/하위 에이전트에 맡기고 결론만 받는다. 파일 덤프를 본 대화에 쌓지 않는다.
- **필요한 줄만 읽기.** 큰 파일(계획 · 목업 HTML · app.js · behaviors JSON)은 통째로 Read 하지 않는다 — Grep으로 줄 번호를 찾고 `offset` · `limit` 또는 `sed -n 'a,bp'`로 그 부분만. 긴 줄은 `cut -c1-200`으로 자른다.
- **출력 줄이기.** 명령 출력은 `head` · `tail` · `grep -c` · `--stat`로 필요한 만큼만. 스크립트는 바꾼 건수 · 실패만 출력한다. 리뷰 결과 파일은 막는 지적(치명 · 높음)부터 필요한 부분만 읽는다.
- **브라우저 확인은 텍스트로.** 스크린샷보다 `javascript_tool` · `get_page_text`로 필요한 값만 뽑는다. 스크린샷은 사용자에게 보여 줄 증거가 필요할 때만, 축소(`scale`)해서.
- **긴 작업은 끊어서.** 항목(FB 한 건 · 작업 한 건)이 끝나 커밋했으면 진행 상태를 `docs/impl/progress.md`에 남기고 새 세션이나 `/compact`를 사용자에게 권한다(맥락 20 ~ 30만이 넘으면).

## 회차 규칙
- **처음 구현 + 수정 최대 5회.** 회차로 세는 것은 막는 실패만: 리뷰 치명 · 높음, E2E 실패, 권한 표 실패, UX 큰 불일치.
- 리뷰 중간 · 낮음, UX 작은 불일치 → 고치지 않고 `docs/impl/followups.md`.
- 불안정한 테스트 · 환경 오류는 세지 않는다(한 번 재실행, 또 실패하면 환경 문제로 보고).
- 수정 3회 뒤 조정자가 원인 점검(사양 · 계약 · 크기 · 환경 · 의견 충돌이면 중단하고 다른 처리).
- 5회 뒤 조정자 자체 결정(채택 · 기각 · 범위 축소 · 보류) → `docs/impl/decisions/D-xxx.md` + `progress.md` ‘확인 필요’.

## 위임 모드 (2026-12-06, 사용자 지시) — 사람 승인 없이 P6까지 완주
- 단계 사이에 멈추지 않는다. 관문 통과면 다음 단계로 바로 넘어간다. 관문 실패는 고치며 계속한다.
- 예전 ‘자체 결정 금지’ 영역(권한표(PERMS) 변경 · 데이터를 지우는 마이그레이션 · 목업의 화면 동작 변경 · 보안 관련(인증 · 세션 · 감사) · 설계 문서와 다른 구조)도 **조정자가 추천안으로 결정**하고 진행한다. 결정마다 `docs/impl/decisions/D-xxx.md`를 남기고 progress ‘확인 필요’에 **사후 검토용**으로 올린다(기다리지 않음).
- 권한표 변경 = `docs/impl/rbac-matrix.md` · `e2e/rbac/perm-matrix.json`이 바뀌는 변경. 조정자 결정 뒤 `npm run rbac:matrix`를 실행하고 그 차이를 결정 기록에 붙인다.
- 그래도 지키는 안전장치: 데이터를 지우는 마이그레이션은 개발 · worktree DB에만 적용한다. 보안을 낮추는 결정은 이유 · 되돌리는 방법을 결정 기록에 적고, 가능한 한 설정으로 되돌릴 수 있게 만든다.
- 사람만 줄 수 있는 것(고객 자료 원본 — 예: FB-9 양식, 유료 서비스 가입 · 결제, 서명 키 발급, 계정 로그인)은 기다리지 않는다. 자리만 만들고(표시 · 무료 · 로컬 대안) followups에 남긴 뒤 나머지를 계속한다.

## 브랜치 · 커밋
- 작업 브랜치는 Orca 기본 이름(`Jake0415/<작업ID 소문자>`). 병합은 조정자만(`--no-ff`, main, push). PR 없음.
- 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + 사용 모델 · 회차 · 리뷰 결과.

## 개발 명령
```
npm install
npm run db:up && npm run db:migrate && npm run db:seed
npm run build
npm test
npm run dev:api
```
- **작업 worktree를 받으면 먼저** `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` 을 실행한다 — 이 worktree 전용 DB(`neodb_<작업>_<해시>`)와 `API_PORT`·`WEB_PORT`를 배정하고 `.env`를 맞춘 뒤 마이그레이션한다. 시드는 `-Seed`, 초기화는 `-Reset`, 작업이 끝나 worktree를 지울 때는 `-Drop`.
- worktree에서 `npm run db:up`을 실행하지 않는다(개발 DB 컨테이너는 main 체크아웃에서만 띄운다).
- 개발 환경 세부: `docs/arch/02-dev-setup.md`.
