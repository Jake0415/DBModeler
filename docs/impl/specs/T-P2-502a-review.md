역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-502a.md, 결정 docs/impl/decisions/D-048-p2-501-open-questions.md · D-055-p2-502-503-504-open-questions.md, followups F-524 · F-545 · F-549 행
작업: T-P2-502a 리뷰 — 범위 `d608318...268ba22`(worktree t-p2-502a, 브랜치 Jake0415/t-p2-502a). 계약: judge-store writeJudgeRows full이 머리가 fresh 아닐 때 같은 기준 다시 짓기 허용 · 마이그레이션 0014_judge_reason_kind(attr_idx · entity_idx 사유 검사를 행 종류별로) · schema-judge ATTR_REASONS_DB · ENTITY_REASONS_DB · 통합 시험 보강.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 신선도: 바뀐 조건 newer || (state != 'fresh' && notOlder)가 501에서 고친 원칙(오래된 결과가 새 결과를 덮지 못함, 행 · 묘비 앞섬, 원본 순서)을 깨지 않는지. 머리 FOR UPDATE 안에서 판정하는지, 동시 두 쓰기에서 행이 섞이지 않는지.
- 0014: 데이터를 지우는 변경 없음, 검사 다시 넣기가 기존 행과 맞는지(기존 행이 위반이면 마이그레이션 실패), snapshot · journal 일관성(0000 ~ 0013).
- 사유 상수: ATTR_REASONS_DB(12) · ENTITY_REASONS_DB(3)가 domain STD_REASONS · D-048 ②와 같은지.
- 시험 강도: 새 통합 시험 3건 · 보강 2건이 실제 동작을 단언하는지(숨은 skip · 통과만 하는 시험 없음).
- 조정자 결정(지적하지 않음): code → reason 대응을 검사 제약으로 묶지 않음(단위 시험으로 고정). 406k는 0015로 옮김.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2502a-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
