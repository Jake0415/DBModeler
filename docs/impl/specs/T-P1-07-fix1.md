역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 원래 지시서 docs/impl/specs/T-P1-07.md, docs/ux/01-design-guide.md(§6.8 접근성 · §8 키보드)
작업: T-P1-07 수정 1 — 드롭다운 · 트리 접기 키보드 초점(목업과 같게) · 로그아웃 실패 처리 · 역할별 · 화면 폭별 트리 기본 접힘
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (L2 수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서(목업 = 사양): docs/ux/mockups/assets/app.js(2625 ~ 2627 · 2957 ~ 2960 · 3477 · 3478 · 3550 ~ 3551 · 3678줄 근처) · docs/ux/mockups/home.html 63줄 · apps/api auth.controller.ts 72 ~ 79줄(로그아웃) · authLogout 계약
범위(쓰기 허용 경로): apps/web/** · docs/impl/test-runs/
의존 · 이어받기: 같은 worktree t-p1-07 · 브랜치 Jake0415/t-p1-07 · 직전 검토 SHA 63dccf6. 이 worktree의 node_modules는 worktree 전용(구현 때 접합을 떼고 설치) — 새 의존성 없이 고친다(필요하면 ask).
권한 영향: 있음(역할별 트리 기본 상태 — `canUser`로 판정, 역할 이름 비교 금지). PERMS 무변경.
추적 ID: 없음

앞 회차(리뷰 ‖ UX — 막는 지적, 채택):
- [TP107-01] 높음 = [UX-3] 큰 · apps/web/src/shell/DropMenu.tsx:50 — 상단 바 드롭다운(표준 사전▾ · 관리▾): 열면 첫 항목에 초점 · ↓ ↑ Home End로 항목 이동 · 닫힌 단추에서 ↓로 열기 · 초점이 메뉴 밖으로 나가면(Tab · focusout) 닫기 · Esc는 닫고 단추로 초점 복귀 — 목업 app.js 2625 ~ 2627 · 2957 ~ 2960 · 3678줄과 같게. 시험은 실제 `document.activeElement`와 `aria-expanded`를 함께 단언.
- [TP107-02] 높음 · apps/web/src/shell/UserMenu.tsx:17 — 로그아웃 요청이 실패해도 캐시를 지우고 /login으로 가서, 서버 세션이 남은 채 사용자는 로그아웃된 줄 안다. 고칠 것: 성공(또는 이미 세션 없음 — 401)일 때만 캐시 비우고 이동, 그 밖의 실패는 화면에 이유(디자인 가이드 §11 문구 형식 — `@neodb/domain` 문구 키가 있으면 그것) + 다시 시도. 시험: 성공 · 401 · 500 · 네트워크 실패.
- [UX-1] 큰 · 홈 — 목업은 `model.edit`가 없는 사용자이고 저장된 접힘 선택이 없으면 홈에서 모델 트리를 접어(56px) 연다(home.html 63줄). 구현은 380px로 펼침. 고칠 것: 저장된 사용자 선택이 우선, 없으면 `canUser(…, 'model.edit')`가 거짓일 때 접어서 시작. (홈 본문의 안내 문장 222줄은 홈 화면 작업 몫 — 지금 넣지 않음.)
- [UX-2] 큰 · 트리 [«] · [»] — 누른 뒤 초점이 사라진다(body). 목업 app.js 3477 · 3478줄처럼 [«]를 누르면 [»]로, [»]를 누르면 [«]로 초점을 옮긴다(Ctrl+B 전환도 같은 규칙이 목업에 있으면 따름).
- 함께 고침(같은 곳): [TP107-04 → F-149] 저장된 선택이 없는 사용자가 1600px 모델 화면을 열면 목업(app.js 3550 ~ 3551)은 접어서 시작 — UX-1과 같은 ‘기본 접힘’ 함수에서 처리.
- 고치지 않음(후속): [TP107-03 → F-148] /login from 값 검증은 T-P1-08.

완료 기준:
- 회귀 시험 RED → GREEN(위 각 지적) · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0 (ci 뒤 줄바꿈만 다른 생성물은 내용 차이 0 확인 후 `git checkout --`)
- 브라우저 직접 확인(Orca 브라우저 · 이 worktree 포트만): tadm · tmod로 드롭다운 키보드 · 트리 [«] [»] 초점 · 홈 기본 접힘(tadm 접힘 · tmod 펼침) · 1600 모델 화면 — 결과를 글로(activeElement · 폭 값). 끝나면 서버를 끈다.
- G1 요약: 깨끗한 트리에서 `npm run trace:test` → `npm run test:record -- --task T-P1-07 --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋 · 경로를 보고에
검증 명령: npm run build · npm run lint · npm test · npm run ci · npx vitest run apps/web --coverage … · npm run trace:test · npm run test:record …
금지: 범위 밖 파일 · 목업 · packages/* · apps/api · 루트 package.json · lock · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
