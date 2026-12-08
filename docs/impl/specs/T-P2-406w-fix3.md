역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/specs/T-P2-406w.md, docs/impl/specs/T-P2-406w-fix2.md, 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview2.md
작업: T-P2-406w 수정 3 — worktree t-p2-406w(브랜치 Jake0415/t-p2-406w, 마지막 16865ba)에서 이어서. 막는 실패 TP2406w-R2-01 한 건만 고친다.
모델 · effort: claude-opus-5-5 · high (수정 3 — 새 작업자)
## 조정자 원인 점검
- 원인: 저장 실패 상태(saveFailed)를 서버의 복구 알림(readOnly:false)이 지운다. 그래서 ‘저장 실패 → 첫 배치만 커밋 + 복구 알림 → 후속 배치 커밋 전 재시작’ 순서에서 남은 미확인 편집이 parked에 들어가지 않고, 다음 자동 연결의 SyncStep2에 실려 [다시 시도] 없이 나간다(apps/web/src/pages/model/collab/session.ts 496 · 619줄 부근).
- 원칙(수정 2와 같음): 영구 저장을 증명할 수 없는 편집은 보관한다. **저장 실패 당시 미확인이던 편집의 자동 송신 차단은 그 편집을 담은 프레임의 ACK가 오거나 사용자가 [다시 시도]할 때까지 유지한다.** 복구 알림은 새 편집의 쓰기를 다시 허용할 뿐, 실패 당시 미확인 편집의 차단을 풀지 않는다.
## 할 일
1. RED: 위 순서(저장 실패 → 첫 배치 커밋 · 복구 알림 → 후속 배치 전 재시작 → 자동 재연결)에서 **다음 자동 연결의 쓰기 프레임 0건**(SyncStep2에 실패 당시 편집 없음) · held 유지 · [다시 시도] 뒤에만 송신 · 그 ACK로 저장됨을 단언하는 시험(model-collab-units.test.ts 533줄 부근 시험을 다음 연결 송신까지 확장).
2. GREEN: 실패 당시 미확인 편집 집합을 따로 기억해(복구 알림으로 지우지 않음) 자동 연결의 SyncStep2에서 뺀다(또는 그런 편집이 있으면 SyncStep2를 보류하고 [다시 시도]에서 보냄). 일반 끊김(저장 실패 아님)의 기존 재전송 경로는 바꾸지 않는다.
3. 고친 곳 밖으로 넓히지 않는다.
- 중간 R2-02(pendingDs 병합 시 꼬리 비교) · R2-03(가짜 서버 배치 경계 · n>1 ACK)은 followups F-568 · F-569 — 고치지 않는다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-collab-units.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-page.test.ts`
- 커밋 메시지에 ‘수정 3 · opus high · TP2406w-R2-01’.
보고: 지적 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
