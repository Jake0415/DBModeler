역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406r.md · T-P2-406r-fix3.md, 이전 리뷰 docs/impl/reviews/T-P2-406r-rereview2.md
작업: T-P2-406r 재리뷰 3 — 범위 `c6fae9e...d4b6f67`(worktree t-p2-406r, 브랜치 Jake0415/t-p2-406r). 수정 3이 재리뷰 2의 치명 1 · 높음 2(TP2406r-R2-01 ~ 03)를 고쳤는지 확인한다.
모델 · effort: gpt-6.2-sol · **high** (수정 3 뒤)
## 범위 제한(속도 규칙 1)
- 이전 지적 3건이 고쳐졌는지 + 고친 부분(keep.ts settledAt · keepLatest · capture · ACK 대기 보관 예약 · 닫기 전 보관, compare.ts reconcilePick · rowMoved, RecoverBand 적용 직전 대조, CompareDialog 초기 선택)만 본다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 그 밖은 ‘followups 후보’로.
- 조정자 판정(지적하지 않음): **R2-04 기각** — 목업 model.html 2634줄 BAN 순서가 ['ban-off', 'ban-rec', 'ban-lock', …]이고 arrange는 첫 띠만 펼친다. 복구 띠가 잠금 띠보다 앞인 지금 구현이 목업과 같다. 연결 끊김 띠가 있을 때의 순서 불일치(registry order)는 followups F-600(603w · 406 공동).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침(근거). 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r-R3-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
