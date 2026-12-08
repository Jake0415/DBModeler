역할: fe
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
작업: T-P2-406r 수정 4 — worktree t-p2-406r(마지막 d4b6f67)에서 이어서. 재리뷰 3(docs/impl/reviews/T-P2-406r-rereview3.md, main 체크아웃에서 읽음)의 치명 1 · 높음 1(TP2406r-R3-01 · R3-02)을 고친다. R2-02 · R2-03은 고침 확인됨.
모델 · effort: claude-opus-5-5 · high (수정 4)
## 조정자 판정 — 두 건 채택 · 판정 기준을 바꾼다
- 남은 빈틈은 모두 keep.ts의 ‘문서 rev’ 기준이 **서버 기준본 변화(부분 ACK)**를 보지 못하고, 쓰기 · 삭제 · ACK 정리가 **서로 끼어들어** 생긴다. rev 비교를 덧대지 말고 아래 두 규칙으로 바꾼다.
  1. **판정 기준 = 미확인 편집**: ‘사본을 지워도 된다 · 이동 허용’은 **삭제(또는 판정)가 끝난 시점에 세션의 미확인 편집이 0**일 때만 참이다(화면 rev가 아니라 세션 unsaved/미확인 목록). 0이 아니면 최신 문서로 다시 보관하고 이동은 보관 성공 뒤에만(반복 상한 넘기면 이동 안 함 · 확인 창). 닫기 경로도 ‘지금 미확인 편집을 담은 사본이 실제로 남아 있음’을 확인한 뒤에만 건너뛴다.
  2. **직렬 큐 하나**: IndexedDB 쓰기 · 사본 삭제 · ACK 정리를 한 줄로 세워 차례로 처리한다. 쓰기 도중 ACK가 오면 ACK 정리를 그 쓰기 뒤에 예약하고, 정리 시점에 미확인 편집이 있는지 다시 본다(R3-02).
- 시험(RED 먼저): R3-01 A → B → A 편집 · 첫 A ACK → 삭제 시작 → 삭제 중 B ACK → 이동 막힘 또는 사본 남음 · 마지막 A 서버 저장 실패 시 복구 사본 있음 / 닫기 경로 같은 순서 / R3-02 첫 자동 보관 쓰기 도중 최종 ACK → 쓰기 끝난 뒤 사본 지워짐 · 쓰기 도중 ACK 뒤 새 편집 → 사본 남음. 기존 R2-01 시험은 그대로 통과.
- 고친 곳(keep.ts와 그 시험, 세션에서 미확인 편집 수를 읽는 최소 연결) 밖으로 넓히지 않는다.
## 검사(수정 회차)
- npm run typecheck(`npx tsc -p apps/web/tsconfig.json --noEmit`도) · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/model-recover-units.test.ts apps/web/test/model-recover-page.test.ts apps/web/test/model-collab-page.test.ts apps/web/test/model-collab-units.test.ts apps/web/test/model-page.test.ts apps/web/test/model-confirm-wire.test.ts`
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 4 · opus high · TP2406r-R3-01 · 02’.
보고: 지적마다 고침 / 안 고침(근거) · 직렬 큐 · 판정 함수 이름 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
