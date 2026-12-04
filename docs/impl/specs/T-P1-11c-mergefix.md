역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 수정 2 지시서 docs/impl/specs/T-P1-11c-fix2.md, 결정 docs/impl/decisions/D-011-t-p1-11c-rereview2.md
작업: T-P1-11c 병합 보완 — main 체크아웃(D: 드라이브)에서 `npm run ci`가 scripts/test/e2e-db-reset.test.ts 15건 실패
난이도: L1
모델 · effort: claude-opus-5-5 · medium   회차: 병합 보완(회차 안 셈 — 실행 환경(드라이브) 의존 시험 고정값)
이어받기: worktree t-p1-11c(브랜치 Jake0415/t-p1-11c) · 직전 SHA b3943f7. 조정자가 병합을 되돌렸다(push 전).
권한 영향: 없음.

원인(조정자 진단): 시험 하니스의 배정 기록 키가 `REG_KEY = 'c:\wt\t-x'`(e2e-db-reset.test.ts:26)로 **C 드라이브 고정**이다. 하니스는 cwd · scriptRoot를 `/wt/t-x`(드라이브 없음)로 주고 platform 'win32'에서 registryKey가 이를 **지금 드라이브** 기준으로 풀므로, worktree(C:\Users\…)에서는 `c:\wt\t-x`로 맞고 main(D:\project\DBModeler)에서는 `d:\wt\t-x`가 되어 ‘배정 기록에 이 worktree 가 없다’로 거부(종료 2) → 15건 실패. 구현(실제 경로는 항상 드라이브 포함)은 문제없고 시험 고정값만 실행 위치에 기댄다.

할 일:
1. 하니스를 실행 드라이브와 상관없게: 가짜 경로를 드라이브가 있는 절대 경로로(예 `C:/wt/t-x` · `C:/main/.git`)로 통일하거나, REG_KEY를 lib의 registryKey로 계산. 판정 내용(무엇을 거부하고 무엇을 허용하는지)은 바꾸지 않는다.
2. scripts/test/ 전체에서 같은 종류의 실행 위치 의존(하드코딩한 `c:` · 드라이브 없는 `/…` 경로를 win32로 푸는 곳, 실제 cwd · HOME · 드라이브에 기대는 고정값)을 찾아 같이 고친다 — 찾은 목록을 보고.
3. 확인: worktree에서 `npx vitest run scripts/test` 통과 + **다른 드라이브 흉내**(예: `process.chdir`로 다른 드라이브로 옮길 수 없으면, 시험 안에서 path.resolve 기준을 바꾸지 말고 — 대신 D: 드라이브 폴더 `D:\project\DBModeler`는 main이므로 쓰지 말고, `subst`로 임시 드라이브를 만들어 그 위치에서 `npx vitest run scripts/test/e2e-db-reset.test.ts`를 돌린 뒤 subst를 지운다. subst가 안 되면 그렇다고 보고). 그 뒤 trace:test → test:record(회차 `병합보완`).
금지: lib 판정 로직 변경(필요하면 보고) · main · D:\project\DBModeler 쓰기 · 잠금 파일 변경.
완료 보고: 고친 곳(파일:줄) · 찾은 실행 위치 의존 목록 · 다른 드라이브 실행 결과 · G1 요약 · 커밋 SHA.
