역할: collab
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-602c.md, 리뷰 원문 docs/impl/reviews/T-P2-602c-rereview2.md · T-P2-602c-rereview1.md
작업: T-P2-602c 수정 3 — worktree t-p2-602c(브랜치 Jake0415/t-p2-602c, 마지막 ab1b00c)에서 이어서. **새 작업자 · effort high**(회차 규칙 — 수정 3부터).
모델 · effort: claude-opus-5-5 · high (수정 3)
## 조정자 원인 점검
- 수정 1 · 2 모두 Hocuspocus 훅(beforeHandleMessage · beforeSync)에서 막으려 했다. 그런데 훅이 끝난 뒤에도 `await` 틈이 남는다. Hocuspocus 4.9.0 MessageReceiver.ts 329줄 근처를 보면, 훅이 끝난 뒤 열람 권한을 다시 확인하지 않고 readSyncStep1()을 부른다. 그래서 재리뷰마다 같은 경합이 다른 자리에서 나온다.
- 사양 · 계약 · 크기 · 환경 · 의견 충돌 문제가 아니다. **고치는 방식의 문제**다. 그래서 막는 위치를 바꾼다.
## 막는 실패 1건 — TP2602c-R2-01(치명, R1-01 · R1-02의 남은 부분)
- **보내는 순간의 동기 문**: 문서 내용을 담은 메시지(SyncStep2 · Update · awareness 중 문서 내용)를 연결로 내보내는 마지막 지점에서 동기로 확인한다.
  - 내보내는 마지막 지점은 Connection의 send, 또는 그 연결의 WebSocket send를 감싼 곳이다.
  - 확인할 것: 읽기 문(readGate) · closedReason · 그 연결의 reviewEpoch 확인 여부.
  - 확인에 실패하면 보내지 않고, 연결을 닫고(review-hidden), stats.rejected에 센다.
  - 이 확인은 `await` 없이 같은 동기 구간에서 직렬화된 바이트를 보내기 직전에 한다.
- 훅 쪽 admit()은 남겨도 된다(이른 거부). 막는 근거는 보내는 순간의 문이다.
- 시험(RED 먼저):
  - 마지막 확인 뒤 · 응답 전송 전에 review로 전환하는 경우를 가로채기로 만든다(예: beforeSync가 끝난 직후 · readSyncStep1 직전에 상태를 바꿈).
  - 결재 대상 엔터티가 그 연결로 한 바이트도 나가지 않음을 단언한다(받은 Y.Doc에 secret 없음 · 연결 닫힘 사유 review-hidden).
  - 기존 R1-01 · R1-02 시험도 유지한다.
- 성능: 보내기마다 하는 동기 확인은 메모리 값 비교만 한다(DB 조회 금지). 일반 편집 흐름의 시험이 그대로 통과해야 한다.
## 함께 정리(막지 않음)
- F-542 남은 경로: 진행 중인 이전 인스턴스의 조회가 실패하면 catch가 현재 인스턴스의 재시도를 예약할 수 있다. 같은 곳을 만지면 콜백 · catch 모두 자기 인스턴스인지 확인하게 한다. 안 만지면 그대로 두고 보고한다.
## 검사(수정 회차 — 고친 범위만)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab packages/model-doc`
- collab 통합(`npx vitest run -c vitest.integration.config.ts apps/collab/test/integration`)
- 커밋 메시지에 ‘수정 3 · opus high · TP2602c-R2-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
