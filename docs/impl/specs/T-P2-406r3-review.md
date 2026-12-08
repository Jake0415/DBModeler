역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406r3.md, 결정 docs/impl/decisions/D-065-p2-406r2-baseseq.md, followups F-624 행(docs/impl/followups.md)
작업: T-P2-406r3 리뷰 — 범위 `970743b...92d5879`(worktree t-p2-406r3, 브랜치 Jake0415/t-p2-406r3). FE L2: 되돌리기 baseSeq = collab 반영 순번(406s trackAppliedSeq → appliedSeq) · D-065 min 분기 · restoreBaseSeq 제거 · null이면 흐리게 + 이유.
모델 · effort: gpt-6.2-sol · medium
## 중점
- appliedSeq가 브라우저 Y.Doc이 실제 반영한 순번인지: provider 교체 · 재연결 · 버린 연결의 늦은 알림(gen guard) · 처음 null.
- baseSeq를 비교 문서와 같은 동기 구간에서 묶는지, 요청이 묶인 값 그대로인지, 처음 null이었다가 첫 알림 때 다시 계산하는 경로가 고른 항목 · 이미 묶인 비교를 망가뜨리지 않는지.
- 받지 못한 동료 편집을 지우는 위험(F-624 원래 문제)이 남지 않았는지.
- 흐리게 + 이유: 결재 중 · 확정본 이유가 먼저인지, aria-disabled.
- 시험 강도.
- 조정자 결정(지적하지 않음): 동기화 중 흐리게 문구 ‘동기화 중이라 되돌릴 수 없습니다’는 목업에 없어 UX 확인 몫(followups). ackSeq(603 신청 expectedSeq)는 그대로. F-628 범위 밖.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r3-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
