역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음. 도구 작업 — 수정 2회까지.
먼저 읽기: docs/impl/roles/_common.md, 지시서 docs/impl/specs/T-P2-G6E.md, 리뷰 원문 docs/impl/reviews/T-P2-G6E-review.md
작업: T-P2-G6E 수정 1 — 같은 worktree · 브랜치(t-p2-g6e, 마지막 32299be)에서. 리뷰(sol medium)의 높음 1건.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정
- **01 채택(막는 실패)** scripts/playwright-reporters.mjs:36 — 기본 RPC 비밀 파일이 Vite 개발 서버 파일 제공 범위(server.fs) 안에 있어 `/@fs/<경로>`로 읽힐 수 있다. 고칠 방법: **설치된 vite 판의 실제 기본 server.fs.deny 목록을 node_modules에서 확인**하고, 그 목록에 걸리는 이름으로 기본 비밀 파일을 바꾼다(예: basename이 `.env.`로 시작 — `.env.*` 규칙. 리뷰가 말한 `.key`는 기본 목록에 있는지 확인한 뒤에만). s25 · collab-server.ts의 ‘test-results/ 아래’ 검사는 그대로 맞아야 한다(시험 파일은 고치지 않음). 사용자가 직접 준 경로는 바꾸지 않되, 차단 규칙에 걸리지 않으면 경고 한 줄(값 없이 경로만)을 낸다.
- 증거: 단위 시험(scripts/test/collab-e2e-env.test.ts)에 ‘기본 경로 basename이 vite 기본 deny에 걸림’을 vite가 쓰는 같은 일치 방식(picomatch matchBase · dot)으로 단언. 그리고 한 번은 실제로: 웹 개발 서버를 이 worktree 포트로 띄워 `/@fs/<비밀 파일 절대 경로>` 요청이 403(또는 비밀 내용이 아닌 응답)임을 확인하고 응답 코드만 보고(비밀 값 출력 금지). 서버는 끈다.
- **02(중간)** 는 F-630으로 보냈다 — 손대지 않는다.
- 실패하는 시험 먼저(RED) → 고침(GREEN). 고친 곳 밖으로 넓히지 않는다.
## 검사
- npm run typecheck · npm run lint
- `npx vitest run scripts/test/collab-e2e-env.test.ts`
- 변수 없이 `npx playwright test e2e/scenarios/s25-biz-review.spec.ts --workers=1` 통과(비밀 파일 이름이 바뀌어도 동작)
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로. 커밋 메시지에 ‘수정 1 · opus medium · TP2G6E-01’.
보고: 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN · vite 기본 deny 목록(판 번호와 함께) · /@fs 요청 응답 코드 → worker_done.
