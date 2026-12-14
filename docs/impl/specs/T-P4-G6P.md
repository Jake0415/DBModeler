# T-P4-G6P P4 G6 전 시험 보강 묶음 — F-1414 · F-1417 · F-1422 · F-1423 · F-1424

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만 — 이번 묶음은 조정자가 apps/*/test · e2e 시험 파일 쓰기를 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-111, 브랜치 Jake0415/t-p4-g6p(main d749d771 — 303f · 305 · 108 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 도구 · 운영 성격(시험 보강) — 수정 2회까지.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/qa.md, docs/impl/followups.md의 F-1414 · F-1417 · F-1422 · F-1423 · F-1424 행, 각 리뷰 기록(docs/impl/reviews/T-P4-304 · 303f · 305 · 108-review.md).

## 만들 것(각 항목 RED 증거 — 일부러 깨서 시험이 실패하는지)
1. F-1414: e2e/behaviors/p4-304-login-sso.spec.ts:138 — /auth/me 응답 200 · pwChangeRequired: false를 명시 단언.
2. F-1417: apps/web/test/excel-import-review.test.ts [BH-excel-import-096][BH-excel-import-099] 규칙 칩 포커스 — 부하에서 한 번 실패(단독 통과). 고정 대기 대신 포커스 이동을 기다리는 방식으로 안정화(단언 약하게 하지 않음). VITEST_MAX_FORKS=2로 5회 반복 통과 증거.
3. F-1422: apps/worker/test/notify/mail.test.ts:313 · apps/worker/test/integration/expiry-mail.test.ts:568 — RCPT 무응답 시험이 모의 SMTP 서버가 RCPT TO를 받았고 DATA는 받지 않았음을 단언(D-151 ②·③ 경계).
4. F-1423: apps/collab/test/integration/expiry-305.test.ts:76 — 300ms 가정 대신 DB에서 문서 적재 쿼리가 잠금 대기 중임(pg_stat_activity · pg_blocking_pids)을 확인한 뒤 세션 삭제.
5. F-1424: e2e/scenarios/s11-two-person-confirm.spec.ts:121 — 만료 handler를 등록명 · cron · DB 예약 확인 뒤에 실행하도록 순서를 옮김.
- 제품 코드 수정 금지. 제품 결함이 보이면 고치지 말고 보고.

## 범위(쓰기 허용)
위 5개 시험 파일(필요하면 같은 폴더의 시험 도우미 — 기존 동작 바꾸지 않음).

## 금지
apps/*/src · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 307이 쓰는 e2e/behaviors/p4-307-* 파일.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · 바꾼 통합 파일(여유 메모리 5GB 이상) · 바꾼 E2E 파일 하나씩 --workers=1. 명령마다 통과 · 실패 · 건너뜀 수.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
