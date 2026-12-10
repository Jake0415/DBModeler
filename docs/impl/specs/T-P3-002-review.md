역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-002.md, 결정 D-077(‘F-721 작업의 뼈대’) · D-092 덧붙임 4 · 6, 계약 지시서 T-P3-001.md, followups F-721 · F-840
작업: T-P3-002 리뷰 — 브랜치 Jake0415/t-p3-002(끝 커밋 f6bfb55f, main + Jake0415/t-p3-001 위). 볼 범위: `git diff Jake0415/t-p3-001...Jake0415/t-p3-002`. worktree t-p3-002.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **보안 · 판정 순서**(apps/api/src/auth/guards.ts · actor-check.ts): Origin(403) → @public → 세션(401) → 행위자(409) → 변경 전용 세션(403) → 권한(403). 행위자 확인이 **모든 쓰기**(4 메서드, 제외는 로그인 · 로그아웃뿐)에 걸리는지 — 경로 판정(routeOptions.url ↔ 문서 경로)이 빠지는 라우트(와일드카드 · 웹소켓 업그레이드 · 업로드 · collab 프록시 등)가 없는지. 거절 때 업무 행 · 감사 · 멱등 키에 부작용 0. 설정으로 끄는 장치 없음. 응답에 계정 id 없음.
- **복수 헤더(F-840)**: 배열 · 쉼표 결합 · 원본 헤더 2개 이상 모두 거절 — Fastify/Node가 헤더를 합치는 방식에서 빠지는 꼴이 없는지.
- **계약 · 생성물**: openapi.json · api-client generated가 api:export · api:generate 결과와 같은지, 쓰기 38 중 36에 ActorId 필수 header · 409 · x-errors, 조각 계약 409 스키마 옮김(model-work · model-versions · model-checkpoints · std-align)과 StdAlignPreviewConflict가 기존 응답 의미를 바꾸지 않는지. cli/shared.ts DEFAULT_INPUT 분기 삭제.
- **범위 예외(D-092 덧붙임 6)**: packages/api-client fetch.ts CallArgs 타입만(런타임 불변) · real-contract.test.ts 단언이 약해지지 않았는지.
- 시험: actor-guard 통합 시험이 쿠키 바꿔치기 · 없음 · 꼴 틀림 · 같은 계정 · 복수 · 403보다 먼저를 실제로 잡는지. 통합 도우미(api.ts onRequest 훅, 기본 켬)가 다른 시험의 의도를 가리지 않는지.
- 작업자가 밝힌 위험: sessions.resolve lastSeen 갱신이 409 전에 일어남(업무 · 감사 아님) — 문제인지 판단.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3002-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
