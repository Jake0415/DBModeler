역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, 재리뷰 1 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F14-rereview1.md, 수정 2 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F14-fix2.md
작업: T-P2-G6F14 재리뷰 2 — 범위 `eeab0b1...9de7e36`(worktree t-p2-g6f14). 수정 2가 TPG6F14-R1-01(치명 — 숨긴 항목 abbr는 kind word에서만)을 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- R1-01 ‘고쳐짐 / 안 고쳐짐(근거)’. 볼 것: 숨긴 항목 oneOf(DictCheckHiddenWord · DictCheckHiddenOther)가 kind로 서로 겹치지 않는지, 단어 외 종류에 abbr · 그 밖의 칸이 통과할 길이 없는지(additionalProperties · enum · required), 거부 시험이 실제로 그 경우를 잡는지, 보이는 항목 분기로 숨긴 항목이 통과하지 않는지.
- 새 지적은 **치명**이거나 **수정 2가 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’.
- R1-02(서버 openFor 교체 — BE G6F11) · R1-03(F-680)은 다시 적지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(막는 것만) 또는 통과. 20줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
