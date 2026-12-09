역할: be
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, .claude/skills/tdd-workflow/SKILL.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md(G6F12 행), 장부 docs/impl/g6b-ledger.md의 G6B07(BH-model-528 · 530 ~ 534) · G6B12(BH-system-019 · 076 · 077) 행
작업: T-P2-G6F12b 작성 상태(FB-3) BE — PUT …/work · 읽기 칸 · 저장 때 자동 기록 · 감사 · 알림
난이도: L3
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 t-p2-g6f12b(main 기준 — G6F12 계약 f5f172e 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts` — 공통표준 판 중복(23505)으로 멈추면 `-Reset -Seed -TestAccounts`로 다시(이 worktree DB만, F-679). db:up 금지 · npm install 금지.

## 이어받는 계약(G6F12 — 고치지 않고 쓴다)
- `@neodb/domain` work-state: `WorkState` · `WorkSetRequest` · `checkWorkSetBody` · `WORK_STALE_CODE`(CONFLICT_STALE_REVISION) · `WORK_AUDIT_ACTS` · `workAuditAct` · `WorkSetDenyReason`.
- `@neodb/rules` work-state: `planWorkSet(prev, target, req, ctx)`(deny · stale · same · set) · `workTouch(prev, target, ctx)` · `canSetWork` · `workLabel`.
- `@neodb/db` work-state: `WorkRow` · `workOfRow` · `workColsOf`, 0017(model.model_versions의 work_st · work_rev · work_start_at · work_done_at · work_done_by + 제약 model_versions_work_ck).
- 조각 `packages/api-client/contract/fragments/model-work.openapi.json`: `PUT /api/v1/areas/{areaId}/versions/{ver}/work`(200 · 400 · 401 · 403 · 404 · 409 · 500, 권한 model.edit) · 읽기 칸 `WorkVersionFields` · `WorkAreaFields`(x-adds-to가 옮길 곳).

## 할 일
1. **PUT …/work**(apps/api/src/model-versions): 가드 `model.edit` + 서비스에서 범위(영역 담당 · 모델러 배정) 재검사. 본문은 `checkWorkSetBody` — 틀리면 400(field). 한 트랜잭션에서 버전 행을 잠그고(`FOR UPDATE`) `planWorkSet` 하나로 판정한다.
   - deny: review → 409 `LOCK_HELD`, confirmed · archived → 409 `CONFLICT_STATE`, deleted → 404. 본문 detail `{ reason, state }`(조각 WorkLockedConflict).
   - stale → 409 `CONFLICT_STALE_REVISION` detail.work = 지금 기록(문구 ‘다른 곳에서 작성 상태가 바뀌었습니다’ — domain 메시지 키가 있으면 그 키).
   - same → 200 지금 기록 그대로(rev · 감사 · 알림 없음).
   - set → `workColsOf`로 칸을 쓰고 같은 트랜잭션에 감사(`workAuditAct(st)` — ‘작업 완료 표시’ · ‘작업 완료 풀기’), 200 `WorkState`.
   - 열람할 수 없는 영역 · 버전은 있는지 드러내지 않는다(기존 버전 경로의 404 · 403 규칙 그대로).
2. **알림**(model.html 327 ~ 344): ‘작업 완료 표시’일 때만 DA · 영역 담당에게 알림(표시한 본인은 뺀다). 풀 때는 목업에 알림이 있으면 같은 방식으로, 없으면 보내지 않는다. 알림은 커밋 뒤 보내고 실패해도 응답은 200(기존 알림 패턴 그대로).
3. **저장 때 자동 기록**(app.js 719 workTouch): 모델 버전 저장이 끝나는 경로(모델 문서 저장 · 스냅샷 반영 — 지금 버전 rev를 올리는 곳)에서 `workTouch`가 null이 아니면 같은 트랜잭션에 ‘작업 중’ + 시작일을 기록한다. 감사 · 알림 없음. collab(`apps/collab`)이 저장 주체라 apps/api에서 닿을 수 없는 경로가 있으면 고치지 말고 보고에 ‘G6F12b에서 못 닿는 저장 경로’로 적는다.
4. **읽기 칸 옮기기**(D-071 G6F12 행 — 이 작업에 한해 `packages/api-client`의 아래 파일만 쓰기 허용):
   - `WorkVersionFields.work` → 조각 model-versions `ModelVersionSummary` · 조각 catalog `ModelVersion`.
   - `WorkAreaFields`(tables · ownerName · reviewStep · submittedAt) → 조각 catalog `Area`.
   - 옮긴 뒤 `npm run api:gen`(또는 저장소의 생성 명령)으로 합친 openapi · types.gen · apps/api 쪽 계약 사본(`*-contract.ts` 대조 시험이 글자까지 비교)을 함께 맞춘다. 조각 model-work의 스키마 · 설명 · x-adds-to는 그대로 둔다. F-684(04 · 05 · 06)는 이 작업에서 고칠 수 있으면 고치고 아니면 그대로 둔다(보고에 표시).
   - 응답 구현: 버전 목록 · 영역 목록 · 영역 한 건 · 영역 만들기 · 정보 고치기 응답에 칸을 싣는다. `work`는 `workOfRow`, 기록 없음 = null.
5. **tables(테이블 수)는 호출자 열람 기준**(설계 §13.2 · system.html 115 areaView · app.js 1686): 작업 버전 · 확정본은 그 버전의 살아 있는 엔터티 수(참조 · 지운 것 제외). 결재 중은 제출 사본을 볼 수 있는 사용자(신청자 · 결재선 — `@neodb/rules canUserSeeDoc`)에게만 제출 사본 기준, 그 밖의 사용자에게는 마지막 확정본 기준(없으면 0). 영역 수만큼 질의를 돌리지 말고 묶어 센다.

## 시험
- 단위: 서비스 판정 갈래(deny 4 · stale · same · set) · 응답 조립(work null · 값) · tables 열람 기준 갈래.
- 통합(`npm run test:integration` — 바뀐 부분 파일만): ① 역할별 PUT — 모델러(배정됨) 200 · 배정 밖 모델러 403 · 열람자 403 · DA는 PERMS대로 ② 409 세 갈래 + 404(지운 영역) ③ 같은 expectRev로 동시에 두 번 — 하나만 set, 다른 하나는 stale ④ set일 때만 감사 한 줄(같은 트랜잭션 — 감사 실패 시 기록도 되돌림) ⑤ 저장 뒤 자동 ‘작업 중’ 기록(이미 기록 있으면 그대로) ⑥ **같은 결재 중 영역을 신청자 · 결재선 밖 조회자가 각각 조회 — tables가 다르게 나오고 제출 사본 수가 새지 않음**(G6F12 리뷰 01에서 넘김) ⑦ 영역 목록 응답이 조각 스키마와 맞음(대조 시험).
- 합격 E2E: 화면(G6F12c) 몫이라 이 작업에서는 돌리지 않는다.

## 원칙
- PERMS · 마이그레이션 · domain · rules · db는 고치지 않는다. 필요한 칸 · 함수가 모자라면 `orca orchestration ask`로 조정자에게 묻는다.
- `apps/web` · 목업 · 잠금 파일 · npm install · main 병합/push 금지.
- 다른 계약 작업(G6F15)이 조각 · types.gen을 함께 바꾼다 — 병합 때 생성물이 겹치면 조정자가 ‘main 받기 + 생성물 다시 만들기’ 회차를 보낸다(수정 회차로 세지 않음).

## 검사(G1 — 속도 규칙 6)
- `npm run typecheck` · `npm run lint` · `npm run api:check` · `VITEST_MAX_FORKS=2 npx vitest run apps/api packages/api-client` · `npm run test:integration`(바뀐 부분 파일만)
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. **trace:test · test:record 하지 않음.** 시도는 3번 · 30분 안에서.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.

보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · TDD 증거 · 응답에 실린 칸 표(엔드포인트 · 칸 · 기준) · 알림 받는 사람 규칙 · 못 닿은 저장 경로 · 스스로 정한 것 · G6F12c(FE)에 넘길 것.
