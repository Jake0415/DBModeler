역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6B16-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6B16-fix1.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B16 · 재배정 행)
작업: T-P2-G6B16 재리뷰 1 — 범위 `9bfdcef...5a15c0f`(worktree t-p2-g6b16). 수정 1이 TPG6B16-01 ~ 14(높음 14건)를 고쳤는지 + 고친 부분만 본다. 시험 파일 3개(e2e/behaviors/req-g6b16-a · b · c.spec.ts).
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 14건이 고쳐졌는지 건마다 한 줄 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내).
## 중점
- 고친 시험이 통과만 하는 시험이 되지 않았는지: 기대 완화 · 단언 삭제 · test.skip · test.fixme · 조건부 건너뜀 · `.first()`로 넘기기 · 화면 값 베껴 기대값 만들기.
- E2E에서 DB 직접 쓰기 없음(API · 화면으로만 준비) · 범위 밖 파일 수정 없음.
- 직렬 풀기(describe.serial 제거)로 시험끼리 자료가 겹쳐 서로 깨지는 길(같은 이름 · 같은 영역을 여러 시험이 씀).
- 조정자가 이미 아는 것(지적하지 않음): 제품 결함으로 실패하는 행(G6F01 · F03 · F07 · F08 · F11 몫)은 시험이 실패하는 것이 맞다 · PH-R02 시험 삭제는 P3 재배정(장부) · PN-32 후보 등록은 P3 · R-20 area.manage는 W1 밖(배정 재검토) · c 파일 19개와 MD-36 · DG-R01은 메모리 부족으로 아직 돌리지 못함(정적 확인만).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 50줄 이내(접두 TPG6B16-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
