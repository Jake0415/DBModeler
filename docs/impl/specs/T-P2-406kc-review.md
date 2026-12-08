역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406k.md(‘공통 설계’ · § 406kc · 수정 1 규칙 · 조정자 결정), 결정 docs/impl/decisions/D-051-p2-406w-406r-open-questions.md · D-053, docs/arch/01-backend-architecture-v1.md §13.1
작업: T-P2-406kc 리뷰 — 범위 `a639e92...09cd63d`(worktree t-p2-406kc, 브랜치 Jake0415/t-p2-406kc). 공동 편집 L3: model-doc 되돌리기 순수 함수(checkpointDiff · checkpointPick · defaultPick · allPick · checkpointApply · checkpointStats) · 묶음 종류 checkpoint_restore(prepare 단계 · recordRequestKey · applied 재응답) · 시점 stats 채움 + 단위 · 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 종속 규칙: 엔터티 삭제 = 엔터티 + 살아 있는 속성 + 이어진 관계, 되살리기 = 같은 grp 속성, 관계 · FK 짝(fkSync)이 목업 BH(되돌리기 표) · 지시서와 맞는지. 고른 키와 다시 맞춘 결과가 다르면 409 plan_changed + review인지. 동료 편집 · guard 처리.
- 원자성 · 멱등: 한 묶음(transact) 안에서 적용 · 감사 · request_key 기록이 함께 되는지, 같은 요청 키 재요청이 같은 결과(applied 재응답 — 감사 after.applied에서 읽음)인지, 실패 때 문서가 반쯤 바뀌지 않는지.
- 신선도: 확정본 근거(base_ver · snapshot_id) 바뀜 = 409 stale, 시점 없음 404, schema_ver 범위 밖 rejected, 확정 409 · 고정 423 — 기존 묶음 공통 흐름과 같은지.
- 기존 종류(import · restore) 회귀 없음: prepare · recordRequestKey 추가가 기존 경로를 바꾸지 않는지.
- 계약 정합: model-doc에 복제한 payload가 domain CheckpointRestorePayload와 같은지(시험이 양방향 대입으로 확인), 알림 {t:'batch', kind:'checkpoint_restore', mode, changeBatchId, seqTo}.
- 시험 강도: 통합 checkpoint.restore 8건 · 단위가 실제 동작을 단언하는지(숨은 skip · 통과만 하는 시험 없음).
- 조정자 결정(지적하지 않음): 화면 · API 연결은 406kb · 406r 몫. periodic 시점 stats null. 'S:' 물리 반영 행 · 속성 순서(ord) 비교 제외(작업자 보고 ‘목업과 다른 점’). collab.server 재판정 기한 시험의 시간 의존 실패는 F-550.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406kc-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
