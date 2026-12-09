역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 2 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview2.md, 수정 3 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08-fix3.md
작업: T-P2-G6F08 재리뷰 3 — 수정 커밋 c08f65dd만 본다(`git show c08f65dd`). worktree t-p2-g6f08.
모델 · effort: gpt-6.2-sol · high (수정 3 회차)
## 규칙(속도 규칙 1)
- 이전 지적 R2-01 · R2-02 · R2-03(+ R1-05 · R1-07)이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 작업자 판단 1: 내 편집 / 원격 변경을 ‘이 탭 편집 수(afterTransaction origin LOCAL 또는 UndoManager)’로 가르는 것이 맞는지 — 같은 렌더에 섞일 때 · 다른 탭 같은 사용자 · 재접속에서 판정이 영영 가려지는 길이 없는지.
- 판단 2: 원격 변경 하한 = ‘본 뒤 시작한 조회’ — 그 조회가 원격 변경 저장 전 투영을 읽어 옛 판정을 받아들이는 길.
- 판단 3: 실행 취소 때 base 판정 값을 바로 쓰고 하한을 실행 취소 ACK로 다시 거는 것 — 중간 판정이 덮지 않는지, base가 오래된 판정인 경우.
- AttrGrid 3초 재조회: 기다리는 행이 영영 안 풀리는 경우(srcSeq null 등) 무한 재조회 · 언마운트 정리.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F08-R3-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
