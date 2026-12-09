역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08-fix2.md
작업: T-P2-G6F08 재리뷰 2 — 수정 커밋 `0b66c888`만 본다(`git show 0b66c888`). worktree t-p2-g6f08.
모델 · effort: gpt-6.2-sol · medium (수정 2 회차)
## 규칙(속도 규칙 1)
- R1-05 · R1-07이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내). R1-08은 다시 적지 않는다.
## 중점
- head.basis.srcSeq를 판정 기준으로 — 갱신 하한(저장 확인 전 null · 확인 뒤 max(ACK 순번, 앞 판정 기준+1))이 같은 상태값 재판정에서 서버 값을 쓰는지, 하한이 영원히 넘지 못해 로컬 표시가 남는 길(다른 편집자 변경 · srcSeq null 확정본 · 재접속).
- gridSave(seq: ackSeq, waiting) 연결이 저장 실패 · 되돌리기에서 틀어지지 않는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 30줄 이내(접두 TPG6F08-R2-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
