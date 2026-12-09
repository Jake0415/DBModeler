역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F19-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F19.md, 결정 D-082 · D-057(§2 연결 판정), 목업 docs/ux/mockups/model.html 2750 부근 · import-excel.html 488 부근(목업 = 사양)
작업: T-P2-G6F19 수정 1 — 같은 worktree · 브랜치(t-p2-g6f19 · Jake0415/t-p2-g6f19, 마지막 ff736a9d)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — 신청 영역 model.view 검사가 트랜잭션 안에만 있어, 권한 회수 · 영역 삭제 뒤 같은 Idempotency-Key로 저장된 201이 재생됨(approvals.service.ts 354 · idempotency.interceptor.ts 175) | **고친다** — 재생 전에도 같은 영역 검사(가드 쪽 또는 assertCreateScope에서 area도 검사). 통합 시험: 첫 신청 201 → 권한 회수(또는 영역 off) → 같은 키 다시 → 400 VALIDATION_FORMAT field area |
| 02(높음) — stdEst가 고유 논리명마다 바인드 매개변수를 만들어 65,535개를 넘으면 계획 조회 실패(std-est.ts 60) | **고친다** — 이름 배열을 매개변수 하나(`= any($1::text[])` 등)로. 단위/통합 시험: 많은 이름(한도 근처를 흉내 내는 큰 배열)에서 계획 응답 |
| 03(높음) — 신청 연결 행 doc을, 그 문서에 행과 같은 이름 · 종류의 미반려 추가 항목이 있는지 보지 않고 붙임(std-align.service.ts 132) | **고친다** — D-057 §2 연결 판정(rules std-judge 쪽 기존 함수)을 재사용. 시험: 맞는 엔터티 연결 = doc 있음 · 종류 다름 = 없음 · 항목 반려 = 없음. 지금 시험(속성 용어 문서 번호를 엔터티 g2에 기대)을 바르게 고친다 |
| 04(높음) — 엔터티 `T-DONE + apply_term`이 물리명 · 용어 id만 반영하고 완료된 reqDoc 연결을 남겨, 다시 판정해도 T-DONE으로 승인 완료 띠에 다시 뜸(rules std-align.ts 120 · 목업 model.html 2750) | **고친다**(D-082 rules 예외 안) — 이 조합에서 신청 연결을 지운다(목업처럼). 시험: 반영 뒤 그 행이 승인 완료 목록에서 빠짐 |
| 06(중간) — 파일 전체 막힘(commitGate blocked)인데 stdEst.cols > 0(목업 import-excel.html 488은 0) | **함께 고친다**(한 줄) — 전체 막힘이면 분해 생략 · 0 |
| 05(중간) — 계획 조회마다 분해 목록을 다시 만듦 | 넘김(F-749) |

## 범위
- apps/api(approvals · model-imports · std-align) + 시험, D-082 예외의 packages/rules/src/std-align.ts + 시험. 다른 packages · apps/web · e2e · 목업 금지.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api packages/rules/test/std-align.test.ts` · 통합: approvals-g6f16 · std-align · model-imports
- RED → GREEN 증거(5건 각각). 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
