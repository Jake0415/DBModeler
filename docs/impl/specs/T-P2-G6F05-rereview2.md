역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F05-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F05-fix2.md
작업: T-P2-G6F05 재리뷰 2 — 범위 `fabc60f...b302e6c`(worktree t-p2-g6f05, 2파일 — apps/web/src/pages/approvals/ApprovalsPage.tsx + 시험). 수정 2가 재리뷰 1의 높음 2건(02 처리 요청 직전 확인 · 03 늦게 온 옛 상세)을 고쳤는지 + 고친 부분만 본다. 짧은 확인이다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 02 · 03 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖은 ‘참고’(3건 이내).
- 01(바구니 저장 실패 시 건수) · 영역 조회 신선도는 F-702로 보냈으니 다시 적지 않는다.
## 중점
- 02(run): 첫 처리 요청 직전에 ‘창이 열려 있음 + 고른 문서 id = 창의 문서 + 상세 캐시의 지금 단계 · rev = 창을 열 때의 단계 · rev’를 확인하는지 — 캐시에 그 문서 상세가 없을 때(다른 문서를 열어 캐시가 비워진 경우)를 ‘같음’으로 보고 보내는 길이 없는지. `/auth/me` 200 + pwChangeRequired에서 처리 요청이 0번이고 이동하는지. 어긋났을 때 창만 닫고 알림이 없는 것이 사용자를 헷갈리게 하는지는 참고로. 잠금(running)이 이른 반환 모든 길에서 풀리는지.
- 03(verifyMark): ‘응답 rev가 지금 가진 상세의 rev보다 낮으면 버림’ — rev가 같은 두 응답의 내용이 다를 수 있는 경우가 있는지(서버가 rev를 올리지 않고 바꾸는 칸), 상세 캐시 갱신과 표시 저장이 같은 최신 상세를 쓰는지, 수정 1에서 고친 ‘앞 표시가 사라지지 않음’이 유지되는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 20줄 이내(접두 TPG6F05-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
