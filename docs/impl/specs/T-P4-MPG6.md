# T-P4-MPG6 P4 G6 전 마이페이지 보강 — F-1462 · F-1486 · F-1487 · F-1488 · F-1489

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: be + fe(마이페이지 한 화면 · API — 조정자가 한 작업자에게 둘 다 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-mpg6(main dd907f41 — 203b 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만, 마이그레이션 0040 포함).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 작업 — 수정 5회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/be.md · roles/fe.md, docs/impl/followups.md의 F-1462 · F-1486 ~ F-1489 행, 리뷰 기록 docs/impl/reviews/T-P4-203b-review.md · T-P4-204-review.md, 목업 docs/ux/mockups/mypage.html + assets/app.js 마이페이지 부분, docs/arch/01-backend-architecture-v1.md §6(If-Match) · §13.

## 고칠 것(각 항목 시험 먼저 → RED 확인 → 고침 → GREEN)
1. F-1486(BE): apps/api/src/iam/me-profile.service.ts:40 — 쓰기 직전 계정 리비전만 확인해 개별 로그아웃(세션 회수) 전에 가드를 통과한 쓰기가 회수 뒤 커밋될 수 있음. 트랜잭션 안에서 요청 세션이 아직 유효한지 다시 확인(세션 행 잠금 또는 같은 트랜잭션 조회) → 회수됐으면 401. 통합 시험: 저장이 잠금 대기 중 세션 회수 → 저장 거부(pg_blocking_pids로 대기 확인).
2. F-1487(FE): apps/web/src/pages/mypage/profileForm.ts:94 — 저장 응답 대기 중 입력한 내용이 성공 시 지워짐. 요청에 실린 변경만 지우고 그 뒤 입력은 남김(또는 목업이 저장 중 잠금이면 목업대로).
3. F-1488(FE): profileForm.ts:74 — 중복 판정된 주소가 재검사에서 빠져 상대가 주소를 바꾼 뒤에도 다시 열기 전까지 저장 불가. 저장 재시도 때 서버 재확인.
4. F-1489(FE): apps/web/src/pages/mypage/ProfileTab.tsx:154 — 프로필 조회 실패해도 로딩 표시 · 표시 이름 칸에 잠긴 이유 연결 없음. 로딩 · 실패를 구분해 표시(목업 · 셸 공통 오류 문구), 칸마다 잠긴 이유를 aria-describedby로 연결.
5. F-1462(QA): e2e/behaviors/p4-204-mypage.spec.ts:314 — BH-mypage-063 표 밀도가 실제 모델 속성 행 높이를 재지 않음. 실제 모델 화면 속성 행 높이를 재서 밀도 설정별 기대와 비교(DB insert 금지 — 화면 · API로 준비).
- 권한 영향: 본인 자료만(남의 프로필 · 세션 쓰기 403/404 그대로). 단언을 약하게 하지 않는다(D-094 §6).

## 범위(쓰기 허용)
apps/api/src/iam/me-profile*.ts · me.controller.ts(필요하면) · apps/api/test/(iam · integration/p4-203b.test.ts) · apps/web/src/pages/mypage/(profileForm.ts · ProfileTab.tsx · SaveBar.tsx) · apps/web/test/mypage-203b.test.ts · 새 시험 파일 · e2e/behaviors/p4-204-mypage.spec.ts.

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. apps/web/src/pages/settings · audit · mypage/WorkTab.tsx(다른 작업이 썼음 — 바꾸지 않음).

## 검사(G1)
- npm run typecheck · npx tsc -p apps/web/tsconfig.json --noEmit · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · npm run test:integration 중 p4-203b · iam(여유 메모리 5GB 이상) · npx playwright test e2e/behaviors/p4-204-mypage.spec.ts --workers=1 · 바꾼 파일 커버리지 80%. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
