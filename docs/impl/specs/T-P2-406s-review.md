역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406s.md, 결정 docs/impl/decisions/D-065*.md, followups F-624 행(docs/impl/followups.md)
작업: T-P2-406s 리뷰 — 범위 `a7be450...9a4c013`(worktree t-p2-406s, 브랜치 Jake0415/t-p2-406s). collab: ServerNotice `{ t: 'seq'; seq }` 반영 순번 알림 + 클라이언트 도우미 trackAppliedSeq · appliedSeqOf.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 의미 보장: 알림 seq를 받은 시점에 브라우저 Y.Doc이 seq까지 저장된 내용을 **빠짐없이** 담는지(작업자 정의: ‘seq까지 담음, 더 담을 수 있음’). Document.flush → asContent 문 → seq 알림 순서가 모든 경로(첫 동기화 직후 · 저장 커밋 뒤 · 가져오기 · 일괄 처리 · 되돌리기 서버 묶음 반영 뒤)에서 지켜지는지, 순서가 뒤집힐 수 있는 비동기 틈(디바운스 · 다른 연결 · 재접속)이 없는지.
- seq가 뒤로 가지 않는지(단조) · 연결별로 보내야 할 곳에 다른 연결로 새지 않는지 · 권한 없는 연결(조회 전용 · 결재 중 비결재선)에 보내도 정보가 새지 않는지.
- 프로토콜 호환: 기존 ServerNotice 소비자가 모르는 t를 무시하는지(옛 클라이언트가 깨지지 않음) · 메시지 형 검사.
- 시험 강도: 순서 시험이 실제로 ‘알림 시점의 문서 내용 ⊇ seq까지 저장분’을 단언하는지, 통과만 하는 시험 · 숨은 skip이 없는지. checkpoint.restore 통합 시험 변경이 기존 단언을 약하게 하지 않았는지.
- 조정자 결정(지적하지 않음): D-065(지금은 min(toSeq, ackSeq)) — FE 연결은 다음 작업 몫이라 이 범위에 FE 변경이 없어도 결함이 아니다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406s-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
