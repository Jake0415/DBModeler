역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-03.md(이 worktree에 없으면 `git show origin/main:docs/impl/specs/T-P1-03.md`)
작업: T-P1-03 수정 2 — 서버 상태 충돌(CONFLICT_STATE 409) 문구를 실패 형식으로
난이도: L1
모델 · effort: claude-fable-5-2 · high (수정 2 = Fable high, 계획 §5.4)   회차: 수정 2
기준 문서: docs/ux/01-design-guide.md §11.2 · docs/arch/01-backend-architecture-v1.md §6 · §13.4 · 목업 docs/ux/mockups/assets/app.js 3765 ~ 3770줄(브라우저 storage 이벤트 = 다른 탭 알림)
범위(쓰기 허용 경로): packages/domain/src/messages.ts · packages/domain/src/errors.ts(근거 주석만 필요하면) · packages/domain/test/** · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-03 · 브랜치 Jake0415/t-p1-03 · 직전 검토 SHA 05ee99b. **npm install 금지**(F-084).
권한 영향: 없음
추적 ID: 없음

앞 회차(재리뷰 1 — 막는 지적, 채택):
- [TP103-01] 높음 · messages.ts:110 — `error.conflict.state`(CONFLICT_STATE, 409)를 목업 3770줄 ‘다른 탭에서 상태가 바뀌었습니다 — …’로 바꿨는데, 그 목업 문구는 **브라우저 storage 이벤트(다른 탭 알림)**용이다. 서버가 상태 충돌로 거절할 때(다른 사용자가 먼저 바꿈 — 설계 §6 · §13.4)는 다른 상황이라, 사실과 다른 글이 나가고 어떤 동작이 실패했는지도 없다. (수정 1 지시서가 ‘상태 바뀜’까지 목업 문구 대상으로 넣은 것은 조정자 지시 오류 — 이번에 바로잡는다.)
  고칠 것: CONFLICT_STATE 서버 문구 = §11.2 **실패 형식 세 문장**(예: “{action}하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요” — 목업의 원인 · 다음 행동 표현을 살리되 ‘다른 탭에서’는 빼기). 종류 failure, 목업 근거 대신 설계 §6 · §13.4 근거. 다른 탭 알림 문구가 필요하면 **별도 키**(예: `notice.otherTabStateChanged`, 목업 3770 글자 그대로 · 서버 오류 코드와 연결하지 않음)로 두어도 된다. 시험: `apiError('CONFLICT_STATE', { action: … })`의 message가 세 문장 형식 통과 · ‘다른 탭’ 미포함.
- 그대로 둠(재리뷰가 목업 적용 맞다고 확인): 권한 바뀜 · 자기 역할 변경 · 결재 잠금 · 감사 실패 되돌림.
- 고치지 않음(후속): [TP103-06] 중간(auditFailed 자리표시 action → verb 바뀜) → F-088 · [TP103-07] 중간(원인 자리에 실패 결과 반복이 검사 통과) → F-089.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · messages.ts 줄 커버리지 80% · `npm run build` exit 0
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-03 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:test · npm run test:record … · lint = 없음(T-P1-01 병합 전)
금지: 범위 밖 파일 · npm install · 루트 package.json · lock · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 바뀐 문구(전 → 후).
Placement: this machine (local), the user named it.
