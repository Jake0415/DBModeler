# T-P4-G6R P4 G6 전 시험 보강 묶음 2 — F-1468 · F-1470 · F-1474 · F-1476 · F-1484 · F-1485 · F-1490

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만 — 이번 묶음은 조정자가 apps/*/test · e2e 시험 파일 쓰기를 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-108, 브랜치 Jake0415/t-p4-g6r(main 4dd02ae3 — XLSR · 207 · 207b · AUDF · 105b 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 도구 · 운영 성격(시험 보강) — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/qa.md, docs/impl/followups.md의 F-1468 · F-1470 · F-1474 · F-1476 · F-1484 · F-1485 · F-1490 행, 각 리뷰 기록(docs/impl/reviews/T-P4-207 · 204 · 105b · AUDF · 207b · XLSR-review.md).

## 만들 것(각 항목 RED 증거 — 단언 대상을 일부러 바꿔 시험이 실패하는지)
1. F-1468: e2e/scenarios/s10-delegation.spec.ts:186 — 위임 전 승인 거부를 403 · 404 둘 다 허용하지 말고 404 + 본문 오류 코드 NOT_FOUND 단언(서버 실제 응답 확인 뒤).
2. F-1470: e2e/scenarios/s17-auditor-scope.spec.ts:132 · 217 · 233 — 감리 숨김 404 본문 NOT_FOUND 단언, 만료 거부는 로그인 · 세션 오류 코드까지 단언.
3. F-1474: apps/web/test/mypage-204-work.test.ts:318 — ‘처음 로딩 끝’ 안내 단언을 후보 쿼리가 끝난(idle) 뒤에 검사. VITEST_MAX_FORKS=2로 5회 반복 통과 증거.
4. F-1476: apps/api/test/integration/system-life.test.ts:394 — 정기 작업 전후 stale 요청 알림 수를 비교해 중복이 없음을 단언.
5. F-1484: e2e/behaviors/p4-206-audit-scope.spec.ts:615 loadAll — 반복마다 행 수를 한 번만 읽어 종료 · 증가를 판정(두 번 읽는 사이 마지막 쪽이 붙어 시간 초과하는 경합 제거).
6. F-1485: apps/api/test/integration/p4-202.test.ts:735 — 결재 상세 시험이 단독 실행(-t)에서도 통과하게 문서 준비를 공통 beforeAll로. 단독 실행 통과 증거.
7. F-1490: apps/api/test/integration/model-imports.test.ts:453 — REF_* 세 코드 원문 msg · 네 코드 회수 뒤 msg 전체를 코드별로 직접 단언(부분 포함 검사 대신 전체 문자열).
- 제품 코드 수정 금지. 제품 결함이 보이면 고치지 말고 보고. 단언을 약하게 하지 않는다(D-094 §6). E2E에서 DB insert 금지(읽기 SELECT만).

## 범위(쓰기 허용)
위 7개 시험 파일(필요하면 같은 폴더의 시험 도우미 — 기존 동작 바꾸지 않음).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 203b가 쓰는 e2e/behaviors/p4-204-mypage.spec.ts · apps/api/test/integration/p4-203b.test.ts.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · 바꾼 통합 파일(여유 메모리 5GB 이상) · 바꾼 E2E 파일 하나씩 --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
