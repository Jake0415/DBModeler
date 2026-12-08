역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-FC1.md(조정자 추가 6 · 7 · 8은 아래 요약), 계약 작업 docs/impl/specs/T-P2-CB1.md, 목업 docs/ux/mockups/standardize.html · model.html · approvals.html + assets/app.js, docs/ux/26-erd-excel-import.md §8-1
작업: T-P2-FC1 리뷰 — 범위 `c6ec052...7d11622`(worktree t-p2-fc1, 브랜치 Jake0415/t-p2-fc1). FE L2: CB1 계약 칸 화면 연결.
- F-608 표준 맞추기 적용 성공 토스트 [실행 취소] = checkpointId → 시점 되돌리기(406r 복원 경로) · F-590 가져오기 취소 현재 버전 판정(ver · undoableHere) · F-601/610 신청 중 용어 행 doc 사용(결재함 목록+상세 찾기 제거) · F-635 가져오기 ‘경고 n’ · F-636 W-UNREG cand
- 추가 6(F-656) DocPanel · snapBanner 문구(UX1 목업) · 추가 7 ImportUndo 요약 ‘지울 것 · 가져온 뒤 고친 항목(남김) · 함께 지워지는 관계’ · 추가 8(F-659) 용어 신청 dom = 사전 도메인 **이름**(rules dict-check.ts:360이 이름과 비교 — id를 보내 늘 400이던 결함)
모델 · effort: gpt-6.2-sol · medium
## 중점
- [실행 취소]가 올바른 시점 · 기준 seq로 되돌리는지, checkpointId null · 권한 없음 · 포트 없음에서 단추가 없는지, 이동 뒤 토스트로 옮긴 처리에 경합이 없는지.
- F-659: 도메인 이름 조회 실패 · 같은 id 중복 · 바구니 안 도메인 처리. 신청 본문이 rules 검사와 맞는지.
- doc 없는(볼 수 없는) 행의 처리 · 지운 경쟁 시험 5건(TP2504-01 · R4-01 · R5-01)이 지운 경로만 덮었는지(다른 회귀를 놓치지 않는지).
- 가져오기 취소: 목록은 ver로 · 띠는 undoableHere로 나눈 판정이 목업(BH-model-517 · 518 · 523)과 맞는지.
- 권한: 숨김 · 흐리게 + 이유 동작이 바뀌지 않았는지.
- 조정자 결정(지적하지 않음): ModelPage.tsx 1024줄 낡은 주석 · T-WAIT 진단 문구 · F-659 이름 못 얻음 사유 문구는 followups(F-662 ~ 664).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPFC1-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
