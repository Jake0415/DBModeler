역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602c.md(덧붙임 포함), 결정 docs/impl/decisions/D-040-p2-601-freeze-snapshot.md, docs/arch/01-backend-architecture-v1.md §13.1 · §13.2
작업: T-P2-602c 리뷰 — 범위 `0ca8352...1142b5e`(worktree t-p2-602c, 브랜치 Jake0415/t-p2-602c). 공동 편집 L4 — collab 확정 신청 쪽 작업이다.
- 고정 · 해제 내부 RPC(POST /internal/v1/freeze · unfreeze)
- VersionGate pin/unpin
- NOTIFY model_version_state 반응(review 열람 재검사 · 연결 닫기 4403 review-hidden · edit 복귀 · confirmed)
- 고정 만료 정리(조건부 UPDATE + 감사 + NOTIFY)
- submit 체크포인트
- 새 작업 버전 채우기(fromSnapshot)
- protocol.ts 추가(RejectReason frozen · ServerNotice state.frozen · DenyReason review-hidden)
모델 · effort: gpt-6.2-sol · medium
## 중점
- **고정 상태 머신**: 같은 key · 다른 key · 만료 · 재시작 뒤 DB 근거 회복 · 메모리 고정 수명 · 묶음과의 순서(묶음 중 고정 / 고정 중 묶음 423)에 빈틈이 없는지.
  - 고정 시 seq · hash가 실제로 내구 저장된 문서 상태와 같은지(고정 표시 → 대기열 저장 → hash 사이에 편집이 끼어들 수 없는지).
- **RPC 보안**: 비밀 비교(시간 일정) · 크기 제한 · 내부 주소 바인딩 · 비밀 값 로그 없음 · 오류 응답이 내부 정보를 흘리지 않는지.
- **열람 재검사**: review 전환 때 볼 수 없는 연결이 확실히 닫히고, 새 접속도 막히는지. 늦게 온 옛 NOTIFY · 접속 시점 경합이 review를 되돌리지 않는지.
- **만료 정리**: 조건부 UPDATE가 API의 커밋과 경합할 때 한쪽만 이기는지. 감사 · NOTIFY가 같은 트랜잭션인지.
- **새 버전 채우기**: base_ver 선택 · 지원 안 하는 schemaVer 처리. 기존 문서를 덮을 위험(이미 갱신이 있는 버전)이 없는지.
- **시험 강도**: 통합 freeze.test.ts가 실제 DB · 실제 문서를 단언하는지, 숨은 skip이 없는지.
- **조정자 결정(지적하지 않음)**:
  - ① 환경 변수 · 비밀 배선(compose · nginx)은 infra 몫(F-528과 함께)이다.
  - ② E2E는 603 · 604 몫이다.
  - ③ 표준 표시 칸은 602m 몫(D-050)이다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2602c-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
