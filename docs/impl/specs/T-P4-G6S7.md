# T-P4-G6S7 P4 G6 수정 ⑦ — 설정 화면 제품 결함(G6S4에서 찾음): 다른 탭 사용자 변경 안내 · 정책 변경 알림 · 비밀번호 초기화 알림 · 시스템 이름 · 기본 탭

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE + BE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-104, 브랜치 Jake0415/t-p4-g6s7(G6S4 브랜치 cf178434 위 — G6S4가 만든 fixme를 이 작업이 푼다). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만). 제출 전 main에 G6S4가 병합됐으면 `git merge main`으로 맞춘다.
- 모델 claude-opus-5-5 · medium · 회차 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 4명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md · roles/be.md, docs/ux/mockups/settings.html(501 · 717줄 주변) · assets/app.js(247 sysNames · 1436 staleRoleToast · 3829 주변), e2e/behaviors/p4-g6s4-settings-org.spec.ts · p4-g6s4-settings-users.spec.ts의 fixme 행.

## 고칠 것(각 항목 시험 먼저 → RED → 고침 → GREEN)
1. BH-settings-038: 설정에서 다른 탭이 사용자를 바꾼 뒤 [저장]을 누르면 지금은 화면 전체가 403으로 바뀐다. 목업대로 처리하지 않고 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처리하세요’ + [새로고침]을 보이고 입력은 그대로 둔다(app.js staleRoleToast). 웹에 이미 있는 다른 탭 사용자 변경 감지가 있으면 그것을 쓴다(새로 만들지 않음). 서버 403 처리는 그대로(보안 낮추지 않음) — 화면이 저장 전에 감지해 막는 것.
2. BH-settings-039(알림 부분): 결재 정책(결재선 · 자기 승인)이 바뀌면 같은 기관의 다른 활성 기관 담당자에게 알림 ‘결재 정책이 바뀌었습니다’(목업 settings.html 501줄 — 받는 사람 · 종류 · 문구 · 바뀐 내용 그대로). 저장한 본인은 받지 않음. 기존 알림 저장 · 전달 경로(apps/api 알림 서비스)를 쓴다.
3. BH-settings-131(알림 부분): 결재 역할(da · owner · auditor) 계정의 비밀번호를 초기화하면 기관 담당자에게 ‘결재 역할 계정 비밀번호 초기화 — 이름’ 알림 + 본인 알림(목업 717줄 그대로).
4. BH-settings-120(이름 부분): 사용자 패널의 담당 시스템을 코드(ERP)가 아니라 이름(통합ERP)으로 보인다(app.js 247줄 sysNames). 서버가 이름을 이미 주면 화면만, 안 주면 계약에 이름을 더한다(packages/* 계약이 필요하면 고치지 말고 orca orchestration ask로 조정자에게).
5. MS-settings-1: 해시 없이 설정에 들어오면 목업처럼 기관 탭이 열린다(지금은 사용자 · 역할 탭). 권한상 기관 탭을 못 보는 역할이면 볼 수 있는 첫 탭.
- 각 행의 G6S4 fixme를 풀어 통과시킨다(시험 단언 약하게 하지 않음). 권한 영향: 알림 받는 사람은 PERMS 역할로 고르고, 다른 기관 · 중지 계정은 받지 않음을 시험한다.

## 범위(쓰기 허용)
apps/web/src · apps/web/test, apps/api/src · apps/api/test(알림 시험), e2e/behaviors/p4-g6s4-settings-org.spec.ts · p4-g6s4-settings-users.spec.ts(이 행들의 fixme 풀기만).

## 금지
packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 G6 묶음 파일(e2e/scenarios/support.ts — G6S1 담당).

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 vitest(VITEST_MAX_FORKS=2 npx vitest run apps/web/test/<바꾼> apps/api/test/<바꾼>) · npm run test:integration 중 알림 · 설정 관련 파일 · 위 E2E 두 파일 하나씩 --workers=1. 바꾼 파일 커버리지 80%. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
