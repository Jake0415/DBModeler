역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-602s.md, 결정 docs/impl/decisions/D-050-p2-602-model-doc-std-marks.md, followups F-572 · F-558 행
작업: T-P2-602s 리뷰 — 범위 `16fdaaf...09532f6`(worktree t-p2-602s, 브랜치 Jake0415/t-p2-602s). BE L2: model-doc 표준 표시를 toDdlExtra로 바꿔 api 확정 신청 검증 · 승인 재검사 · worker 판정 투영의 stdJudge · modelCheck 입력(extra)에 연결.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 정확성: 표시(s · reqDoc · exReason · term, entities reqDoc · uks, relations noFk)가 판정에 그대로 반영되는지, 표시가 없는 속성은 이름 판정 그대로인지. 표준 상태를 거짓으로 꾸며 차단을 우회할 수 있는 경로가 없는지(예: 존재하지 않는 reqDoc · 빈 exReason을 통과로 보는지 — rules stdJudge가 검사하는지 확인).
- 병합 규칙(mergeExtra): 이전 판 본문 extra 위에 문서 표시를 항목 · 칸 단위로 덮는 것이 신청 · 비교 기준 · 승인 재검사 · worker에서 같은 결과를 내는지. api와 worker 판정이 같은지.
- 회귀: 기존 확정본 해시 · 비교 기준 모델 · 신청 기록(submit_meta exList · linkedReqs)이 표시 없는 문서에서 바뀌지 않는지.
- 시험 강도: 통합 시험이 DB(결재 · 버전 · attr_idx)로 단언하는지. 숨은 skip 없음.
- 조정자 결정(지적하지 않음): mergeExtra가 앱마다 하나씩(F-558 공용화 대상).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602s-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
