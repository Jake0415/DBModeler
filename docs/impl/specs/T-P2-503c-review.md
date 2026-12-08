역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-503c.md · docs/impl/specs/T-P2-503.md ‘공통 설계’, 결정 docs/impl/decisions/D-055-*.md · D-050 · D-053 · D-057, docs/arch/01-backend-architecture-v1.md §13.1(316줄 동료 편집 보호)
작업: T-P2-503c 리뷰 — 범위 `843104c...26c0e20`(worktree t-p2-503c, 브랜치 Jake0415/t-p2-503c). 공동 편집 L3: model-doc 남은 표준 칸(cand · naReason · ex · exReason) · toDdlExtra 보강 · 묶음 종류 bulk(payload 검사 · 필드 단위 재비교 · 적용 · 재검토 응답 · 세대 확인 · 멱등 재응답) + 단위 · 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 동료 편집 보호(§13.1 316): 미리보기 뒤 동료가 바꾼 항목은 그 항목만 review(changed/gone), 관계없는 칸(설명 등)은 적용. rules alignItemNow · alignStale과 같은 판정인지. 한 Y 트랜잭션 · 쓰기 검증(validateUpdate · newIssuesSince) 통과 여부.
- payload 검사: 모르는 필드 · action · 값 형 · 개수 상한 · requestKey 접두사 · set 키 ⊆ alignWrites — 우회해 문서에 엉뚱한 칸이 써지는 길이 없는지.
- 세대 확인(stale) · 멱등 재응답(replay — request_key · 감사 after 읽기)이 경합(같은 키 동시 두 번 · 세대가 바뀌는 순간)에서 맞는지. 공통 흐름 확장(run.ts 응답 review · applied, tx.ts 감사)이 import · restore · checkpoint_restore 기존 종류에 영향이 없는지.
- 선택 칸 규칙: 값 없으면 칸 생략 · SCHEMA_VER 그대로 · 정규화 해시 보존, 되돌리기(checkpointApply)가 새 칸을 되돌리는지.
- 시험 강도: 통합 batch.bulk 11건이 실제 DB · 문서 상태를 단언하는지. 통과만 하는 시험 · 숨은 skip이 없는지. 기존 시험 기대값을 바꾼 곳(batch-403b · fix1 · fix2 · import · freeze)이 의미를 약하게 만들지 않았는지.
- 조정자 결정(지적하지 않음): ① FK 부모 PK 타입이 용어 적용으로 바뀌어도 자식 FK를 맞추지 않음(목업 그대로). ② 503b의 bulk-payload.ts 사본 교체는 503b 몫(followup). ③ F-608 시점 찾기 = changeBatchId · seqFrom(계약 조각 수정 없음). ④ main의 apps/api std-align 실패 3건 · typecheck 1건은 이 브랜치 기준점 이후 main에서 고쳐짐(병합 때 G4).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2503c-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
