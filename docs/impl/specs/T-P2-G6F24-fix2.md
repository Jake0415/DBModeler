역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F24-rereview1.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F24-fix1.md, 목업 docs/ux/mockups/model.html 1660 ~ 1663
작업: T-P2-G6F24 수정 2 — 같은 worktree · 브랜치(t-p2-g6f24 · Jake0415/t-p2-g6f24, 마지막 6ae9d631)에서 이어서. main을 다시 받지 않는다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
> 새 세션이다 — 먼저 docs/impl/roles/_common.md · docs/impl/roles/be.md를 읽는다. worktree-env.ps1을 다시 돌리지 않는다 · db:up · npm install 금지. **명령은 한 줄짜리 단순 명령만(heredoc · 긴 && 묶음 금지), 파일 수정은 Edit/Write 도구로.**

## 조정자 판정
| 지적 | 판정 |
|---|---|
| R1-04(높음 · 회귀) — `고객 번호`의 조각 `객 `이 API에서 `객`으로 잘려 한 글자만 겹치는 `객체유형`이 비슷한 용어에 들어감(dictPort.ts 32) | **고친다** — 화면 쪽에서 합친 뒤 **후보 이름이 원래 두 글자 조각을 그대로 포함하는지 다시 거른다**(목업 1662 `TERMS[i].n.includes(g)`와 같은 결과). 공백이 낀 조각은 서버에 보내지 않아도 된다(목업에서도 공백 없는 용어명과는 맞지 않음 — 이유를 주석에). 시험: `고객 번호` → 한 글자만 겹치는 후보 제외 · `객 ` 조회 없음 |
| R1-05(중간) — 조각 수만큼 병렬 요청 · 건수 표시와 목록 열기에서 같은 묶음 재조회 · 늦은 요청 취소 없음 | 넘김(F-770) |
## 검사(G1)
- `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-dict-port-g6f24.test.ts apps/web/test/model` · typecheck는 F-397 임시 tsconfig 방식으로 apps/web 확인(보고에 적기).
- RED → GREEN 증거. 시도는 3번 · 30분 안에서. E2E는 돌리지 않는다.
보고 → `worker_done`: 고친 파일 · 줄 · RED → GREEN · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
