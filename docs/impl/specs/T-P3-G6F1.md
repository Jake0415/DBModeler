역할: qa
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/qa.md, 결정 docs/impl/decisions/D-117-p3-perf-30k.md(성능이면), 아래 행의 동작 목록(docs/impl/trace/behaviors/*.json) · 목업
작업: T-P3-G6F1 P3 G6 수정 ① 성능 시험 · S-23 · 시나리오 행
난이도: L3   모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: t-p3-108(옛 브랜치 Jake0415/t-p3-108 — main에 병합됨, 다시 씀)
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).

## 공통(P3 G6 1회차 → 2회차 전 수정 묶음, D-119)
- G6 1회차: main 7f6ac37d, run 폴더 `D:/project/DBModeler/.trace/runs/2026-12-12T05-02-59-616Z`(playwright.json에 실패 메시지 · 첨부), 보고서 `D:/project/DBModeler/docs/impl/trace/coverage.md`(‘통과하지 않은 행’).
- worktree를 받으면 **먼저 `git merge --ff-only main`**(조정자 허락 — main만. 이 worktree의 옛 브랜치는 이미 main에 병합됨). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- 행마다 할 일:
  - **실패**: 원인을 찾는다. 제품이 목업 · 동작 목록(docs/impl/trace/behaviors/*.json)과 다르면 **제품을 고친다**. 시험이 사양과 다르게 단언하면 시험을 고친다(단언을 약하게 하지 않는다 — D-094 §6). 부하에서만 흔들리면 기다림을 결정적으로.
  - **건너뜀 · fixme**: 앞 시험 실패에 딸려 건너뛴 것이면 앞 실패를 고쳐 풀리는지 확인. fixme면 이미 만들어진 기능은 fixme를 풀고 통과시킨다. 정말 뒤 단계 기능이면 이유를 보고(지우지 않는다).
  - **단위 테스트만 · 테스트 없음**: 그 행 동작을 실제 화면으로 단언하는 E2E를 쓴다(행 태그 [ID]를 제목에). 기능이 없으면 만든다(목업대로). 만들 수 없으면(계약 · 뒤 단계 필요) 이유와 필요한 것을 보고.
- 범위: `e2e/**`(맡은 파일 · 새 파일) · `apps/web` · `apps/api` · `apps/worker` 중 맡은 행에 필요한 곳. **packages/** · 마이그레이션 · 목업은 바꾸지 않는다 — 필요하면 멈추고 ask.** 같은 시간에 다른 묶음 4개가 돈다 — 맡은 영역 밖 파일은 되도록 건드리지 않고, 공용 e2e 도우미(e2e/fixtures 등)를 바꿔야 하면 덧붙이기만.
- 검사(G1): `npm run typecheck` · `npm run lint` · 바꾼 앱의 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · api를 바꿨으면 `npm run test:integration` · **바꾸거나 만든 E2E 파일만** `npx playwright test <파일> --workers=1`. **trace:test · test:record 금지.** **메모리가 빠듯하다(여유 5GB 아래면 E2E를 기다렸다 돌린다).**
- 커밋은 묶음마다 나눠도 된다. 보고 → `worker_done`: 행별 결과(고침 · 새 E2E · 못 함+이유), 바꾼 파일, RED → GREEN, 명령별 통과 · 실패 · 건너뜀 수, 커밋 해시.

## 맡은 G6 실패 · 시험
- perf/dict-30k-perf.spec.ts:519 · perf/dict-search-perf.spec.ts:265 · 416 — SyntaxError: '@neodb/domain' does not provide an export named 'ALL_SYSTEMS' (빌드 뒤 main에서도 남 — perf 시험이 domain을 읽는 경로 · ESM/CJS 확인). 이 실패에 딸려 dict-30k-perf 5건 · dict-batch-perf 1건 건너뜀(F-1213 · F-1220 · F-372 판정 포함).
- scenarios/s23-dict-excel-30k.spec.ts:77 — /api/v1/approvals VALIDATION_FORMAT ‘신청 항목 형식이 맞지 않습니다’(코드 그룹 100개 · 값 둘씩 사전 반영 자료) → 뒤 4건 건너뜀.
- 성능 판정 기준은 D-117 그대로(3만 행). 미룬 확인: F-1250(F-372 DB 공유 경고) · F-1251(LATERAL EXPLAIN).

## 맡은 행(ID | 단계 | 작업 | 상태 | 내용)
- ST-R03 | P2 | T-P2-102, T-P2-103 | 실패 | 사전 조회: 빈 검색=전체, 건수, 즉시 필터
- ST-R04 | P3 | T-P3-104 | 단위 테스트만(E2E 없음) | 일괄등록: 헤더 매핑 미리보기, 신규/동일/충돌 3분류, 비동기+진행률
- SC-10 | P2 | T-P2-103 | 실패 | 사전 — 통합 검색 목록
- SC-35 | P3 | T-P3-603 | 테스트 없음 | 용어 자동분석(모델 → 용어 → 모델)
- SC-43 | P3 | T-P3-304 | 테스트 없음 | 설정 — 검수 기준 (사전 입력 형식 · 표준 제외 규칙)
- S-23 | P3 | T-P3-108 | 실패 | 사전 엑셀 일괄 왕복(10만 행): 헤더 매핑 미리보기 → 신규/동일/충돌 분류 → 비동기 진행률 → 보정 → 이어서 작업(업로드 이력) → 신청 → 결재 → 반
- S-26 | P3 | T-P3-405 | 테스트 없음 | 데이터 타입 요청: 모델러가 모델에서 타입 요청 → 담당 DA가 알림을 보고 등록 · 거절 → 모델러가 그 타입을 모델에서 사용 → DDL에 반영 / 거부: 요청
- S-28 | P3 | T-P3-707 | 테스트 없음 | 알림: 신청 → 결재선 알림 → 승인 → 다음 단계 · 신청자 알림 → 최종 승인 → 집계 / 거부: 결재선 밖 계정에는 알림 없음
