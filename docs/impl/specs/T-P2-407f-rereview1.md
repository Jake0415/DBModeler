역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-407f.md · T-P2-407f-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-407f-review.md, 결정 docs/impl/decisions/D-054-p2-407-system-switch-pull-forward.md
작업: T-P2-407f 재리뷰 1 — 범위 `08c14c4...b4f48ab`(worktree t-p2-407f, 수정 1 커밋).
모델 · effort: gpt-6.2-sol · medium
## 범위
- **속도 규칙 1**: 이전 지적 TP2407f-01 · 02가 고쳐졌는지 + 고친 부분만 본다. 그 부분의 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패다.
- **D-054 시스템 바꾸기(BH-_shell-080)는 이번에 새로 만든 기능**이다. 처음 리뷰처럼 치명 · 높음을 막는 실패로 본다.
  - 목업 app.js 3132 근처와 위치 · 문구 · 동작이 같은가.
  - API가 범위로 거른 목록만 쓰고 범위 밖 이름이 새지 않는가.
  - 이동 주소 /system?system=<코드>.
  - 키보드 · aria가 맞는가.
  - ModelTree가 모든 화면에 들어가므로 다른 화면 회귀가 없는가.
- 조정자 결정(지적하지 않음): F-551(영역 선택 단언)은 이번에 함께 넣음. 트리 시스템 줄 글자 · 툴팁은 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2407f-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
