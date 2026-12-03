역할: collab
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, **수정 3 지시서 docs/impl/specs/T-P1-14-fix3.md(범위 · 완료 기준 · 금지 그대로)**
작업: T-P1-14 수정 3 이어서 — 앞 작업자가 사용 한도로 멈춘 RED(8c974a5)부터 GREEN · 검증 · 측정 · 문서까지
난이도: L4
모델 · effort: claude-fable-5-2 · max   회차: 수정 3(이어서 — 회차로 세지 않음)
의존 · 이어받기: 같은 worktree t-p1-14 · 브랜치 Jake0415/t-p1-14 · HEAD 8c974a5. 앞 작업자 보고: TP114-19 재현 도구 src/mux.ts · 회귀 test/serial.test.ts 6건 · TP114-20 시험(연결 id · 탐침 응답 기준) · 알림 · 상태 형식 src/protocol.ts · TP114-21 복구 사본 대조 2건 · bench:latency · 기준값 baseline-f9e4ae8.json · RED 127건 중 29 실패 · typecheck src/collab.ts 3 오류. 판단: 구조 한계 아님 — Hocuspocus 4.9.0은 beforeSync · afterHandleMessage를 try/finally로 짝지어 부르므로 문서별 직렬화 가능.

남은 일(앞 작업자 목록):
1. src/collab.ts — 문서별 쓰기 구간(beforeSync에서 들어가 afterHandleMessage에서 놓음, 고정 · 해제 · review 문 여닫기도 같은 구간) · SyncStep2 · Update만 판정, 그 밖 하위형은 `unsupported-sync-type`으로 끊기 · 자체 검사 통계 serial · 연결 id(hello) · 탐침 응답 · 상태 RPC connectionList. **예외 · 끊김에서 구간이 반드시 풀리는지**(afterHandleMessage가 안 불리는 경로 — 연결 닫힘 · 인증 실패 · onChange 예외) 시험으로 고정.
2. src/verify.ts — 연결 id 검사(active-connections · active-probe) · 요약 값 · sendRaw가 보낸 바이트를 복구 사본에 남기기(TP114-21) · src/scenario.ts 임시 `?? []` 제거.
3. 검증 — GREEN · `npm test` 3회 연속 불안정 0 · 변이 확인(구간 제거 · 옛 연결 안 닫기 · 새 연결 끊기) · 루트 `npm test` main과 같음 · 스키마 spike_collab 정리 확인.
4. 측정 · 문서 — `npm run bench`로 result.json(직렬화 뒤 쓰기 지연 p50/p95 — 기준값과 비교) · README 갱신 · 완료 보고(수정 3 지시서 형식).
- 사용 한도에 또 걸리면 WIP 커밋 + 남은 일 목록을 남긴다.
Placement: this machine (local), the user named it.
