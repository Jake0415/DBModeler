역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F27-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F27.md, 결정 D-084 · D-070
작업: T-P2-G6F27 수정 1 — 같은 worktree · 브랜치(t-p2-g6f27 · Jake0415/t-p2-g6f27, 마지막 1df12095)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1 · 도구 작업 — 수정 2회까지)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/qa.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다(단 판정이 building에 멈추면 F-781대로 `-Reset -Seed -TestAccounts`) · db:up · npm install 금지.
> **명령은 한 줄짜리 단순 명령만. heredoc 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다. E2E에서 DB 직접 insert 금지.
> e2e/scenarios/support.ts는 동시에 도는 T-P2-G6F28 수정 1이 고친다 — 건드리지 않는다.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — 194 두 경우가 테이블명 경고 · 빈 제약 표만 봐서 UK 유무 · 컬럼이 틀려도 통과(model-g6b03 1083) | **고친다** — 물리명이 있는 자식을 준비해, 첫 경우는 UK 컬럼(자식 FK 컬럼)을, 둘째 경우는 정확한 PK와 UK 없음을 단언. 목업 2935 pkOnly 결함 의심(F-784)과 부딪치면 BH-model-194 행 문구(사양)를 따르고 근거를 주석에 |
| 02(높음) — S-07 이름 숨김 검사가 카탈로그 응답을 못 받거나 본문 읽기 실패여도 통과(s07-scope-403 156 · screenMoved) | **고친다** — 대상 카탈로그 성공 응답이 1건 이상이고 허용 영역 이름이 본문에 있음을 먼저 단언한 뒤, 범위 밖 시스템 · 영역 이름 없음을 단언. 읽기 실패를 빈 문자열로 바꾸지 않는다 |
| 03(높음) — 249 후반이 갱신 뒤 사라지는 버튼을 다시 누르고 실패를 삼킨 채 토스트를 기다림(model-g6b04 602) | **고친다** — 목업대로(model.html 1224 · app.js 3322): 갱신 뒤 패널 버튼이 사라지고 트리 갱신 항목이 흐림 + 이유 표시인지 단언. 클릭 실패를 삼키는 코드 없앰 |
| 05(중간) — 514 빈 상태 · 채운 목록 단언이 느슨함(model-g6b07-b 418) | **함께 고친다** — 빈 상태 행 0개, 채운 상태 전체 행 1개 + ‘엔터티 1 · 관계 1’(model.html 2423 · 2435) |
| 06(중간) — 387 `_(PK\|FK)\d*`가 FK 행 하나로도 통과(model-g6b06 360) | **함께 고친다** — 시험 테이블 물리명으로 `<테이블>_PK`를 계산해 그 행을 정확히 단언 |
| 04 · 07(중간) | 넘김(F-785, P3) |

## 범위
- 지난번 범위(e2e/behaviors · e2e/scenarios 해당 파일 + 도우미). support.ts 제외. apps/* · packages/* · 목업 금지.

## 검사
- `npm run lint`
- Playwright(여유 메모리 6GB 이상): 고친 행만 `-g`로 `--workers=1` 1번씩(194 · S-07 · 249 · 514 · 387). 목업대로인데 화면이 다르면 실패 그대로 두고 FE 몫으로 보고.
- 시도는 3번 · 30분 안에서.
보고 → `worker_done`: 지적별 고친 줄 · 근거 줄 · 명령별 통과/실패/건너뜀 수 · FE 몫 · 커밋 해시.
