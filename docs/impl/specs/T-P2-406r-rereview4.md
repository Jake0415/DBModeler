역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406r-fix4.md, 이전 리뷰 docs/impl/reviews/T-P2-406r-rereview3.md, 흐름 docs/ux/02-flows.md §5.6.1(필요한 줄만)
작업: T-P2-406r 재리뷰 4 — 범위 `d4b6f67...4c6ac75`(worktree t-p2-406r, 브랜치 Jake0415/t-p2-406r). 수정 4가 재리뷰 3의 치명 1 · 높음 1(TP2406r-R3-01 부분 ACK · R3-02 쓰기 중 ACK)을 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · high
## 범위 제한(속도 규칙 1)
- 이전 지적 2건이 고쳐졌는지 + 고친 부분(keep.ts enqueue 직렬 큐 · confirmedAll · covered · keepLatest · 닫기 경로)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 판정(지적하지 않음): 수정 4 보고의 동작 변화 두 가지는 의도한 것(판정 규칙 = 미확인 편집 0일 때만 사본 삭제 · 이동) — ① 첫 사본 없음 · 순변경 0 · 미확인 남음이면 이동 전 서버 확인을 최대 2초 기다리고 없으면 확인 창 ② 끊김 중 되돌려 순변경 0이어도 미확인이 남으면 사본 유지(F-031 낡은 사본 정리보다 우선). R2-04는 기각(F-600).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r-R4-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
