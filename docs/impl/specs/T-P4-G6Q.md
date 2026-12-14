# T-P4-G6Q P4 G6 전 시험 보강 묶음 2 — F-1431 · F-1395 · F-1433 · F-1436 · F-1437 · F-1438 · F-1440 · F-1382 · F-1403

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만 — 이번 묶음은 조정자가 apps/*/test · e2e 시험 파일 쓰기를 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6q(main ff21d0d2 — 105 · 307 · 205 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만) · E2E 전 `npm run e2e:db:reset -- --snapshot`.
- SSO E2E는 API의 NEODB_SECRETS_DIR · NEODB_SSO_IDP_CERT_FILE을 드라이브 없는 경로(/Users/...)로(F-1434).
- 모델 claude-opus-5-5 · medium · 회차 처음. 도구 · 운영 성격(시험 보강) — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- 참고: main G4가 지금 빨강(T-P4-G4F7가 secret-ref · auth-sso 통합 · session.race · actor · s11 동적 import를 고치는 중 — 그 파일들은 건드리지 않는다).

먼저 읽기: docs/impl/roles/_common.md · roles/qa.md, docs/impl/followups.md의 위 F 행 전문.

## 만들 것(각 항목 RED 증거 — 일부러 깨서 시험이 실패하는지)
1. F-1431(높음): e2e/behaviors/p4-304-login-sso.spec.ts:107 — IdP로 가는 요청을 제품 · 설계(SAML HTTP-Redirect = GET)에 맞춰 기대. 실제로 실행해 통과 확인.
2. F-1395(높음): p4-008-excel-import.spec.ts:298 [BH-excel-import-076] 용어 T-UNKWORD — HEAD에서도 실패. 원인 조사: 시험 문제면 고치고, 제품 결함이면 고치지 말고 원인 · 위치를 보고(조정자가 FE 작업 배정).
3. F-1433 · F-1437 · F-1438: p4-307 시험의 경합 · 폴링 상한 · 첫 실행 메일 시간 초과 — followups 행대로.
4. F-1436: apps/worker/test/notify/mail.test.ts:325 · test/integration/expiry-mail.test.ts:580 — 모의 SMTP가 명령 줄 전체를 기록 · 단언.
5. F-1440: e2e/behaviors/p4-205-approvals-deleg.spec.ts — 시험별 자체 준비로 serial 의존 없애기(단언 그대로).
6. F-1382: org 통합 시험 ext1 기한 2026-12-31 고정 — 실행일 기준으로.
7. F-1403: 106 E2E page.unrouteAll 경합 — 안정화.
- 제품 코드 수정 금지. 제품 결함이 보이면 고치지 말고 보고. 단언 약화 금지(D-094 §6).

## 범위(쓰기 허용)
위 시험 파일(필요하면 같은 폴더의 시험 도우미 — 기존 동작 바꾸지 않음).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. G4F7 파일(apps/api/test/auth/secret-ref · integration/auth-sso · session.race · packages/domain/test/actor · e2e/scenarios/s11). 다른 작업 파일(p4-203-* · p4-206-* · p4-105-*).

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · 바꾼 통합 파일(여유 메모리 5GB 이상) · 바꾼 E2E 파일 하나씩 --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시 · 제품 결함 보고. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
