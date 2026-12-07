역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-403.md, docs/arch/01-backend-architecture-v1.md §5.3 · §5.4 · §13(§13이 앞 절보다 우선), 스파이크 결론(T-P1-14 — 지시서가 가리킨 문서)
작업: T-P2-403 리뷰 — 범위 `52a5f08...4dd4ffd`(worktree t-p2-403, 브랜치 Jake0415/t-p2-403)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 인증 · 세션: 쿠키 neodb_sid → 세션 판정(유효 · 만료 · 회수 · 중지)이 api와 같은 결과인지, 회수 NOTIFY(iam_sess_rev) 즉시 닫힘, Origin 검사(Host 기준) 우회 가능성.
- 조회 범위 · 쓰기 게이트: 범위 밖 · 없는 영역 · 없는 버전 = not-found(존재 숨김), model.edit + 버전 edit일 때만 쓰기 — 판정 표가 PERMS(packages/rules)와 맞는지, 메시지마다 다시 보는 조건.
- 쓰기 검증: 크기 · 빈도 · 통째 반영(incomplete) · validateUpdate(참조 무결성 · ref-modified) — 거부 시 반영 · 저장 · 방송 · ACK가 하나도 없는지.
- 내구성: ACK는 DB 커밋 뒤에만 · seq 빈틈 없음 · 두 서버 같은 문서(owner-conflict) · 체크포인트 + 재생 = 전체 재생 · 재시작 뒤 순번 이어짐 · 저장 실패 재시도 · 대기열 경합(0d6c558 수정).
- model-doc 변경(validate · fkplan · snapshot · schema · items · protocol): F-280 · F-281 · F-286 · F-290 처리 정확성, 기존 402 사용처 회귀.
- 범위: apps/collab · packages/model-doc만, 잠금 파일 변경 없음.
## 이미 판정된 것(지적하지 말 것 — 조정자 판단)
- 쿠키 인증(티켓 없음) · 문서 이름 model:<areaId>:<ver> · 상한 수치(1 MiB · 초당 50/버스트 200 · 10초 3번) · 빈 버전 = createDoc(meta) seq 0.
- 602 몫(고정 · 제출 RPC · review 결재선 · 탐침) · P6 몫(보관 정리 · 구간 압축) · F-379(batch_id) · 세션 유휴 만료를 접속 때만 보는 것(followups로 판단) · 세션 판정 공용화(followups).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2403-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
