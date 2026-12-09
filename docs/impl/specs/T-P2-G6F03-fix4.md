역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F03-rereview3.md, 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F03-fix3.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md(계정이 바뀌면 앞 계정의 응답 · 캐시를 쓰지 않는다).
작업: T-P2-G6F03 수정 4 — **이미 있는 worktree · 브랜치**(t-p2-g6f03, Jake0415/t-p2-g6f03, 마지막 a8d1e43)에서 이어서. 앞 회차 작업자와 다른 새 세션이다 — worktree 환경(.env · DB · 포트)은 이미 맞춰져 있으니 `worktree-env.ps1`을 다시 돌리지 않는다. db:up · npm install 금지. main을 받지 않는다.
모델 · effort: claude-opus-5-5 · **high** (수정 4)

## 조정자 판정 — 재리뷰 3: R2-01 · R2-02 고쳐짐, 새 치명 1건 채택(실패하는 시험 먼저 → 고침)
- **R3-01(치명) 줄 [고치기] 응답이 계정을 확인하지 않음**(apps/web/src/pages/dictionary/request/RequestPanel.tsx 460 ~ 464 `editRow`): 같은 주소에서 `dict.request` 권한이 있는 **다른 계정으로 바뀌면 패널이 그대로 남을 수 있다**(DictionaryPage.tsx 1006 마운트 조건). 이때 앞 계정의 [고치기] 상세 응답은 `alive`만 보고 통과해, 앞 계정의 미신청 변경값을 새 계정의 폼에 채운다 → 새 계정이 [바구니에 반영]을 누르면 그 값이 새 계정 바구니에 저장된다.
  - 고침: **늦은 응답을 버리는 조건을 한 함수로** 둔다 — 요청을 시작할 때 `살아 있음 + 계정 epoch`(변경 반영은 여기에 폼 서명)를 잡아 두고, `chgRun` · `addRun` · `editRow` 세 곳이 모두 그 함수를 쓴다. 길마다 조건을 따로 적지 않는다(이번 지적의 원인 — editRow만 epoch 비교가 빠졌다). 버린 뒤 진행 표시 · 버튼 잠금이 남지 않게 한다.
  - 시험(R3-04가 짚은 빈 곳): `applyIdentity`만 직접 부르는 시험이 아니라, **새 계정이 실제로 표시된 뒤** 앞 계정의 [고치기] 응답이 늦게 도착 → 폼에 채워지지 않고 새 계정 바구니에 아무것도 쓰이지 않음. 같은 꼴로 변경 반영 · 새 항목 담기도 한 건씩(이미 통과하면 회귀 방지용으로 둔다).
- 참고 R3-02(뒤로 가기로 `req` · `basket`이 빠져도 패널이 남아 대기 중인 반영이 이어짐) · R3-03(참조가 잘렸을 때 반영 알림에 실제로 담긴 건수 없음)은 followups(F-710) — **손대지 않는다**. 위 한 함수로 묶는 것 밖의 구조는 그대로 둔다.

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/dict-`
- E2E는 이번 회차에 돌리지 않는다(바뀌는 것은 늦은 응답 처리뿐 — 수정 3의 7/12 그대로).
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
쓰기 범위: apps/web/src/pages/dictionary/request/* + 그 시험. 목업 · packages · e2e 금지. 가져온 보강 시험 파일은 커밋하지 않는다.
보고 → `worker_done`: 고친 줄 · 세 곳이 같은 함수를 쓰는지 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
