역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406w-fix2.md, 이전 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview1.md
작업: T-P2-406w 재리뷰 2 — 범위 `6ed5deb...16865ba`(worktree t-p2-406w, 수정 2). **속도 규칙 1: R1-01 ~ 05가 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패. 조정자 원칙 ‘영구 저장을 증명할 수 없는 편집은 보관’을 넘는 새 요구(예: 보관이 많아지는 불편)는 참고로만 적는다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- R1-01: 현재 연결 state(쓰기 허용) 전에는 2단계 포함 쓰기 0. 막힌 2단계를 허용 뒤 sendRaw로 1회 보내는가. stateLate 가짜 순서가 Hocuspocus 실제 순서와 같은가.
- R1-02: heldUpdate가 base의 삭제 집합을 빼는가. V1 바이트 바꿔 붙이기가 틀리면 전체(상위 집합)로 돌아가 데이터 손실이 없는가.
- R1-03: rate 대기 중 편집은 보관, 재시도는 떼어 둔 갱신 1회.
- R1-04 · 05: 저장됨 · held 해제 근거가 현재 연결에서 그 편집을 담은 프레임(2단계 포함)의 ACK뿐인가. 저장 실패 뒤 자동 재연결은 보내지 않고 [다시 시도]에서만 보내는가. 일반 끊김의 2단계 재전송이 거부 · 잠금 편집을 다시 보내지 않는가(재전송 0 규칙).
- 가짜 서버 배치 경계 · 복구 알림 순서가 doc-ctl.ts 실제와 같은가.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406w-R2-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
