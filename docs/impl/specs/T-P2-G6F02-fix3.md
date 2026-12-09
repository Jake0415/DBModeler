역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-rereview2.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix2.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md, 목업 docs/ux/mockups/model.html 1508 ~ 1517(확정 신청 실행 순서)(목업 = 사양).
작업: T-P2-G6F02 수정 3 — **이미 있는 worktree · 브랜치**(t-p2-g6f02, Jake0415/t-p2-g6f02, 마지막 1450af4)에서 이어서. 앞 회차 작업자와 다른 새 세션이다 — worktree 환경(.env · DB · 포트)은 이미 맞춰져 있으니 `worktree-env.ps1`을 다시 돌리지 않는다. db:up · npm install 금지. main을 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 3)

## 조정자 판정 — 재리뷰 2: R1-01 · R1-07 고쳐짐, 높음 3건 중 2건 채택 · 1건 기각(지적마다 실패하는 시험 먼저 → 고침)
수정 2의 구조(판정 대상 고정 · 간직한 신청 `unsettled`)는 채택한다. 아래 두 곳만 고친다.
- **R2-01(높음) 간직한 신청을 다시 보낼 때 대상을 견주지 않음**(apps/web/src/pages/model-confirm/ConfirmPanel.tsx 113 ~ 115 · 147 ~ 169): 결과를 모르는 신청을 보낸 뒤 같은 영역 · 버전의 저장 순번이 오르면, 사유 · 참조자가 그대로인 다시 보내기가 옛 `expectedSeq`를 그대로 POST한다. → 간직한 본문을 쓰기 **전에** 지금 제출 대상(`submitTarget`의 areaId · ver · expectedSeq)과 간직할 때의 대상을 견준다. **다르면 간직본을 버리고 새 신청 흐름**(판정 → 새 본문 · 새 키)으로 간다. 같은 자리에서 **계정도 견준다**(참고 R2-04 — 간직할 때의 계정 epoch를 함께 적어 두고, 다르면 버린다. D-056: 앞 계정의 본문 · 키가 새 계정으로 나가지 않게).
- **R2-03(높음 · 수정 2의 회귀) POST 직전 보류 · 권한 · 잠금 확인이 없어짐**(ConfirmPanel.tsx 126 ~ 169): 수정 2가 이 확인을 연결 문서 조회 **앞**으로 옮겨, 조회하는 동안 같은 영역 · 버전에 미저장 편집이 생기거나 권한 · 잠금이 바뀌어도(저장 순번은 그대로) POST가 나간다. → **안내 순서(R1-07)는 그대로 두고**, POST 바로 앞에서 최신 보류 · 권한 · 잠금을 **한 번 더** 확인한다(목업 1509). 간직한 신청을 다시 보내는 길도 같은 확인을 거친다. 걸리면 보내지 않고 맨 앞의 확인과 같은 안내를 낸다.
- **기각 — R2-02(참조자 `null → []`인데 같은 키)**: 두 경우 모두 직렬화한 본문에 `cc`가 없어 **서버에 가는 요청이 같다**. 같은 본문에 같은 키를 쓰는 것이 멱등 키의 뜻이다(앞 신청의 결과를 그대로 받는다). 고치지 않는다 — 다만 ‘입력은 달라 보여도 본문이 같으면 같은 키’임을 시험 한 건으로 고정한다(다음 회차에서 다시 흔들리지 않게).
- 참고 R2-05(판정 대기 · 실패 안내가 잠금 · 보류 · 권한 이유를 덮음)는 followups(F-712) — 손대지 않는다.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm`
- E2E는 이번 회차에 돌리지 않는다(바뀌는 것은 다시 보내기 · POST 직전 확인뿐 — 수정 2의 결과 그대로).
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
쓰기 범위: apps/web/src/pages/model-confirm/* + 그 시험(시험 도우미 포함). G6F01이 고치는 캔버스 파일 · 목업 · packages · e2e 금지. 가져온 보강 시험 파일은 커밋하지 않는다.
보고 → `worker_done`: 지적별 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
