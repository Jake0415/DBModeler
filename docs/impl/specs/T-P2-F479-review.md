역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-F479.md
작업: T-P2-F479 리뷰 — 범위 `132a259...f26405e`(worktree t-p2-f479, 브랜치 Jake0415/t-p2-f479). 두 가지를 고쳤다. ① F-479: 잠금 남은 분을 min(LOCK_MIN, …)으로 자른다(DB와 API 시계 차이), apps/api/src/auth/auth.controller.ts. ② F-477: XLSX 작성 중 연결이 끊기면 멈춘다, apps/worker/src/outputs/table-def.ts buildOne에 broken() 확인 추가. 통합 시험도 함께 바꿨다.
모델 · effort: gpt-6.2-sol · medium
## 중점
- F-479:
  - 남은 분 자르기가 잠금 판정 자체(잠김 여부 · 해제 시각)를 바꾸지 않는지.
  - 경계(0분 · 음수 · 정확히 10분)가 맞는지.
  - 목업 문구 · 계약(minutes · detail.minutes)과 맞는지.
  - 시계 차이 시험이 결정적인지.
- F-477:
  - 장애 확인 지점(작성 직후 · rename 직전)이 충분한지.
  - 실패 때 .part · .xlsx 정리 · 행 상태(failed) · 임대 회수 흐름이 기존 runTableDefQueue 규칙과 맞는지.
  - rename 뒤에 장애를 알게 되는 경우의 처리.
- 시험이 실제 DB · 파일 상태를 단언하는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2F479-). 40줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
