역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403b-fix3.md(재리뷰 2 원문 포함)
작업: T-P2-403b 재리뷰 3 — 범위 `853361e...154e30c`(worktree t-p2-403b, 브랜치 Jake0415/t-p2-403b). 수정 3이 TP2403b-R2-01(높음 회귀 — 종료 대기가 본문 수신 중 연결까지 기다림)을 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · high (수정 3 뒤)
## 재리뷰 범위(속도 규칙 1)
- R2-01이 고쳐졌는지 + 고친 부분(apps/collab/src/rpc/server.ts · batch/shutdown.ts · test/batch-403b-fix3.test.ts · batch-403b-fix2.test.ts의 가짜 rpc 한 줄)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’. 08(시작된 처리기는 끝날 때까지 기다림) 동작이 유지되는지는 회귀로 본다.
- 조정자 결정(지적하지 않음): 재리뷰 1 · 2 결정 그대로.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 R2-01 고침/안 고침 · 근거, 새 지적(접두 TP2403b-R3-). 20줄 이내.
