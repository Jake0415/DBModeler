역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6F15.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F15-review.md(main 체크아웃), 결정 D:/project/DBModeler/docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md · D-073-p2-g6-dict-scope-view-order-name-preview.md, 목업 docs/ux/mockups/approvals.html + assets/app.js(목업 = 사양).
작업: T-P2-G6F15 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f15, 마지막 1711d6b)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)

## 조정자 판정 — 치명 1 · 높음 5 모두 채택 + 중간 1(07)(지적마다 실패하는 계약 시험 먼저 → 조각 · 설명 · 형 고침)
계약 담당 몫은 **조각의 규칙 문장 · 칸 정의 · 예시 · 계약 시험**이다. BE 동작은 G6F16이 이 문장대로 구현한다 — 그래서 문장은 BE가 시험으로 옮길 수 있게 조건을 빠짐없이 적는다.
- **01(치명) 의견만 남긴 사람이 결재 참여자로 남음**(approvals.openapi.json 1347): 지금 BE는 이력 행의 작성자가 같으면 act를 가리지 않고 결재 참여로 본다(access.ts 171 · approvals.sql.ts 31). 목업은 의견을 `d.comments`에 따로 두고 열람 판정은 `d.hist`만 본다(approvals.html 699 · 773 · app.js 1679). 계약에 못 박는다: **act `comment` 행은 상세 · 목록의 결재 참여(열람) 판정과 ‘처리함’ 목록에서 세지 않는다** — 의견을 남긴 뒤 결재선 권한이 회수된 계정은 상세 404 · 목록 제외. domain에 ‘참여로 세는 act’ 묶음(예: APPR_PART_ACTS — comment · 서버 이력 제외)을 내보내 BE · 시험이 한 곳을 쓰게 한다.
- **02 영향 경고의 건수에 열람 필터 없음**(2802): `impact.warn`에 들어가는 작업본 · 결재 중 · 확정본 건수(목업 494 · app.js 685 ~ 689)도 `impact.use`와 같은 규칙 — 호출자가 볼 수 있는 영역 · 문서만 센다(§13.2). 설명에 명시.
- **03 재검사 문구의 다른 신청 번호**(3064): `recheck`의 문제 문구가 다른 진행 중 신청을 가리킬 때 그 문서에 `canUserSeeDoc`과 같은 판정을 적용하고, 볼 수 없으면 번호 없는 문구로 낸다(기존 검사 문맥 dict-check.ctx.ts 194 ~ 200과 같은 규칙). 설명에 명시.
- **04 `approveBlock`을 주는 조건**(2308): **진행 중 문서 · 지금 DA 단계 · 호출자에게 그 단계 승인 권한이 있고 · 자기 승인 조건 하나 때문에 승인이 막힌 경우에만** 값을 준다. 그 밖(권한 없는 신청자 · 끝난 문서 · 다른 단계)은 칸을 내지 않는다 — 정책 · 최종 승인자 유무가 새지 않게(rules approval-flow.ts 156 ~ 172 순서 그대로).
- **05 `recheck`의 기준**(3064): ‘실제 승인과 같은 판정’ 약속을 뺀다. **조회 = 오늘 검수 기준 판**(목업 462 ~ 468 · BH-approvals-086), **승인 = 제출 사본의 `check_ver`**(지금 동작 model-effects.ts 61 ~ 76 — 바꾸지 않는다)로 나눠 적고, 제출 사본이 없는 옛 문서는 `recheck.model`을 내지 않는다고 적는다. `recheck`를 낼 때 문서 유형에 맞는 하나(`items` = 사전 문서 / `model` = 모델 문서)가 반드시 있도록 스키마를 조인다(oneOf 또는 설명 + 계약 시험).
- **06 모델 문서의 `n`**(2086): 목록 · 상세의 `n`은 **제출 모델의 엔터티 수**(목업 approvals.html 272 · model.html 1524 `E.length`). 변경 건수는 이미 있는 `diffCount`를 쓴다.
- **07 `handledAny`**(2359): 목업 273대로 — 호출자가 작성자인 이력 행이 하나라도 있으면 true(승인 · 반려 · 항목 반려 · 회수 · 재검사 실패). BE가 따로 저장하는 `submit` · `comment`와 서버 이력은 세지 않는다고 명시.

## 조정자 추가(2026-12-09 — G6F11 BE 보고)
- **A 이력 글자 ‘재검사 실패. 승인 취소’**(BH-approvals-115, 목업 approvals.html 895 ~ 899): domain `apprActLabel('recheck_fail')`을 목업 글자 그대로로 바꾼다(지금 ‘재검사 실패’). 이 라벨을 기대하는 기존 단위 시험을 함께 고친다(apps/web · apps/api 시험이 걸리면 파일 · 줄을 보고에 적는다 — 고치는 것은 그 역할 몫).
- **B 사용처 항목 모양**(dict.openapi.json 1122 `usages` — 지금 `{ type: object }` · ‘지금 빈 배열’): G6F11이 채운다. 항목 스키마 `DictUsage`를 닫힌 객체로 정의한다 — `{ kind, systemCode, areaId, areaName, ver, state, entityId, entityName, itemId, name, phys }`(모양은 `git show Jake0415/t-p2-g6f11:apps/api/src/dict/dict-usage.ts`에서 읽는다). 설명: 영역마다 가장 새 버전만 · 지운 영역 제외 · `model.view` 범위 밖 시스템은 목록 · 건수에서 뺌 · 상세에는 50건까지.

## 하지 않는 것
- 08(길이 세는 단위 · NUL) → F-695(G6F16이 기존 approvals-input.ts 입력 처리를 그대로 쓴다).
- BE · FE 구현. PERMS · rbac-matrix 변경. 새 마이그레이션(0018 그대로).

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/api-client apps/api/test/approvals apps/api/test/dict apps/api/test/openapi.test.ts`
- 생성물(types.gen · openapi.json)은 조각에서 다시 만든다(손으로 고치지 않는다).
- RED→GREEN 증거 · 바꾼 파일 줄 커버리지 80%. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고 → `worker_done`: 지적별 고친 조각 줄 · 계약 문장(그대로) · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · BE(G6F16)가 구현 · 시험해야 할 것 목록 · 스스로 정한 것 · 커밋 해시.
