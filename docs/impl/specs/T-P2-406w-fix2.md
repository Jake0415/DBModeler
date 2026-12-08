역할: fe
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-406w-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-406w-rereview1.md, docs/impl/decisions/D-051-*.md, docs/arch/01-backend-architecture-v1.md §13.1
작업: T-P2-406w 수정 2 — worktree t-p2-406w(마지막 6ed5deb)에서 이어서. 막는 실패 R1-01 ~ 05(이전 01 · 03 · 04 · 05 · 06의 남은 부분)를 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 원칙 하나: **영구 저장을 증명할 수 없는 편집은 보관(held)한다**
- 저장됨 표시 · held 해제의 근거는 **현재 연결에서 그 편집을 담은 프레임의 ACK**뿐이다. 상태 벡터 포함(coveredBy)은 ‘구조 추가’가 서버에 있다는 근거로만 쓰고, **삭제가 담긴 갱신 · 여러 배치에 걸친 복구는 상태 벡터로 저장 완료를 판정하지 않는다**(보관 유지 + 사용자에게 보관 안내). 거짓 ‘저장됨’보다 보관이 낫다.
1. **R1-04(치명)**: 삭제만(또는 삭제가 섞인) 미확인 갱신은 재연결 뒤 상태 벡터로 ‘저장됨’ 처리하지 않는다 → held 유지. 서버 재시작으로 잃은 삭제가 다시 열기에서 되살아나지 않는지(held 보관 + 안내) 시험.
2. **R1-05(치명)**: 저장 실패 중 재연결 → readOnly:false가 와도 그것만으로 나머지 미확인 편집을 저장 완료로 보지 않는다. 각 편집은 자기 프레임 ACK가 온 것만 해제. 첫 배치만 커밋 · 후속 배치 전 재시작 경우 시험(가짜 서버에 배치 경계 · 통지 순서를 실제 doc-ctl.ts 493 ~ 518 · 585 ~ 592처럼 반영 — R1-06도 이 범위에서 함께).
3. **R1-01(높음)**: 현재 연결의 `state`(쓰기 허용)를 받기 전에는 SyncStep2를 포함한 어떤 쓰기 프레임도 보내지 않는다(조회 전용 인증 범위 반영). 가짜 서버에 ‘state가 늦게 오는’ 순서(Hocuspocus ClientConnection 대기 프레임 처리)를 넣어 소켓 송신 0을 시험.
4. **R1-02(높음)**: held 바이트 = ui − base에서 base에 이미 반영된 DeleteSet(부분 ACK로 확인된 삭제 · 원격 삭제)을 뺀다. 시험은 구조뿐 아니라 held의 DeleteSet까지 단언.
5. **R1-03(높음)**: rate 대기 중 생긴 편집은 자동 전송하지 않고 보관한다. 재시도는 거부 시점에 떼어 둔 갱신만 1회(D-051 ②). 시험 기대(model-collab-units.test.ts 276 ~ 288의 두 번째 UPDATE)를 고친다.
- 고친 곳 밖으로 넓히지 않는다. 실패하는 시험 먼저(RED) → 고침(GREEN). 시험은 ACK를 직접 넣지 않고 가짜 서버가 실제 계약대로 보내게 한다.
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-collab-units.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-page.test.ts`
- 커밋 메시지에 ‘수정 2 · opus medium · TP2406w-R1-01 ~ 05’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
