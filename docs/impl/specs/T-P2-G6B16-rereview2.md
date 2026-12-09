역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6B16-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6B16-fix2.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B16 · 결정 행)
작업: T-P2-G6B16 재리뷰 2(마지막 회차 — 이 결과로 조정자가 바로 결정한다) — 범위 `5a15c0f...463501e`(worktree t-p2-g6b16, 커밋 58abb7d · 463501e). 수정 2가 재리뷰 1의 남은 9건 + 회귀 1건(R1-01 · 05 · 07 · 08 · 09 · 10 · 11 · 13 · 14 · 15)을 고쳤는지 + 고친 부분만 본다. 시험 파일 3개(e2e/behaviors/req-g6b16-a · b · c.spec.ts).
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 10건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
## 중점
- 고친 시험이 통과만 하는 시험이 되지 않았는지: 기대 완화 · 단언 삭제 · test.skip · test.fixme · 조건부 건너뜀 · `.first()`로 넘기기 · 화면 값 베껴 기대값 만들기. 특히 ① R1-15(c:113 ~ 122) ‘모두 체크될 때까지 기다린 뒤 풀고 대상만 체크’가 기본 체크 수 확인을 없애지 않았는지 ② R1-09(c:232 ~ 270) 기대 약어를 사전 검색 API에서 읽는 것이 화면 값 베끼기가 아닌지 ③ 463501e(실행에서 드러난 시험 쪽 보정)가 실패하던 단언을 느슨하게 만든 곳이 없는지 ④ DG-R01 알림 조사를 목업 josa 규칙(docs/ux/mockups/assets/app.js)대로 고친 기대가 목업 글자와 같은지.
- E2E에서 DB 직접 쓰기 없음(API · 화면으로만 준비) · 범위 밖 파일 수정 없음 · 접두별 영역(R1-01)으로 시험끼리 자료가 겹치지 않는지.
- 조정자가 이미 아는 것(지적하지 않음): 제품 결함 · 다른 작업 대기로 실패하는 행(G6F01 · F02 · F03 · F04 · F06 ~ F09 · F11 몫)은 시험이 실패하는 것이 맞다. MD-07(복합어 규칙 근거 없음) · R-20 area.manage · R-19는 재배정 후보. ST-R08 준수율 기대(목업 updateComp 50% ↔ 설계 MD-54 25%)는 조정자가 따로 결정한다. MD-36(가상화로 그려진 행 수) 기대는 재검토 후보.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6B16-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
