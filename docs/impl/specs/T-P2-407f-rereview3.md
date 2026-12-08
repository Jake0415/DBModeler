역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-407f-fix3.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-407f-rereview2.md
작업: T-P2-407f 재리뷰 3 — 범위 `0d5ff93...f28909f`(worktree t-p2-407f, 수정 3 커밋). **속도 규칙 1: 이전 지적(TP2407f-01 · R1-01 · R2-01)이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · high
## 중점
- R1-01: 시스템 바꾸기 메뉴가 열 때마다 메뉴 전용 조회(키 = 열림 번호 + 세션 확인 epoch, gcTime 0)를 하고, 답 전에는 ‘불러오는 중’만 보이는가. 세션 확인 중(SessionCheckContext)에는 목록 요청을 보류하는가. 이전 계정 · 이전 viewScope의 시스템 이름이 한 번도 그려지지 않는가.
- R2-01: 수정 2의 useMe 캐시 지우기 · catalog 무효화를 되돌린 뒤 그 원인이 사라졌는가. 되돌림이 다른 화면을 깨지 않는가.
- 01: ImportExcelPage가 ?system · ?area 조회 진행 중(isFetching)이면 열지 않고, 둘 다 끝난 뒤 한 번 여는가. 캐시된 오류를 진행 중에 판정에 쓰지 않는가. 늦은 403을 놓치지 않는가.
- 회귀: SessionGate · sessionCheck 변경이 로그인 · 세션 만료 흐름을 깨지 않는가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-R3-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
