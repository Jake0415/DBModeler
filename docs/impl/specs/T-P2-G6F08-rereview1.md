역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F08-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F08-fix1.md
작업: T-P2-G6F08 재리뷰 1 — 수정 커밋 `2bc66a58`만 본다(`git show 2bc66a58`). worktree t-p2-g6f08.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 ~ 06이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 01: 부모 + 자식 FK를 setAttrs 한 번(한 트랜잭션)으로 — 실행 취소 한 단위인지, 원격 편집과 섞일 때.
- 02 · 03: pkFollow(상속 칸 전체 · null 전달) · pkReach(참조 사본 건너뜀 · 자기 관계 재귀 없음) — 다단계 FK(손자) 전파가 빠지지 않는지.
- 04: attrStamp 비교 · liveItems 재계산 — 바뀌지 않았는데 쓰지 않는 거짓 양성이 있는지(자기 편집 · 다른 칸 편집).
- 05: freshJudge · judgeBase — 판정 갱신 뒤 로컬 표시가 서버 판정을 영원히 덮는 길이 없는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F08-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
