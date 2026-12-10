역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-003.md, 결정 D-077(‘F-721 작업의 뼈대’) · D-056(계정 바뀜 · 간직본) · D-092 덧붙임 4, 계약 지시서 T-P3-001.md, BE 지시서 T-P3-002.md
작업: T-P3-003 리뷰 — 브랜치 Jake0415/t-p3-003(끝 커밋 674fc31a, main + Jake0415/t-p3-001 위). 볼 범위: `git diff Jake0415/t-p3-001...Jake0415/t-p3-003 -- apps/web e2e/auth`. worktree t-p3-003.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **헤더 공급**(main.tsx · session/actor.ts): actor를 요청마다 최신 값으로 읽는지, 쓰기에만 붙는지(api-client needsActorHeader), 로그인 전 임시 비밀번호 변경 단계의 로그인 ID 공급(setLoginActor)이 서버 판정(T-P3-002 judgeActor — 계정 id인지 로그인 ID인지)과 맞는지, 지우는 시점이 새지 않는지.
- **공용 클라이언트 밖 쓰기**: uploadPort.ts · outputsPort.ts 외에 빠진 직접 fetch · FormData · XHR가 없는지(grep으로 확인).
- **409 처리**(ActorMismatchWatch): /auth/me 재확인 → 바뀜이면 D-056 처리(간직본 · 캐시 · 멱등 키 버림 · 첫 화면 · 안내), 같으면 오류 안내. 겹친 거절 한 번씩, 같은 멱등 키 재전송 없음, 403과 섞지 않음, ‘다른 탭’ 표현 없음(TP103-01). 문구가 01-design-guide 규칙에 맞는지.
- 작업자가 밝힌 위험: 같은 계정 거절 때 셸 토스트 + 화면 자체 409 안내가 두 번 보일 수 있음 — 409를 상태 충돌로 해석하는 화면이 실제로 있는지(있으면 잘못된 충돌 안내가 뜨는지) 판단.
- 시험: actor.test.ts가 RED→GREEN 주장대로 결함을 잡는지, E2E e2e/auth/actor-mismatch.spec.ts가 test.fixme 단독(사유 ‘T-P3-002 병합 뒤 해제 — D-092 덧붙임 4’)이고 해제했을 때 시나리오가 맞는지(탭 A 로그인 → 다른 컨텍스트로 쿠키를 B 계정으로 → A 쓰기 거절 · 계정 바뀜 안내). DB 직접 insert 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3003-, 파일:줄 · 문제 · 근거 · 제안. 25줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
