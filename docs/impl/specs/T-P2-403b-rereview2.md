역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403b-fix2.md(재리뷰 1 원문 포함)
작업: T-P2-403b 재리뷰 2 — 범위 `9c823e7...853361e`(worktree t-p2-403b, 브랜치 Jake0415/t-p2-403b). 수정 2가 TP2403b-04 · 07 · 08(높음, 안 고쳐짐) · R1-01(높음 — 빠른 재응답 경로가 반영 전 문서 무효화)을 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(속도 규칙 1)
- 이전 지적 04 · 07 · 08 · R1-01이 고쳐졌는지 + 고친 부분(apps/api/src/model-imports/model-imports.service.ts · apps/collab/src/batch/run.ts · batch/shutdown.ts · server.ts + 시험 2개)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’.
- 조정자 결정(지적하지 않음): 재리뷰 1 결정 그대로. 07은 writeTx 일반 함수를 바꾸지 않고 commit · undo 호출부에서 stale 뒤 결과 재확인으로 고친 방식 허용. 08 종료 대기 상한 없음(주기 로그 · 문장 · 적재 기한에 기댐)은 허용 — 회귀가 아니면 참고.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 지적 ID마다 고침/안 고침 · 근거, 새 지적(접두 TP2403b-R2-). 30줄 이내.
