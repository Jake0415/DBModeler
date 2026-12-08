역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406k.md(‘공통 설계’ · 406k 절 · 조정자 결정), 결정 docs/impl/decisions/D-051-p2-406w-406r-open-questions.md · D-053(지시서 198줄 이하)
작업: T-P2-406k 리뷰 — 범위 `dc74616...2e9e365`(worktree t-p2-406k, 브랜치 Jake0415/t-p2-406k). 계약 L3: 마이그레이션 0015_checkpoint_restore(stats · request_key + 검사 · 부분 고유 색인) · schema-model-store · domain checkpoint-restore(시점 id · 본문 · payload · 결과 형 · 감사 act) · 오류 코드 RESTORE_PLAN_CHANGED · rules checkpointRestoreRequestKey(MAX_KEYS 20000) · API 조각 model-checkpoints(operation 4개).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 0015: 데이터를 지우는 변경 없음, 기존 행과 검사 제약이 맞는지(기존 행 위반이면 마이그레이션 실패), 부분 고유 색인이 멱등 키 의미(같은 요청 = 같은 결과)와 맞는지, snapshot · journal 일관성(0000 ~ 0014, prevId).
- 계약 정합: domain 형 · 조각 스키마 · 오류 코드(RESTORE_PLAN_CHANGED 409 등) · 권한 id(model.view · model.edit) · 403 FORBIDDEN_SCOPE · 404 존재 숨김이 지시서 · §13과 같은지. 입력 상한 · 페이지 커서 · api:check 규칙 위반 없음.
- 요청 키: checkpointRestoreRequestKey가 결정적인지(정렬 · 중복 · NFC), 상한 초과 처리, domain이 rules에 의존하지 않는 방향 유지.
- 시험 강도: 단위 · 통합이 실제 동작을 단언하는지(숨은 skip · 통과만 하는 시험 없음).
- 조정자 결정(지적하지 않음): 요청 키 함수를 rules에 둠. generated(api-client src/generated · openapi.json)는 406kb 몫. 화면 · collab 적용 · API 구현은 406kc · 406kb 몫. worktree에서 조각 CLI를 직접 돌릴 때 main dist로 풀려 생기는 2건은 병합 뒤 G4 api:check로 확인.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406k-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
