역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-406w.md, 리뷰 원문 docs/impl/reviews/T-P2-406w-review.md, docs/arch/01-backend-architecture-v1.md §13.1
작업: T-P2-406w 수정 1 — worktree t-p2-406w(브랜치 Jake0415/t-p2-406w, 마지막 5ea9d92)에서 이어서. 리뷰(sol medium)의 높음 6건(TP2406w-01 ~ 06).
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 모두 채택
- 공통 원칙: **‘서버에 들어가지 못한 편집’과 ‘재연결 때 보낼 문서’를 분리한다.** 거부 · 잠금 · 저장 실패 뒤에는 실제 송신 프레임에 떼어 둔 변경이 들어가지 않음을 송신 바이트로 단언한다(시험이 ACK를 직접 주입해 통과하는 방식 금지 — 가짜 서버가 실제 서버 계약대로 ACK를 보내거나 안 보내게).
- **01**: ACK 대상 메시지(SyncStep2 포함)가 하나라도 남으면 ‘저장 중’이다. 조회 전용 연결의 빈 응답(서버가 ACK하지 않음)만 예외다.
- **02**: 끊긴 동안 provider에 쌓인 개별 UPDATE가 재연결 직후 동기화 응답보다 먼저 나가 `incomplete`로 거부되는 순서를 막는다. 끊긴 동안의 변경은 Y.Doc에 유지하고, 재연결 때 서버 상태 벡터 기준으로 한 번만 보낸다(SyncStep2).
- **03**: review · confirmed 잠금 · 저장 실패 뒤 같은 Y.Doc이 provider에 남아 자동 재연결 SyncStep2에 편집이 다시 실리는 길을 끊는다(provider 문서 교체 또는 송신 차단). 잠금 알림이 SyncStep2보다 먼저 와도 송신하지 않는다.
- **04**: 부분 ACK · 원격 갱신을 반영한 기준 상태 벡터를 유지한다. held에는 미확인 로컬 변경만 넣는다(이미 저장된 편집 · 원격 변경 제외). 보관 바이트 내용을 시험으로 확인한다.
- **05**: rate-limited 재시도는 D-051(406w 확인 필요 2)대로 한다. 새 Y.Doc에 서버본을 받고, 거부 시점에 떼어 둔 갱신만 `transactAtomic`으로 한 번 적용한다. 대기 중 편집이 섞이지 않게 한다(대기 중 편집 막기 포함).
- **06**: 저장 실패 → [다시 시도] 재연결에서, 새 연결이 실제 서버 계약(apps/collab/src/server.ts:331 · doc-ctl.ts:518 — 조회 전용 빈 응답 ACK 없음, 복구 뒤 저장 ACK는 기존 송신 연결에만)으로 저장 완료를 알 수 있게 한다. 이전 연결의 미확인 편집을 새 연결의 빈 응답에 배정하지 않는다.
  - **서버 계약을 바꿔야만 풀린다면** apps/collab은 고치지 말고 `orca orchestration ask`로 조정자에게 묻는다. 필요한 계약(예: 재연결 때 ‘영구 저장 완료 순번’ 알림)을 함께 적는다. 웹만으로 풀 수 있으면 그렇게 한다(예: 재연결 뒤 서버본 상태 벡터에 내 편집이 포함되고 save-failed 해제 알림을 받으면 저장 완료로 봄).
- 중간 07 · 08은 F-555 · F-556으로 보냈다. 고치지 않는다(같은 곳을 고치다 자연히 풀리면 적는다).
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사(고친 범위만)
- npm run typecheck · `npx tsc -p apps/web --noEmit` · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-collab-units.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-page.test.ts`
- 가능하면 실제 collab을 띄운 수동 확인 1회(끊김 중 편집 → 재연결 · 잠금 뒤 재연결)
- 커밋 메시지에 ‘수정 1 · opus medium · TP2406w-01 ~ 06’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 수 · RED→GREEN → worker_done.
