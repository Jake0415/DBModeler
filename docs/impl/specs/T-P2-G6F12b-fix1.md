역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F12b-review.md, 앞 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F12b.md, 설계 docs/arch/01-backend-architecture-v1.md §13.2(열람 범위)
작업: T-P2-G6F12b 수정 1 — 같은 worktree · 브랜치(t-p2-g6f12b · Jake0415/t-p2-g6f12b, 마지막 37d386d)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)

## 조정자 판정(리뷰)
| 지적 | 판정 |
|---|---|
| TPG6F12B-01(치명) — 영역 만들기 · 고치기 응답(POST · PATCH, `area.info`)이 호출자의 모델 열람 범위(`model.view`)를 보지 않고 작업본 · 확정본 테이블 수를 돌려준다(조회 범위가 담당 시스템으로 좁혀진 Admin) | **고친다** |
| TPG6F12B-02(높음) — 체크포인트 · 갱신이 아직 없는 새 작업 버전을 `tables: 0`으로 센다(공동 편집은 같은 버전을 기준 확정본으로 연다 — apps/collab/src/doc-ctl.ts 193) | **고친다** |
| TPG6F12B-03(높음) — 지운 · 없는 영역의 PUT …/work가 403 FORBIDDEN_SCOPE인데 계약 조각(model-work.openapi.json 16 · 197)은 404 NOT_FOUND | **구현(403)을 그대로 두고 계약 조각을 구현에 맞춘다.** 이유: 범위 밖에 실제로 있는 영역은 403인데 지운 · 없는 영역만 404이면 응답 차이로 범위 밖 영역이 있는지가 드러난다 — 같은 모듈의 `next` 등과 같은 규칙(존재를 드러내지 않음)이 맞다 |
| TPG6F12B-04(중간) — 작성 상태 감사 행의 시스템 코드가 비어 있음 | 넘김(F-718) — 고치지 않는다 |

## 먼저
- `git merge --no-edit main`으로 main을 받는다(G6F15 · G6F11 · G6F01이 들어와 있다). 생성물(openapi.json · types.gen · operations.gen)이 부딪히면 손으로 맞추지 말고 **앞에서 쓴 생성 명령으로 다시 만든다**. 소스(apps/api/src)가 부딪히면 멈추고 조정자에게 `orca orchestration ask`로 묻는다.

## 고칠 것
1. **01 — 모델에서 나온 칸은 한 곳에서, `model.view` 범위를 확인한 뒤에만 돌려준다.** 목록 · 상세 · POST · PATCH 네 응답이 같은 계산 함수를 지나게 하고(응답마다 따로 판정하지 않는다), 호출자가 그 영역의 모델을 볼 수 없으면(`model.view` 없음 또는 열람 범위 밖) `tables` · `work` · `ownerName` · `reviewStep` · `submittedAt`은 **계약 조각이 ‘볼 수 없을 때’로 정한 값**(조각 설명에 없으면 목록이 지금 범위 밖 영역에 쓰는 값과 같은 값 — 숫자 0 · 비어 있는 값)을 낸다. 볼 수 없는 작업본 · 확정본 · 제출 사본의 수가 숫자로 나가지 않아야 한다. 바뀐 것이 없는 PATCH 응답도 같다.
2. **02 — 저장된 작업본이 아직 없으면 공동 편집과 같은 기준 확정본으로 센다.** 새 작업 버전에 체크포인트 · 갱신이 없을 때 `tables`는 collab이 처음 열 때 쓰는 기준(기준 확정본)의 살아 있는 엔터티 수다(호출자가 그 확정본을 볼 수 있을 때만 — 1번 규칙 그대로). 모델을 열기 전과 연 뒤의 `tables` · 작성 상태가 같아야 한다. 질의 수는 영역 수와 무관하게 유지(묶어 읽기).
3. **03 — 계약 조각을 구현에 맞춘다(허용 예외).** `packages/api-client/contract/fragments/model-work.openapi.json`의 `modelVersionsSetWork` 설명과 응답 정의에서 ‘지운 · 없는 영역 404 NOT_FOUND’를 ‘403 FORBIDDEN_SCOPE(지운 · 없는 영역 포함 — 존재를 드러내지 않는다, 같은 모듈 `next`와 같은 규칙)’로 고친다. 그 조각의 이 한 연산 밖은 건드리지 않는다. 고친 뒤 생성물을 명령으로 다시 만들고, 조각 시험(packages/api-client/test)에 이 응답을 단언하는 곳이 있으면 그 단언만 맞춘다(강한 단언 유지). **그 밖의 packages/* 변경은 금지.**
- 범위: apps/api/src/model-versions · catalog(+ 시험) · 위 조각 한 연산 · 생성물. 알림 · workTouch · 감사 시스템 코드는 건드리지 않는다.

## 시험(실패하는 시험 먼저 — RED 확인 → GREEN)
- 01: 조회 범위가 담당 시스템으로 좁혀진 Admin이 범위 밖 시스템의 영역을 PATCH(바꾼 값 있음 · 없음) · POST → 응답의 모델 칸이 ‘볼 수 없을 때’ 값이다(작업본 · 확정본에 엔터티가 있어도 수가 나가지 않음). 같은 Admin의 담당 시스템 영역은 실제 값. 목록 · 상세도 같은 값(네 응답 일치).
- 02: 확정본(엔터티 n개)이 있는 영역에 다음 작업 버전을 만들고 **본문을 넣지 않은 채** 목록 · 상세를 읽으면 `tables = n`. 이어 작업본을 저장한 뒤(실제 경로 또는 지금 시험 준비 방식)에는 저장된 작업본 기준. 통합 시험 301줄 부근의 ‘조회 전에 v2에 본문을 직접 넣는’ 준비는 이 시험에서는 쓰지 않는다.
- 03: 지운 영역 · 없는 영역 PUT …/work → 403 FORBIDDEN_SCOPE(지금 시험 유지) + 계약 조각의 응답 정의와 일치.
- 기존 통합 16건 · 단위 시험은 그대로 통과(기대값을 바꿔야 하면 바꾸지 말고 보고).

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api packages/api-client` · `npm run test:integration`(자기 worktree DB) · 바꾼 파일 줄 커버리지 80%.
- 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

쓰기 범위: apps/api(+ 시험) · 위 허용 예외(조각 한 연산 · 생성물 · 그 단언). db:up · npm install 금지.
보고 → `worker_done`: 세 항목 각각 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · ‘볼 수 없을 때’ 값으로 정한 것 · 스스로 정한 것 · main 받은 커밋 · 커밋 해시.
