# T-P4-XLSP 엑셀 가져오기 건너뜀 근거를 구조화된 값으로 — F-1407

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: contract + fe(공용 패키지 packages/rules — 이번 묶음에서 packages를 건드리는 작업은 이것 하나)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-xlsp(main 6c4ff6d9). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 작업.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/contract.md · roles/fe.md, docs/impl/reviews/T-P4-109f-review.md의 TP4109f-02, followups.md F-1407 행, 목업 docs/ux/mockups/import-excel.html:470 근처(건너뜀 근거 줄).

## 문제
- apps/web/src/pages/import-excel/importRules.ts:277 근처 skipBasisOf가 계획 문제 EXISTING_SKIPPED의 params.where 문자열(‘<영역> › <엔터티> <물리명>(<근거>), …’)을 정규식 · HIDDEN_TXT로 잘라 읽는다. 영역명 · 엔터티명에 ‘, ’ · ‘(물리명 일치)’ · 숨김 안내 문구가 들어 있으면 줄이 잘못 나뉘거나 이름이 바뀐다.

## 만들 것(각 항목 RED → GREEN 증거)
1. 계약(packages/rules model-def-plan.ts): EXISTING_SKIPPED params에 일치 항목 배열을 구조화된 값으로 추가(예: matches: [{ area, entity, table, why, hidden }] — 열람 범위 밖은 hidden: true이고 이름은 비움). 기존 msg · where 문자열은 그대로 둔다(다른 사용처 · 서버 메시지 호환). 단위 시험: 이름에 쉼표 · 괄호 · ‘(물리명 일치)’ · 숨김 안내 문구가 들어간 경우.
2. FE: skipBasisOf가 params.matches를 한 항목씩 읽어 목업 470줄 형식(‘<영역> › <엔터티> <물리명> — <근거>’, 숨김은 HIDDEN_TXT)으로 그린다. matches가 없는 옛 응답은 기존 문자열 해석으로 대신(뒤 호환). 단위 시험: 위 이름 경우들이 바뀌지 않고 그대로 표시.
3. 서버(apps/api)가 rules 계획 결과를 그대로 내려주는지 확인만 — 고칠 게 있으면 고치지 말고 보고. 계약 변경이 API 응답 스키마(openapi · contract fragments)에 닿으면 함께 갱신하고 npm run api:export · api:generate.

## 범위(쓰기 허용)
packages/rules/src/model-def-plan.ts · packages/rules/test/(model-def-plan*) · packages/contract(필요할 때만 — import 계획 params 타입) · apps/api/openapi · packages/api-client/src/generated(생성물) · apps/web/src/pages/import-excel/* · apps/web/test/(excel-import* · import-excel*).

## 금지
apps/api/src · apps/worker · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(packages/rules · apps/web, VITEST_MAX_FORKS=2). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
