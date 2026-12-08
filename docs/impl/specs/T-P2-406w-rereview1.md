역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406w-fix1.md, 이전 리뷰 원문 docs/impl/reviews/T-P2-406w-review.md
작업: T-P2-406w 재리뷰 1 — 범위 `5ea9d92...6ed5deb`(worktree t-p2-406w, 수정 1 커밋). **속도 규칙 1: 이전 지적 TP2406w-01 ~ 06이 고쳐졌는지 + 고친 부분만 본다.** 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패로 적고, 그 밖은 ‘참고(followups)’로 분리한다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 문서 셋 분리(ui 화면 · wire 송신 · base 서버 확인): held = ui − base가 맞는가. 부분 ACK · 원격 갱신 뒤 잠금 · 저장 실패에서 held에 저장된 편집 · 원격 항목이 섞이지 않는가(04).
- ‘저장 중’ · ‘저장됨(서버)’ 판정이 2단계 송신 포함 ACK 기준인가. 조회 전용은 2단계를 보내지 않는가(01).
- 끊긴 동안 편집이 provider 큐에 쌓이지 않고, 재연결 때 2단계 → 갱신 순으로 한 번만 나가는가(02).
- 잠김 · 저장 실패 · 거부 · rate 대기 · 조회 전용일 때 쓰기 프레임이 소켓에 나가지 않는가(03). rate-limited 재시도가 떼어 둔 갱신만 1회 보내는가(05).
- 이전 연결의 미확인 송신 판정(서버 1단계 상태 벡터 기준) — 복구 · 이미 복구 · 서버 재시작으로 잃음 3갈래가 맞는가. 삭제만 담긴 갱신 한계(coveredBy)가 데이터 손실을 만들지 않는가(06).
- 가짜 서버(apps/web/test/collabFake.ts)가 apps/collab 실제 계약(server.ts · doc-ctl.ts ACK)과 같은가.
- 조정자 결정(지적하지 않음): 07 · 08은 F-555 · F-556.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 막는 실패 n 또는 통과, 이전 지적마다 고침 / 안 고침 + 근거, 새 지적은 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406w-R1-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
