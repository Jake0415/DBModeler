역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F09-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F09-fix1.md, 결정 D-084
작업: T-P2-G6F09 재리뷰 1 — 수정 커밋 3e1a1da8만 본다(`git show 3e1a1da8`). worktree t-p2-g6f09.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 01 ~ 06이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘참고’(5건 이내).
## 중점
- 01 관계 id로만 찾기 · 끝점 후보 모호 시 중단. 03 pristineOf가 서버 undoRemoveSet과 같은 기준인지(entityId 없는 옛 응답 포함). 04 openPanel이 작업 패널을 닫는 것이 다른 패널 흐름을 깨지 않는지. 05 BannerBox MutationObserver가 무한 반복 · 누수 없는지. 02 confirmRules 흐리게 + 이유가 목업과 맞는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F09-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
