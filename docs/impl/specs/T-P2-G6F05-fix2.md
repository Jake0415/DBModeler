역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F05-rereview1.md(main 체크아웃), 수정 1 지시서 docs/impl/specs/T-P2-G6F05-fix1.md, apps/api/src/auth/auth.controller.ts 177 ~ 185(`/auth/me` 응답 — 읽기만).
작업: T-P2-G6F05 수정 2 — 같은 worktree · 브랜치(Jake0415/t-p2-g6f05, 마지막 fabc60f)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 2)

## 조정자 판정 — 재리뷰 1: 04 · 05 · 06 · 10 · 알림 링크 고쳐짐, 높음 2건 채택(지적마다 실패하는 단위 시험 먼저 → 고침)
- **02 처리 요청 직전 확인이 모자람**(ApprovalsPage.tsx 226 ~ 231 · 315 ~ 329 · 372 ~ 375, BH-approvals-112): ① 세션 확인 뒤 **창 객체만** 견준다 — 같은 문서의 단계가 그사이 바뀌어 창이 사라졌거나 다른 단계 창이면 보내지 않는다. 첫 처리 요청 **직전**에 ‘창이 아직 열려 있음 + 고른 문서 id + 그 문서의 지금 단계 · rev’가 창을 열 때와 같은지 다시 확인한다. ② `/auth/me`가 200이어도 `pwChangeRequired: true`면 처리 요청을 보내지 않고 비밀번호 변경 흐름(로그인 쪽 기존 이동)으로 넘긴다. 네트워크 · 5xx 중단, 401 이동, `finally` 잠금 해제는 그대로 둔다. 시험: 세션 확인을 기다리는 동안 같은 문서의 단계가 바뀐 상세가 도착 → 요청 0번 / `/auth/me` 200 + pwChangeRequired → 요청 0번 + 이동.
- **03(회귀) 늦게 온 옛 상세가 새 상세를 덮음**(ApprovalsPage.tsx 736 ~ 750 · DocPanel.tsx 685 ~ 692, BH-approvals-071): 반려 표시 확인용 개별 조회가 서로 다른 순서로 끝나면 같은 문서의 오래된 응답이 최신 상세를 덮고, 이미 반려된 항목을 다시 표시할 수 있다. 같은 문서에 대해 **가장 늦게 보낸 조회의 응답만** 쓴다(조회 순번 · 또는 응답의 rev가 지금 가진 것보다 낮으면 버림) — 상세 캐시 갱신과 표시 저장 **양쪽** 모두. 시험: 조회 A(먼저 보냄 · 늦게 도착, 항목 pending) · 조회 B(나중 보냄 · 먼저 도착, 항목 반려됨) → 화면 · 표시 저장 모두 B 기준.

## 하지 않는 것
- 01(바구니 저장이 실패해도 ‘n건 돌려보냄’ 표시 — 중간) · 영역 조회 신선도(낮음) → F-702. 07 · 046 · 의견 · 목록 건수 · 막힌 이유 → 연결 회차(D-072).

## 검사(G1 — 고친 범위만)
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/approvals-`
- 합격 시험: 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분 — 7GB 미만이면 돌리지 않는다) 뒤 `npx playwright test approvals-g6b10 --workers=1 -g "BH-approvals-(071|057|066|062|065|072)"` 한 번 · `npx playwright test approvals-g6b11 --workers=1 -g "BH-approvals-(112|094|116|129)"` 한 번. 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · 브라우저를 끈다. 가져온 시험 파일은 커밋하지 않는다.
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. 시도는 3번 · 30분 안에서. 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고 → `worker_done`: 지적별 고친 줄 · RED → GREEN 증거 · 명령별 통과/실패/건너뜀 수 · 스스로 정한 것 · 커밋 해시.
