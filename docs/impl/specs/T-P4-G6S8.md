# T-P4-G6S8 P4 G6 수정 ⑧ — 홈(SC-55) 미구현 섹션 · 할 일 줄(G6S5에서 찾음)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: FE(제품 작업 — 수정 5회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6s8(G6S5 수정 1 cb1a25f8 위 — G6S5가 만든 fixme를 이 작업이 푼다). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만). 제출 전 main에 G6S5가 병합됐으면 `git merge main`.
- 모델 claude-opus-5-5 · medium · 회차 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- **E2E는 파일 하나씩 --workers=1, 여유 메모리 5GB 이상일 때만**(다른 작업자 4명이 함께 돈다). 유료 크레딧 명령(/usage-credits) 금지.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md, docs/ux/mockups/home.html(72 ~ 203줄) · assets/app.js 홈 관련 함수, apps/web 홈 화면, e2e/behaviors/p4-g6s5-home.spec.ts의 fixme 행.

## 고칠 것 — G6S5가 fixme로 남긴 홈 행(목업 = 사양)
못 덮음(test.fixme + 사유가 시험 제목에 있음) — 모두 제품 미구현, 목업 줄 기준:
- BH-home-002 · 003: 홈 머리에 공통표준 · 기관 사전 제정 링크가 없음(목업 home.html 72줄)
- BH-home-012: ‘재검사 실패 · 신청자 보완’ 할 일 줄이 없음(107줄)
- BH-home-013: ‘역할 요청’ 할 일 줄이 없음(112줄)
- BH-home-021: ‘확정 전 완료할 연결 신청’ 할 일 줄이 없음(122 ~ 123줄)
- BH-home-023 · 024 · 025 · 026 · 027 · 028 · 052: 업무 영역 섹션이 ‘아직 연결되지 않았습니다’ 빈 상태뿐(136 ~ 145줄)
- BH-home-030 · 031 · 032: 현황 섹션이 제목뿐(147 ~ 164줄)
- BH-home-037: 내 후보 섹션이 늘 빈 상태이고 ‘후보 없으면 섹션 없음’도 미구현(168 ~ 169줄). 실제로 후보가 없는 겸임(tmulti)에게도 ‘내 후보’가 나오는 것을 확인함 — 051은 후보를 등록해 목업과 같은 조건에서 확인함
- BH-home-040: 막힘 사유에 문서 번호 링크 · 하위 목록 · ‘외 N건’이 없음(182 ~ 186줄)
- BH-home-044: 사전 변경 6주 막대가 없음(199 ~ 203줄)
- BH-outputs-008 (F-1275): 결재 문서 없는 확정본은 결재 완료로만 생기고 시드에도 없어, 화면 · API로 만들 방법이 없음 → fixme 유지(시드나 시험용 계약이 필요함)

- BH-home-007 · 011(G6S5 수정 1에서 제품 결함으로 fixme): 상태 없는 행의 상태 칸이 빈 칸 — 목업 home.html 135줄처럼 ‘—’. 고치고 fixme 해제.

## 원칙
- **기존 API로 만들 수 있는 행만 구현한다.** 새 API · 계약(packages/*)이 필요한 행은 고치지 말고 fixme 사유를 ‘API 없음 — P5’로 정확히 적고 보고에 행별로 남긴다(조정자가 P5로 넘김). 어느 API가 무엇을 주는지 먼저 확인하고 판단한다.
- BH-home-037: 후보 없는 겸임 사용자(tmulti)에게도 ‘내 후보’가 보이는 결함 — 목업대로 후보 없으면 섹션 없음.
- 권한 영향: 섹션 · 링크 · 할 일 줄이 역할(PERMS)에 따라 숨김 · 흐리게+이유인지 목업대로. 하드코딩 역할 판정 금지 — packages/rules PERMS 사용.
- 고친 행의 fixme를 풀어 통과시킨다(단언 약하게 하지 않음 — 행의 동작 전부, D-094 §6). BH-outputs-008(F-1275)은 범위 밖.

## 범위(쓰기 허용)
apps/web/src · apps/web/test, e2e/behaviors/p4-g6s5-home.spec.ts(fixme 풀기 · 그 행 단언만).

## 금지
apps/api · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 G6 묶음 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바뀐 web vitest(VITEST_MAX_FORKS=2) · p4-g6s5-home.spec.ts --workers=1. 바꾼 파일 커버리지 80%. RED → GREEN 증거. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
행별: 구현함 / API 없어 fixme 유지(필요한 API) · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
