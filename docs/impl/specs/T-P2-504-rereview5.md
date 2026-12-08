역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-504-fix5.md, 재리뷰 원문 docs/impl/reviews/T-P2-504-rereview4.md, 결정 docs/impl/decisions/D-060-p2-504-rereview3-r3-01-reject.md
작업: T-P2-504 재리뷰 5(마지막) — 범위 `5b0a0fa...b9066af`(worktree t-p2-504, 브랜치 Jake0415/t-p2-504).
모델 · effort: gpt-6.2-sol · high
## 범위 제한(속도 규칙 1)
- 이전 지적 TP2504-01 · R2-01 · R4-01이 고쳐졌는지 + 고친 부분만 본다. R4-02(F-617) · R3-01(D-060) · 08 ~ 11 · F-610은 지적하지 않음.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패. 그 밖은 ‘후속 후보’.
## 중점
- 요청을 보내는 모든 곳(처음 미리보기 · 409 자동 재미리보기 · flow 신청 전 미리보기 · 신청 · 신청 후 재미리보기 · 적용)이 최신 행에서 만든 요청(requestOf · rebuild)을 지나는지, 보관본으로 요청을 만드는 길이 남았는지. 결과 불명 재시도(flow.ts:236)의 보관 본문 · 키 재전송은 TP2504-04 의도한 예외.
- 0건이면 요청을 보내지 않고 빠진 행 이름 · 사유를 보이는지(계약 StdAlignPreviewRequest minItems 1).
- 시험이 각 경로를 실제로 단언하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 이전 지적마다 고침 확인 / 안 고침, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2504-R5-). 보고는 50줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
