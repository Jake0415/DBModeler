역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-503.md(‘공통 설계’ · § 503b · 조정자 결정), 결정 docs/impl/decisions/D-048-p2-501-open-questions.md · D-055-p2-502-503-504-open-questions.md, docs/arch/01-backend-architecture-v1.md §13.1 · §13.3
작업: T-P2-503b 리뷰 — 범위 `16fdaaf...e56dd96`(worktree t-p2-503b, 브랜치 Jake0415/t-p2-503b — 중간에 main 병합 ee22b3f 포함, 병합으로 들어온 남의 변경은 보지 않음). BE L3: std-align 모듈 operation 5개(목록 · 미리보기 · 적용 → collab bulk(가짜 포트) · 이름 판정 · 투영 재구축) + 생성물(openapi.json · api-client generated) + 단위 · 통합 시험.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 권한: 가드 + 서비스 재검사, x-perm(model.view · model.edit · settings) · 403 FORBIDDEN / FORBIDDEN_SCOPE · 존재 숨김이 PERMS · 조각과 같은지. 작업자 9계정 판정표가 rbac 표와 맞는지.
- 신선도 · 적용: 미리보기 기준(basis · srcSeq)과 적용 때 기준이 다르면 409 ALIGN_BASIS_CHANGED, `was`(alignWatch 키 전체) 검사, 동료 편집 필드 단위 판정. 같은 Idempotency-Key 재요청 · 다른 본문 409, 결과 불명(시간 초과) 때 request_key로 커밋 확인 → 200 / 미커밋 처리. collab 실패 코드 → API 오류 대응표가 지시서와 같은지.
- 계산: 처리 방법(apply_term · keep_ex · wait_term 등)별 set 값 · 용어 신청 묶기(같은 용어 두 곳 = 신청 1) · 표준 판정 입력이 602 loadStdJudgeInput과 같은 사전을 쓰는지(D-055 ③). 결정적 정렬.
- 계약: 생성물이 구현 · 조각과 일치하는지, api:check 규칙 위반 없음.
- 시험 강도: 통합 17건 · 단위 50건이 실제 DB 상태(투영 · 감사 · 멱등 기록)를 단언하는지, 숨은 skip · 통과만 하는 시험 없음.
- 조정자 결정(지적하지 않음): 실제 collab 통합(std-align.collab.test.ts)은 503c 병합 뒤 별도 회차. bulk-payload.ts 임시 사본은 503c 뒤 교체. parseBatchReply가 bulk 응답 확장을 버리는 것은 503c 몫. TDD 순서 위반은 보고만. 602s 표준 판정 강화(D-057)는 별도 작업.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2503b-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
