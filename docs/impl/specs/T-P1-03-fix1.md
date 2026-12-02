역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-03.md
작업: T-P1-03 수정 1 — 목업과 같은 상황의 문구는 목업 그대로 · 실패 문구 형식 검사를 실제로 막게 · LOCK_HELD = 409
난이도: L1
모델 · effort: claude-opus-5-5 · high (수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: 목업 `docs/ux/mockups/assets/app.js` 288 · 450 · 1428 · 2451 · 2776 · 3278 · 3770줄 근처 문구 · docs/ux/01-design-guide.md §11.2 · docs/arch/01-backend-architecture-v1.md §6 · §13.6
범위(쓰기 허용 경로): packages/domain/src/errors.ts · packages/domain/src/messages.ts · packages/domain/test/** · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-03 · 브랜치 Jake0415/t-p1-03 · 직전 검토 SHA a887224. **npm install 금지**(이 worktree의 안쪽 node_modules는 main 접합 — 설치하면 main 패키지가 지워진다, F-084).
권한 영향: 없음
추적 ID: 없음

앞 회차(리뷰 — 막는 지적, 채택):
- [TP103-01] 높음 · messages.ts:54–78 — 목업에 같은 상황 문구가 있는데 §11.2 형식으로 바꿔 써서, FE가 API `message`를 보여 주면 목업과 다른 글이 나온다(자기 역할 변경 · 결재 중 편집 잠김 · 감사 로그 실패 되돌림 · 권한 바뀜 · 상태 바뀜). **조정자 판정: 목업 = 사양** — 같은 상황 문구는 **목업 글자 그대로** 쓴다(로그인 문구 5개처럼 종류를 notice 등으로 두고, 형식 검사는 목업 문구 종류에 맞게). 목업 문구에 자리표시가 필요하면 목업 문장 구조를 유지한 채 값만 넣는다. 코드 옆 근거에 목업 파일 · 줄.
- [TP103-02] 높음 · messages.ts:109–111 — 실패(failure) 문구 형식 검사가 원인 없는 두 문장 · 네 문장 · 첫 문장 중간에만 ‘않았습니다’가 있는 경우를 통과시킨다. 실제로 `error.auth.passwordWeak`가 두 문장(동작 · 안내)만이다. 고칠 것: failure 종류는 **세 문장(동작 · 원인 · 다음 행동)이고 첫 문장이 ‘…하지 않았습니다.’(또는 목업 500 화면 근거의 ‘…하지 못했습니다.’ — 예외를 이름 붙여 명시)로 끝나는지** 검사. passwordWeak 문구를 세 문장으로(목업 비밀번호 규칙 문구가 있으면 그것을 원인으로). 거부 사례 시험: 원인 없는 두 문장 · 네 문장 · 첫 문장 중간 실패 구절 · 끝 문장 지시 없음.
- 조정자 방향(지적 TP103-04 중간 — 설계 맞춤): `LOCK_HELD`의 HTTP = **409**(설계 §6에 423 없음 — 충돌 계열로, 코드 `LOCK_HELD`로 구분). 시험도 409로.
- 고치지 않음(후속): [TP103-03] 중간(반말 · 해요체를 어미로 거르지 못함 — 지금 문구 중 어긴 것 없음) → F-085. [TP103-05] 중간(단어로 읽는 영문 조사 · 빈 라벨) → F-086.

완료 기준:
- 회귀 시험 RED → GREEN(위 거부 사례 · 목업 문구 일치 — 목업 문장과 글자 단위 비교 시험 · LOCK_HELD 409) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · errors.ts · messages.ts 줄 커버리지 80%
- 보고에 바뀐 문구 표(키 · 전 · 후 · 목업 근거 줄)
- `npm run build` exit 0(main 환경은 복구됨) · lint는 T-P1-01이 아직 병합 전이면 ‘없음’
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-03 --gate G1 --round 1 --model "claude-opus-5-5 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
