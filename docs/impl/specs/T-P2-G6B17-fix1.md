역할: rbac-auditor
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/rbac-auditor.md, 작업 지시서 docs/impl/specs/T-P2-G6B17.md, 리뷰 원문 docs/impl/reviews/T-P2-G6B17-review.md
작업: T-P2-G6B17 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b17, 마지막 5a07a67)에서 이어서. 리뷰(sol medium) 높음 01 ~ 05를 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **채택 01 ~ 05**(D-069 4 — 통과만 하는 단언 · 건너뜀):
  - 01 tdatmp 로그인 · 쿠키 발급을 필수 단언으로, WS 거부 코드 확인. tstop · texp는 각자 기대 오류 코드(15-rbac · perm-matrix 이유 stopped · expired에 맞는 로그인 응답)를 단언 — 모든 비-200 허용 금지.
  - 02 권한 회수 유형마다 허용 결과 · 사유를 명시. 사용 중지 · 로그아웃은 기존 연결 종료(session-revoked)를 직접 단언, 재연결은 기대 거부 사유 코드를 단언.
  - 03 감사 대상 문서에 식별 가능한 내용을 미리 넣고(화면 · API · 허용 계정 WS 쓰기), 받기 = 그 내용 수신을 단언. 서버 순번 대기 실패는 시험 실패로.
  - 04 원시 프레임 시험은 고정 1.5초 대기 대신 서버 응답(reject · 무응답 규칙)이나 별도 관찰 연결 · 서버 상태로 ‘반영 · 방송 없음’을 판정.
  - 05 serial 모드를 없애 한 행이 실패해도 나머지 행이 판정되게 한다(공통 준비는 beforeAll · 각 시험 자체 준비로).
- **기각 06**: e2e:db:reset 스냅샷 복원(scenario-db.ts → e2e-db-reset-lib)은 모든 시나리오가 쓰는 승인된 초기화 도구다 — 시험 본문의 DB 직접 쓰기가 아니다. 고치지 않는다.
- 고친 곳 밖으로 넓히지 않는다. 거부가 실제로 안 되면 시험을 실패로 두고 보고.
## 검사
- `npm run typecheck` · `npm run lint` · `npx playwright test e2e/rbac/collab-permissions.spec.ts --workers=1` · `npx playwright test e2e/rbac/permissions.spec.ts --workers=1` — 명령마다 통과 · 실패 · 건너뜀 수.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · 스크립트 · sed로 파일 쓰기 금지).
- 커밋 메시지에 ‘수정 1 · opus medium · TPG6B17-01 ~ 05’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령별 수 → worker_done.
