# T-P4-XLSR 엑셀 가져오기 문제 목록 — 다른 영역 정보 조회자 기준 가림 나머지(F-1480)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 계약(packages/rules) + be(이 작업 동안 packages/rules 쓰기는 이 작업 하나만 — 조정자 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-xlsr(main cfe87618 — XLSP · 207b 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 작업(보안 — 권한 누출).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/contract.md · roles/be.md, followups F-1407 행, docs/impl/specs/T-P4-XLSP*.md(EXISTING_SKIPPED를 구조화 + issueForViewer로 조회자 기준 가림 — 같은 방식으로 나머지 코드를 처리), apps/api/src/model-imports/issue-view.ts · model-imports.service.ts:121, packages/rules/src/model-def-plan.ts(163 · 167 · 252 · 275줄), 결정 D-115(코드 가림 규칙), 목업 docs/ux/mockups/import-excel.html 문제 목록(HIDDEN_TXT 표시).

## 문제(F-1480 — XLSP 수정 1 보고)
엑셀 가져오기 문제 목록에서 EXISTING_SKIPPED만 조회자 기준으로 가려진다. 다음 코드는 계획을 만든 사람(올린 사람) 권한으로 다른 영역 이름이 문자열에 박혀 저장되고, 다른 사람이 볼 때 다시 검사하지 않는다:
- SYSTEM_TABLE_TAKEN · ENTITY_NAME_OTHER_AREA의 where(‘영역명 › 엔터티명’)
- REF_OTHER_UNAVAILABLE · 그 밖 REF_*의 why(다른 영역 이름)

## 만들 것(각 항목 RED → GREEN 증거)
1. 계약(packages/rules model-def-plan.ts): 위 코드의 params에 다른 영역 정보를 구조화된 값으로 추가(XLSP의 matches와 같은 모양 — 영역 id · 이름 · 엔터티 · 테이블). 기존 msg · where · why 문자열은 그대로 둔다(호환). 단위 시험.
2. BE(apps/api/src/model-imports/issue-view.ts): issueForViewer가 위 코드도 조회자의 열람 가능 영역(visible)으로 다시 판정 — 볼 수 없는 영역이면 이름을 비우고 hidden 표시, 문자열 where · why도 가린 문구로 바꿔 내려준다(XLSP와 같은 규칙). 영역 id가 없는 옛 행은 XLSP 수정 2와 같이 항상 가림. 통합 시험: 올린 사람은 보이는 영역, 조회자는 못 보는 영역인 경우 각 코드마다 이름이 응답(목록 · 내려받기가 있으면 그것도)에 없음 + 볼 수 있는 조회자는 원문 유지.
3. FE는 바꾸지 않는 것이 목표(응답 문자열이 이미 가려짐). 화면이 구조화 값을 읽어야 목업대로 보이면 고치지 말고 보고.
- PERMS 변경 금지. 계약 변경이 API 응답 스키마(openapi · contract fragments)에 닿으면 함께 갱신하고 npm run api:export · api:generate.

## 범위(쓰기 허용)
packages/rules/src/model-def-plan.ts · packages/rules/test · (필요 시) packages/api-client/contract · packages/api-client/src/generated · apps/api/openapi · apps/api/src/model-imports/* · apps/api/test.

## 금지
PERMS · 다른 계약 조각 · apps/web · 마이그레이션 · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2 — packages/rules · apps/api 단위) · npm run test:integration(바꾼 통합 파일, 여유 메모리 5GB 이상) · 바꾼 파일 커버리지 80%. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 만든 것 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
