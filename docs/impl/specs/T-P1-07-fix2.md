역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 원래 지시서 docs/impl/specs/T-P1-07.md · 수정 1 지시서 T-P1-07-fix1.md
작업: T-P1-07 수정 2 — 로그아웃 요청이 예외로 끝나도(본문 읽기 실패 포함) 진행 상태를 풀고 실패 안내 · 다시 시도를 보이게
난이도: L2
모델 · effort: claude-fable-5-2 · high (L2 수정 2 = Fable high)   회차: 수정 2
범위(쓰기 허용 경로): apps/web/** · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-07 · 브랜치 Jake0415/t-p1-07 · 직전 검토 SHA da749cb. packages/* 금지(api-client fetch.ts의 본문 읽기 예외 처리는 계약 몫 — 후속으로 올리고, 웹 쪽에서 예외를 잡는다). npm install 금지(lock 바뀌지 않게).
권한 영향: 없음
추적 ID: 없음

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP107-05] 높음 · apps/web/src/shell/UserMenu.tsx:27 — 응답 헤더를 받은 뒤 연결이 끊겨 본문 읽기가 실패하면(api-client fetch.ts:106의 본문 읽기는 예외 처리 밖) `busy`가 풀리지 않아 실패 안내가 안 보이고 다시 시도가 막힌다. 고칠 것: authLogout 호출이 **어떤 예외로 끝나도**(fetch 거부 · 본문 읽기 실패 · JSON 해석 실패 · 예상 못 한 throw) finally에서 진행 상태를 풀고, 401 · 성공이 아니면 §11.2 실패 안내 + [로그아웃 다시 시도]. 세션 캐시는 지우지 않는다. 회귀 시험: 본문 읽기 거부(Response.json/text가 reject) · fetch reject · 예상 못 한 throw 각각 → busy 해제 · role=alert 안내 · 다시 시도 가능 · 캐시 그대로.
- 함께 고치면 좋음(막지 않음, 같은 파일이라 시간 안에서): [TP107-08] 중간 — shell-keyboard.test.ts:72 메뉴 안 초점 이동도 act로 감싸고 반영 뒤 activeElement · aria-expanded 함께 단언.
- 고치지 않음(후속): TP107-06(계정이 바뀌면 트리 저장값 다시 읽기) → F-159 · TP107-07(조합 문구 형식 검사) → F-160 · api-client 본문 읽기 예외 → F-161(계약).

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` exit 0 · `npm run ci` exit 0
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-07 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
금지: 범위 밖 파일 · npm install · package.json · lock · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
