역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F07-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F07-fix1.md(조정자 판정 표 — 01 · 02 · 04 · 05 고침, 03은 서버 거부 처리 시험만(F-737), 06 ~ 10 넘김(F-738))
작업: T-P2-G6F07 재리뷰 1 — 수정 커밋 `017a281c`만 본다(`git show 017a281c`). worktree t-p2-g6f07.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 · 02 · 04 · 05(+ 03 서버 거부 처리)가 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). 06 ~ 10 · F-737은 다시 적지 않는다.
## 중점
- 01: 확인 실패(unknown)면 POST/PATCH 0회 · 입력 유지, 저장 직전 재확인, 열 때 실패면 열고 저장 때 다시.
- 02: 창 닫힘 · 취소 뒤 늦은 응답 버림(useAlive), 생성 잠금이 성공 뒤 이동까지 · 실패 때는 풀리는지(영구 잠김 회귀), 멱등 키 처리.
- 04: 이전 확정본 문서 번호를 approvalsGet 200일 때만 — 판정 전 번호 없음, 같은 버전 한 항목, 조회 실패(네트워크 · 500)를 ‘못 봄’으로 처리하는지. 조정자 판단: 문서별 GET은 받아들임(확정본 수가 적음, BE로 옮기는 것은 F-741).
- 05: ?system= 안에서만 기본 영역, 볼 수 없는 코드 · 영역 없음은 빈 상태.
- 조정자가 아는 것(지적하지 않음): 목업에 없는 확인 실패 문구 하나 · ddl-027 soft 3건(G6F10) · E2E 2회 시도.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F07-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
