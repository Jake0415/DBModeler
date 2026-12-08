역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602c.md · T-P2-602c-fix3.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-602c-rereview2.md
작업: T-P2-602c 재리뷰 3 — 범위 `ab1b00c...3b20598`(worktree t-p2-602c, 수정 3: ee48cc9 RED · 3b20598 GREEN). **속도 규칙 1: 이전 지적 TP2602c-R2-01(치명)이 고쳐졌는지 + 고친 부분만 본다.** 새로 나온 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · high (수정 3 뒤)
## 중점
- R2-01: 막는 근거가 Connection.send(보내는 순간)로 옮겨졌는가.
  - document.addConnection을 감싸서, 생성자의 첫 send(awareness)보다 먼저 문이 걸리는가.
  - 문서 내용 메시지(SyncStep2 · Update · awareness · broadcast stateless)가 볼 수 없는 연결로 한 바이트도 나가지 않는가. 읽을 수 없는 메시지를 내용으로 보는가.
  - 확인이 await 없이 동기 구간에서 이루어지는가.
- **조정자가 받아들인 다른 점**: 판정 중(읽기 문 닫힘 · 회차 미확인)에는 바로 닫지 않고 메시지를 순서대로 붙든 뒤, admit 판정 결과로 보내거나 닫는다. 판정 전에 내용이 나가지 않는다는 조건은 같다. 이 방식에서 새는 길이 있는지 확인한다:
  - 붙든 순서 · 상한 1024 · 닫기 메시지 처리
  - 판정 뒤 다시 동기로 확인하는가
  - 신청자 · 결재선 연결이 유지되는가
- F-542 남은 경로(resync 인스턴스 기억 · catch 예약 조건).
- 성능: 보내기마다 앞 바이트 varint 해석 + 메모리 비교만 하는가(DB 조회 없음).
- 조정자 결정(지적하지 않음): Hocuspocus 4.9.0 내부 구조에 기대는 점은 F-552(올릴 때 다시 확인).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n(치명 n · 회귀 높음 n) 또는 통과, R2-01 · F-542 고침 / 안 고침 판정 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602c-R3-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
