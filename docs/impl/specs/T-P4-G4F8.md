# T-P4-G4F8 main G4 6회째 vitest 실패 고치기 — apps/web/test/mypage-profile.test.ts 33 · mypage.test.ts 1

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-105, 브랜치 Jake0415/t-p4-g4f6(옛 G4F6 이름 재사용 — 작업 ID는 G4F8)(main 77f2350e). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 급함 — main이 붉어 push가 막혀 있다.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

## 상황
- main 77f2350e(203 · G6Q · 206 병합 뒤)에서 G4 vitest가 apps/web/test/mypage-profile.test.ts 33건 · apps/web/test/mypage.test.ts 1건 실패. 두 파일만 따로 돌려도 똑같이 실패(불안정 아님). 첫 증상: TypeError: Cannot read properties of null (reading textContent) — 마이페이지 계정 줄 · 역할 변경 요청 요소를 못 찾음.
- 203 브랜치 끝(Jake0415/t-p4-203 b3bd5518)에서는 통과했다. 203 뒤 main에 들어온 web 변경: G6Q · 206 · 105(권한표) · 201(감사 범위 — session/access.ts auditViewScope가 @neodb/rules auditScopeOf로 바뀜) 등. `git diff Jake0415/t-p4-203 main -- apps/web packages/rules packages/api-client`로 원인을 좁힌다.
- 먼저 worktree에서 packages dist가 main과 같은지(빌드 · junction 환경 문제인지) 확인한 뒤, 제품 결함이면 제품을, 시험이 낡았으면 시험을 고친다. 시험 단언을 약하게 하지 않는다(D-094 §6). 원인을 보고 첫 줄에 한 문장으로.

## 범위(쓰기 허용)
apps/web/src · apps/web/test(원인 파일만).

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 worktree.

## 검사(G1)
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web(web 전체 — 다른 파일이 같은 원인으로 깨지지 않았는지) · 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
원인 한 문장 · 고친 내용 · RED(고치기 전 실패) → GREEN 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
