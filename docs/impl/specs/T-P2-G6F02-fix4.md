역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, .claude/skills/tdd-workflow/SKILL.md, 재리뷰 3 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F02-rereview3.md, 앞 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F02-fix3.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-056-p2-407f-identity-change-cache.md
작업: T-P2-G6F02 수정 4 — 이미 있는 worktree · 브랜치(t-p2-g6f02 · Jake0415/t-p2-g6f02, 마지막 c116732)에서 이어서 — worktree-env.ps1 다시 돌리지 않는다 · db:up · npm install 금지 · main을 받지 않는다.
모델 · effort: claude-opus-5-5 · high (수정 4 — 새 세션)

## 원인 점검(조정자, 수정 3 뒤)
- 계정이 바뀐 뒤의 처리를 ‘간직한 신청’ 한 길에만 넣어서, 그 옆의 값(사유 · 참조자 입력, 진행 중인 판정 · 연결 문서 조회)이 앞 계정 것 그대로 다음 길로 넘어간다. 길마다 하나씩 막지 말고 **계정이 바뀌면 패널의 계정별 상태를 통째로 버리고, 요청을 시작한 계정을 POST 바로 앞에서 한 번 더 확인**하는 두 가지로 끝낸다.

## 고칠 것 — TPG6F02-R3-01(높음) 한 건(ConfirmPanel.tsx 125 ~ 138 · 176 ~ 189)
1. **계정이 바뀌면 앞 계정의 입력을 넘기지 않는다**: 사유(why) · 참조자 고름(cc) · 간직한 신청(unsettled) · 멱등 키 · 진행 표시를 계정(epoch 또는 계정 id)이 바뀌는 순간 모두 처음 값으로 되돌린다. 방법은 정한다 — 계정별 `key`로 패널 안쪽을 새로 만들거나(G6F03 수정 4가 RequestPanel에 쓴 방식), 한 곳에서 초기화. 같은 계정으로 /auth/me만 다시 확인한 경우에는 입력이 남아야 한다.
2. **요청을 시작한 계정을 POST 바로 앞에서 확인한다**: `go()`가 시작할 때 계정 epoch를 잡고, 판정 · 연결 문서 조회(await) 뒤 **POST 바로 앞**에서 지금 epoch와 견줘 다르면 보내지 않는다(본문 · 키를 만들지 않고 조용히 끝냄 — 진행 표시 · 잠금은 풀림). 수정 3의 `refused()`(보류 · 권한 · 잠금)와 같은 자리에 넣되, 간직본 재전송 길 · 새 신청 길 둘 다 지난다.
- 범위: apps/web/src/pages/model-confirm/ConfirmPanel.tsx(+ 필요하면 그것을 그리는 한 줄) + 시험. R2-03(고쳐짐) · 안내 순서(R1-07) · 판정 대상 확인(R1-02)은 건드리지 않는다. R3-02(중간 — 대상 없음 안내보다 판정 대기 안내가 먼저)는 넘김(F-715) — 고치지 않는다.

## 시험(실패하는 시험 먼저 — RED 확인 → GREEN)
- A가 사유 · 참조자를 넣고 [확정 신청] → 판정(또는 연결 문서) 조회 중 B로 바뀜 → 조회가 끝남: **POST가 나가지 않는다**(요청 0건), 진행 표시가 풀린다.
- A가 결과를 모르는 신청을 간직한 채 B로 바뀜 → B가 [확정 신청]: 본문에 **A의 사유 · 참조자가 없다**(B가 넣은 값 또는 빈 값 규칙대로) · A의 멱등 키가 아니다.
- 계정이 바뀐 뒤 패널의 사유 · 참조자 칸이 처음 값이다(화면 값 단언).
- 회귀 막이: 같은 계정으로 /auth/me를 다시 확인하면 입력 · 간직본이 남고 재전송은 같은 본문 · 같은 키다(수정 3 시험 10건 통과 유지). 재리뷰 3이 짚은 ‘별도 캐시에서 epoch만 올린 뒤 키만 비교’ 시험(model-confirm-g6f02-fix3.test.ts 78 ~ 82 · 126 ~ 140)은 실제 계정 전환(시험 도우미 ConfirmLive.setMe)으로 본문까지 단언하게 고친다.

## 검사(G1)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-confirm --coverage --coverage.include=apps/web/src/pages/model-confirm/ConfirmPanel.tsx`(줄 80%).
- E2E는 돌리지 않는다(계정 전환 경로 — 단위 시험으로 판정).
- 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 가져온 보강 시험 파일은 커밋하지 않는다.

쓰기 범위: apps/web(+ 그 시험). packages/* · 목업 · e2e 금지.
보고 → `worker_done`: 두 항목 각각 고친 파일 · 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
