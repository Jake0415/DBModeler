# T-P6-R03 이어서 — 앞 작업자가 사용 한도로 멈춤(2026-12-17)

- 앞 작업자가 사용 한도로 끊겼다. worktree에 앞 작업자의 커밋 · 커밋 전 변경이 남아 있다. **처음부터 다시 하지 말고** `git log --oneline main..HEAD` · `git status` · `git diff`로 한 일을 확인해 이어서 마친다.
- **원래 지시서의 시작 단계(`git checkout -B ...` · `worktree-env.ps1 -Reset -Seed`)는 다시 하지 않는다** — 브랜치 · 작업 DB · 남은 변경을 그대로 쓴다(브랜치를 main으로 되돌리면 앞 작업이 사라진다). 환경이 깨져 있으면 `worktree-env.ps1`(-Reset 없이)만.
- 회차 · 모델은 원래 지시서 그대로(이어서는 회차로 세지 않는다). 보고에 '이어서 받음 — 앞 작업자가 남긴 것 / 내가 한 것'을 나눠 적는다.

# T-P6-R03 P5 G6 2회차 남은 실패 ③ — 표준 가져오기 · 용어 자동분석 · 시나리오 s08 · s16 · s18 · s27

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6) — 기대값은 목업 판정에 맞게 바꾸고, 단언을 지우거나 건너뜀 · fixme로 돌리지 않는다.

역할: 역할 시나리오 QA(docs/impl/roles/scenario-qa.md) — e2e/behaviors(아래 파일) · e2e/scenarios.
- worktree t-p3-103. 먼저 `git checkout -B Jake0415/t-p6-r03 main`(31748968 이후인지 `git log --oneline -3`). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`.
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: T-P6-R01(t-p3-101) · R02(t-p3-102) · R03(t-p3-103) · R04(apps/collab, t-p3-107). 남의 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

## 배경(모두 읽기)
- 결정 docs/impl/decisions/D-180-p5-g6-run2-residual.md — P5 G6 2회차 실패 30 + 통합 1의 원인: T-P5-G6F6 뒤 **가져온 속성이 이름 기준 표준 상태 s(ok · comb · unreg)를 갖는다**(목업 import.html:143 · 253 `stdOf`, import-excel.html 같은 규칙, app.js:1912 판정 — 제품이 목업과 같음). 시험이 옛 동작(가져온 속성 s 없음 → ‘사전에 있음’)에 맞춰져 있다.
- 실행 결과: D:/project/DBModeler/.trace/runs/2026-12-16T10-31-31-864Z/playwright.json(실패 시험별 오류) · test-results/ 아래 error-context.md.
- 원칙: ‘사전에 있음(okapply · T-HAVE)’이 필요한 준비는 **조합 이름(분해 ok인 이름)이나 화면에서 그려 넣은 속성**으로 만든다. 이미 표준(ok)인 속성을 기대하는 곳은 목업 판정대로 기대값을 바꾼다. 확정 신청이 목적인 준비는 이미 ok면 정렬 없이 진행해도 된다. 제품 결함을 찾으면 고치지 말고 재현과 함께 보고(범위 밖).

## 고칠 것(10건 — F-1735)
- e2e/behaviors/std-import-g6b14-a.spec.ts:905 [BH-standardize-043](‘고객명’ 체크 칸 disabled — 이미 ok) · :962 · :996, std-import-g6b14-b.spec.ts:409 · :680(beforeAll ‘화면으로 표준 적용’ 준비 시간 초과)
- e2e/behaviors/term-wizard-g6f5.spec.ts:218 [BH-term-wizard-025](이미 표준이라 분석 대상에서 빠짐) · term-wizard.spec.ts:178 [BH-term-wizard-003](‘사전에 있음 · 모델 반영 필요’ 없음)
- e2e/scenarios/s27-common-edition.spec.ts:146 [S-27](term-wizard:178과 같음)
- e2e/scenarios/s08-ddl-gate-b.spec.ts:315 [S-08] — 차단 0은 맞고 경고가 0이 아님: rules/ddl.ts:333이 s=comb · unreg 속성에 `GB-STD-NONCOMP` 경고(목업대로). 경고 기대 수 또는 시험 자료의 표준 이름을 맞춘다.
- e2e/scenarios/s16-import-standardize.spec.ts:230 [S-16](`#sd-n` 기대 ‘0건 선택’ · 실제 ‘처리할 행을 고르세요’)
- e2e/scenarios/s18-first-standardize.spec.ts:389 [S-18](적용 버튼 ‘기록 0건 적용’ 흐림 · okapply 행 없음). **D-180 §3**: 목업 우선 — 주문일자(ORDR_DT ↔ 사전 ORDR_YMD)처럼 이름만 같은 속성은 표준(ok). ‘② 표준 입히기’를 거치도록 시험 자료에 조합 이름(분해 ok · 사전 용어 있음 → 사전에 있음) 속성을 둔다. 진행 띠 단계 · 건수 단언은 목업 flowCounts 그대로.

## 범위(쓰기 허용)
위 시험 파일(+ 이 파일들만 쓰는 도우미 · 시험 자료 파일). 금지: apps/* · packages/* · 목업 · docs/* · package.json · 다른 작업의 시험 파일(dictionary-p3cov* · outputs-* · model-g6b06 · rbac/* · req-g6b16-*).

## 제출(G1)
npm run typecheck · npm run lint · 맡은 E2E 파일만 `npx playwright test <파일> --workers=1`(파일마다 통과 · 실패 · 건너뜀 수) · RED(지금 main에서 실패) → GREEN 증거. 끝나면 커밋하고 `worker_done`(고친 위치 · 시험 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식(이모지 + 범위 + 요약) + opus-5-5 medium · 처음.
