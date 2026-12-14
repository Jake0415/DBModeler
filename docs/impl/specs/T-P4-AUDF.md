# T-P4-AUDF 감사 화면 FE 후속 묶음 — 행 꼬리(BH-audit-005 · 008) · BH-audit-012 fixme 풀기 · F-1455 · F-1456 · F-1457

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다. 수정 회차 = 실패했던 시험 + 고친 범위만.
- worktree t-p3-107, 브랜치 Jake0415/t-p4-audf(main 6c4ff6d9 — APL c3db5707 · FEG6 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 작업.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md, docs/impl/specs/T-P4-APL.md(서버가 내려주는 감사 항목 새 칸), followups.md의 F-1449 · F-1450 · F-1455 · F-1456 · F-1457 행, 목업 docs/ux/mockups/audit.html(57줄 근처 행 꼬리) · error.html:56 · assets/app.js 감사 부분.

## 만들 것(각 항목 RED → GREEN 증거)
1. F-1450 FE 몫: APL이 내려주는 문서 단계 · 종류 · before 값으로 감사 행 꼬리를 목업대로 그린다 — BH-audit-005(완료 결재 꼬리 · 확정본 · 사전 반영), BH-audit-008(‘(종류) 항목 영구 삭제 · 근거 REQ-…’ 링크). 표시 규칙은 apps/web/src/pages/audit/ 규칙 파일(rows 등)에 두고 단위 시험.
2. F-1449 FE 몫: e2e/behaviors/p4-206-*.spec.ts:588 근처 BH-audit-012 test.fixme를 풀고 통과시킨다(서버 ACT_KIND는 APL에서 고침). 단언을 약하게 하지 않는다.
3. F-1455: AuditPage.tsx:170 ~ 180 — 조건(기간 · 종류 · 검색)이 바뀌면 IntersectionObserver 감시를 다시 걸거나, 감시 행이 이미 보이면 바로 다음 쪽 요청. 단위 시험 + p4-206 E2E loadAll 3회 반복 통과 증거.
4. F-1456: ErrorPage.tsx:219 — 404에서 계정 재조회 중 [검색으로 찾기] 비활성(목업 error.html:56 동작 유지).
5. F-1457: settings/perms/permsRules.ts:29 — 감리 감사 범위 문구를 ‘승인 완료된 결재 문서’로(D-144 ⑤).
- 서버 · 계약 결함이 보이면 고치지 말고 보고.

## 범위(쓰기 허용)
apps/web/src/pages/audit/* · apps/web/src/pages/ErrorPage.tsx · apps/web/src/pages/settings/perms/permsRules.ts · apps/web/test/(audit* · error* · settings-perms*) · e2e/behaviors/p4-206-*.spec.ts.

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · p4-206 E2E 파일 하나 --workers=1(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 수. 바꾼 파일 커버리지 80%.

## 보고 → worker_done
항목별 고친 내용 · RED 증거 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
