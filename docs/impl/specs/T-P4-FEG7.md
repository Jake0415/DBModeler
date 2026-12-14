# T-P4-FEG7 P4 G6 전 FE 보강 묶음 — F-1472 · F-1473 · F-1475 · F-1483

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-109, 브랜치 Jake0415/t-p4-feg7(main 4dd02ae3). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 작업(FE) — 수정 5회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md, docs/impl/followups.md의 F-1472 · F-1473 · F-1475 · F-1483 행, 리뷰 기록 docs/impl/reviews/T-P4-204 · 105b · AUDF-review.md, 목업 docs/ux/mockups/mypage.html · settings.html · audit.html + assets/app.js 해당 부분.

## 고칠 것(각 항목 시험 먼저 → RED 확인 → 고침 → GREEN)
1. F-1472: apps/web/src/pages/mypage/WorkTab.tsx:141 — audit.view 없는 계정에 같은 계정 캐시가 남아 있어도 전체 기간 감사 행 · 잘림 안내가 보이지 않게, 행과 안내 모두 canAudit(PERMS)로 제어.
2. F-1473: WorkTab.tsx:126 — 오프라인에서 후보 다시 시도 시 쿼리가 pending/paused가 되어 오류 · 로딩 표시가 모두 사라짐. 연결 대기 상태를 표시(문구는 목업 · 기존 셸 공통 문구에서 고르고, 없으면 기존 오류 문구 유지 + 보고).
3. F-1475: apps/web/src/pages/settings/system/SystemTab.tsx:239 — 실제 409에서 낡은 캐시와 값이 같으면 마지막 입력을 지움. 최신 서버 값을 확인할 때까지 입력 보존.
4. F-1483: apps/web/src/pages/audit/AuditPage.tsx:176 — 무한 스크롤 감시 콜백이 렌더 전에 두 번 오면 같은 커서 재요청. 해제 뒤 늦은 콜백 무효화 · fetchNextPage({ cancelRefetch: false }) 등으로 같은 커서 한 번만.
- 권한 영향: PERMS(packages/rules)만 쓴다, 하드코딩 금지. 목업과 다르게 보이는 문구를 새로 만들지 않는다.

## 범위(쓰기 허용)
apps/web/src/pages/mypage/WorkTab.tsx · apps/web/src/pages/settings/system/SystemTab.tsx · apps/web/src/pages/audit/AuditPage.tsx(필요하면 같은 폴더 도우미) · 새 시험 파일 apps/web/test/p4-feg7.test.ts(기존 시험 파일은 고치지 않음 — mypage-204-work.test.ts는 G6R 작업이 씀).

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 203b가 쓰는 apps/web/src/pages/mypage의 ProfileTab · profileForm · SaveBar · SecurityTab · NotifyPrefs · MyPage · myApi.

## 검사(G1)
- npm run typecheck · npx tsc -p apps/web/tsconfig.json --noEmit · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web/test/p4-feg7.test.ts 와 바꾼 화면의 기존 시험(mypage-204-work · settings · audit 관련) · 바꾼 파일 커버리지 80%. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
