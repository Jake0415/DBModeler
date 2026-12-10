역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-701.md, 완료 보고 같은 폴더 T-P3-701-report.md, docs/arch/01-backend-architecture-v1.md §13(먼저) · 알림 · SSE · outbox 절, 목업 assets/app.js(pushNotif · 알림 설정)
작업: T-P3-701 리뷰 — 알림 계약. `git diff origin/main...HEAD`(커밋 42da0512 하나). worktree t-p3-701.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- **받는 사람 · 열람 규칙**(rules/notify): 열람 권한 없는 사람에게 알림이 가거나 목록에서 보이는 길이 있는지, 실행자 본인 제외 · 중복, 담당 시스템 · 도메인 판정이 기존 함수와 같은지.
- **마이그레이션 0027**: 기존 자료를 지우거나 깨지 않는지, GRANT · 색인 · CASCADE 범위 · 중복 막기 키가 실제로 한 사건을 한 번만 만들게 하는지(재시도 · 겹친 처리).
- **계약 조각**: @session 5건이 다른 사람의 알림을 읽거나 읽음 처리할 수 있는 모양이 아닌지, SSE 재연결 · 세션 회수 · 하트비트 규칙에 빈틈이 없는지.
- outbox 본문 · 키: parseNotifyPayload가 잘못된 본문을 거르는지, 한 트랜잭션 안에서 같은 키가 조용히 버려져 알림이 빠지는 경우.
- 결재 집계(apprStats) 셈이 MD-37 · 목업과 같은지. 문구가 목업 글자와 같은지.
- 시험이 실제 실패를 잡는지.
- 조정자 판단(지적하지 않음): ① 702 전 시험 6건 실패는 702와 묶어 병합해 푼다 ② Admin 집계는 §13.2대로 볼 수 있는 문서만 ③ 참조(cc)는 완료 · 반려 뒤에만 ④ 메일 발송 없음.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3701-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내.
