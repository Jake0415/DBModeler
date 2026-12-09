역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F24-review.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F24.md, 결정 D-085, 목업 docs/ux/mockups/model.html 217 · 1655 ~ 1663(목업 = 사양)
작업: T-P2-G6F24 수정 1 — 같은 worktree · 브랜치(t-p2-g6f24 · Jake0415/t-p2-g6f24, 마지막 39ec1076)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.** 범위는 D-085 예외 그대로(packages/domain · rules · api-client 조각/생성물 · apps/api dict · apps/web 모델 화면 — 잠금 파일 · PERMS · 마이그레이션 제외).

## 조정자 판정
| 지적 | 판정 |
|---|---|
| 01(높음) — match=contains에서 초성 입력이 chosung 열을 검색(rules dict-search.ts 145) | **고친다** — contains는 이름 · 약어만(목업 217). 초성 검색은 auto에만 |
| 02(높음) — 속성명 자동완성에 약어만 일치하는 용어도 뜸(ModelPage.tsx 1034) | **고친다** — 목업 1659는 **이름(n) 포함만** 최대 30. 이름 조건을 30건 자르기 전에 적용해야 한다: 계약 match 열거에 `name`(이름만 포함, 정확 → 앞부분 → 포함 순)을 더해 자동완성 · 비슷한 용어가 쓰는 것을 추천. 사전 탭은 contains(이름 · 약어, 목업 217) 유지. 더 단순한 같은 효과 방법이 있으면 이유를 보고 |
| 03(높음) — 비슷한 용어가 첫 두 글자만 검색(ModelPage.tsx 1034) | **고친다** — 목업 1660 ~ 1663: 입력의 **모든 인접 두 글자 조각**(중복 제거) 중 하나라도 이름에 포함, 정확 일치 목록(hit)에 있는 것 제외, 최대 20. 조각별 조회를 합치든 서버 한 번이든 결과가 목업과 같으면 된다. 시험: 뒤쪽 조각만 일치하는 후보가 나옴 |
| 04(중간) — DictTab totalCapped 버림 | 넘김(F-765) |
| 05(중간) — `match=` 빈 값이 auto | 넘김(F-766) |
| 06(중간) — ILIKE 순위의 대소문자 | 넘김(F-767) |

## 검사(G1)
- `npm run typecheck`(F-397 임시 tsconfig 방식은 보고에 적기) · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules/test/dict-search.test.ts apps/api/test/dict packages/api-client apps/web/test/model-dict-port-g6f24.test.ts` · 통합 dict.search
- RED → GREEN 증거(01 · 02 · 03 각각). 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 지적별 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
