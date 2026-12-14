# T-P4-G4F main G4 4회째 실패 고치기(201+202 병합본 bcc018a7)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 계약 + BE + QA(이번 작업만 조정자가 아래 파일 쓰기를 허용). 제품 작업 — 회차 처음, 모델 claude-opus-5-5 · medium.
- worktree t-p3-112, 브랜치 Jake0415/t-p4-g4f(main bcc018a7). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- G4는 Windows(Git Bash, 저장소 D: · 임시 폴더 C:)에서 돈다. 이 환경에서 통과해야 한다.

## 실패 목록(main에서 재현 — G4 로그 기준)
1. scripts/test/e2e-esm-import.test.ts:46 — e2e/scenarios/s11-two-person-confirm.spec.ts:113 이 @neodb/domain 동적 import(F-1278 금지). G6P(F-1424) 병합에서 생김. 동적 import 없이 같은 확인을 하도록 시험 파일을 고친다(단언 약화 금지).
2. packages/domain/test/actor.test.ts [F-721] — 행위자 헤더 제외 목록에 201이 더한 iamSetMyDelegation · iamEndMyDelegation · orgCreateMyRoleRequest · orgWithdrawMyRoleRequest가 들어옴(기대 5, 실제 9). F-721 설계(행위자 헤더 대상 · 제외 규칙 — packages/domain 주석 · docs/arch 해당 절)에 비추어 본인 대상 작업(me)이 제외가 맞는지 판단하고, 맞으면 기대 목록 갱신 + 이유 주석, 틀리면 제외 판정(제품 코드)을 고친다. 판단 근거를 보고에 적는다.
3. apps/api/test/auth/secret-ref.test.ts:26 — "비밀값 파일을 찾지 못했습니다: file:/Users/ysh/AppData/Local/Temp/neodb-secret-.../secrets/idp.pem". Windows에서 드라이브 없는 file: 경로가 D: 기준으로 풀림(T-P4-302). 시험만의 문제인지(시험이 드라이브를 버림) 제품 secret-ref 해석 문제인지 가려 고친다. F-1434(SSO E2E는 드라이브 없는 경로를 써야 함)와 모순되지 않게 — 드라이브 있는 경로 · 없는 경로 둘 다 Windows에서 맞게.
4. apps/api/test/integration/auth-sso.test.ts:56 startSaml — "TypeError: Invalid URL"(12건). /auth/sso/start 응답 body.url이 URL이 아님 — 아마 3과 같은 원인(IdP 인증서 · 설정 파일 못 읽음 → 오류 응답). 원인을 확인하고 고친다.
5. apps/api/test/integration/session.race.test.ts:87 [ARCH-13.6] — /me 요청 한 번의 DB 왕복 기대 1, 실제 3. T-P4-302(비밀번호 만료 · SSO) 또는 201(위임 · 감사 범위)이 세션 판정에 쿼리를 더함. 설계 문서 docs/arch/01-backend-architecture-v1.md §13.6(한 문장으로 판정)을 지키도록 제품 쿼리를 합친다. 기대값을 바꾸지 않는다.
- 각 항목 RED(main에서 실패) → GREEN 증거.

## 범위(쓰기 허용)
위 시험 파일들 · packages/domain/src(2번 판정이 틀렸을 때만) · apps/api/src/auth · apps/api/src/session(또는 세션 판정이 있는 곳) · apps/api/src/me.

## 금지
마이그레이션 · PERMS 변경 · 목업 · infra/ · package.json · package-lock.json · main 병합/push · 기대값 약화.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest(VITEST_MAX_FORKS=2) · npm run test:integration(apps/api 통합 — 여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수. idempotency-heartbeat 등 worktree 환경 실패는 따로 표시.

## 보고 → worker_done
항목별 원인 · 고친 내용 · RED/GREEN · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
