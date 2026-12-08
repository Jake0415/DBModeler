역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-403-fix2.md
작업: T-P2-403 재리뷰 2 — 범위 `4f4e221...8260917`(worktree t-p2-403, 브랜치 Jake0415/t-p2-403). 공동 편집 L4.
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 재리뷰 1 지적 TP2403-R1-01 ~ 05(치명 2 · 높음 3)가 고쳐졌는지 + 고친 부분만: messages.ts(쓰기 메시지 판별 — Sync · SyncReply의 SyncStep2 · Update), 재판정을 onAuthenticate 안으로(문서 적재 뒤 세션 · 사용자 재조회, 실패 시 닫기), 묶음 준비 중 체크포인트 보류, 확인 조회 기한, retry → pending → verify(최초 묶음 유지).
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 실패, 그 밖은 ‘넘김’. 이미 403b로 넘긴 것(F-389 · F-395 · F-417 · F-420 · F-422 · F-427 · F-443 · F-465)은 지적하지 않는다.
- 특히 볼 것: 재판정에서 거부된 연결이 적재한 문서를 다른 정상 연결과 공유할 때 내리기가 안전한지, verify 단계에서 새 갱신과 최초 묶음이 섞이지 않는지(순번 · 바이트).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 이전 지적별 고쳐짐/안 고쳐짐, 새 지적 [ID] 심각도 · 파일:줄 / 문제 / 제안(ID 접두 TP2403R2-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
