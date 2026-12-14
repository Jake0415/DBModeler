# T-P4-201 위임 · 감리 · 마이페이지 계약

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 계약
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, docs/impl/p4-task-list.md(T-P4-201 ~ 207 행 · §4), 결정 D-123-p4-start.md(⑤ ⑦ ⑧) · D-132-p4-103-questions.md(①) · D-133-p4-102-contract-tests.md(②), followups F-003 · F-1260 · F-1357 · F-1359 · F-1365 · F-1366 행, 목업 docs/ux/mockups/mypage.html · approvals.html(대리 · 감리) · audit.html · settings.html(운영 목표 · 사업 기간 변경 창 778줄 근처) · error 403 화면 + assets/app.js 해당 부분, 설계 docs/arch/01-backend-architecture-v1.md(§13 우선), 권한 docs/ux/15-rbac.md · 29-rbac-r2.md, docs/arch/05-api-contract.md
작업: T-P4-201 위임 · 감리 · 마이페이지 계약(계약 줄 넷째 — ② 묶음의 출발점)
난이도: L3 — 위임 판정 · 감사 열람 범위
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: t-p3-104(main 9dad62b5에 맞춰 둠 — 301 병합 포함). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts` 한 번(이 worktree DB만).
동시에 도는 작업: 다른 FE · BE · QA 작업(apps/*). **apps/* 는 건드리지 않는다.**

## 만들 것 (p4-task-list T-P4-201 행 그대로 + 덧붙인 followups)
1. **위임**: 기간 · 대리인(같은 역할 · 같은 범위) · 재위임 금지 · 자기 신청 대리 승인 금지 — 표 · operation(등록 · 조회 · 끝내기) · rules 순수 판정(위임 유효 · 대리 가능 · 거절 이유 코드). 결재 이력에 ‘대리(원 담당자)’ 칸.
2. **감사 조회 범위를 rules로(F-003)**: 감리 = 끝난 문서 · 담당 안/밖 시스템 · 기관 관리 기록 제외. 감리 열람(끝난 문서 전체 · 진행 중 제외). 권한 표 검사(matrix)가 이 범위를 확인할 수 있게.
3. **내 계정**: 소속 · 기한 · 조회 범위 · 권한표 읽기 operation.
4. **요청**: 역할 · 시스템 변경 요청(403 화면에서 미리 채움 — F-1260 요청 창 계약 몫, 범위 거부 모양은 D-123 ⑤ 그대로) · 이름 · 부서 수정 요청 — **D-123 ⑦: 101의 `org.admin_requests`에 요청 종류로 합친다**(새 표를 만들지 않는다).
5. **환경(표 밀도 · 테마 · 시작 화면) 서버 저장은 하지 않는다** — D-123 ⑧(브라우저 저장 유지, P6). 보고에 적는다.
6. **F-1357(높음, D-132 ①)**: 운영 목표(BH-settings-025 ~ 029 · 039 운영 목표 몫) — 목표 준수율 · 결재 기한 칸 · 범위 저장 계약. 화면은 105가 그린다.
7. **F-1365(낮음)**: 사업 기간 변경 미리보기 — ‘기한이 바뀔 계정 수’를 주는 칸(close-plan 미리보기와 같은 방식).
8. **F-1366(중간, D-133 ②)**: packages/rules highRoleGate — 높은 역할 담당을 ‘전체’로 넓힐 때 applyNow.systems가 빈 목록이 되어 지금 담당이 지워질 수 있는 판정을 바로잡는다(시험 먼저).
9. **F-1359(낮음, D-132 ③)**: 느슨해지는 결재 정책 사유 — 계약은 지금처럼 사유 필수 유지. 바꾸지 않는다(UX 확인 몫). 보고에만 적는다.
10. **F-1372(높음, D-135 ③)**: 사업 종료 문서 인계 이력 전용 act ‘인계’(doc_history act 제약 · domain APPR_HIST_ACTS) — 0038에 넣는다. 102 쪽 기록을 바꾸는 한 줄은 202가 한다.
11. 생성물: `npm run api:generate` — 손으로 고치지 않는다.

## 마이그레이션
- **0038**(0037은 T-P4-301). 추가만(표 · 칸 · 제약 추가): 위임 표 · 결재 이력 대리 칸 · 운영 목표 칸 · admin_requests 요청 종류 값 추가 등. 데이터를 지우는 변경이 필요하면 멈추고 ask. 되돌리기 스크립트(packages/db/rollback/0038-down.sql)와 통합 시험. 이 worktree DB에만 적용.
- 0037 되돌리기 통합 시험이 0038 때문에 깨지지 않게 F-1354와 같은 방식(검증 DB를 0037까지만)으로 고정한다.

## 범위(쓰기 허용)
packages/domain/** · packages/api-client/**(contract/fragments iam* · audit* · org*(운영 목표 · 미리보기 칸) · 새 조각) · packages/db/** · packages/rules/**(access · appr-visibility · 감사 범위 · highRoleGate) · docs/arch/05-api-contract.md

## 금지
apps/*의 코드 · packages/model-doc · 목업 · infra/ · package.json · package-lock.json · **PERMS · e2e/rbac/perm-matrix.json(새 권한 id나 역할별 허용이 바뀌어야 하면 멈추고 ask — 조정자 결정)** · main 병합/push · 다른 worktree DB.

## 권한 영향
보고에 따로 적는다: 위임으로 대리인이 얻는 행동의 범위 · 재위임 · 자기 신청 거절 · 감리 열람 범위(진행 중 문서 제외 · 기관 관리 기록 제외) · 존재 숨김(범위 밖 = 없는 것과 같은 403) · 요청 operation의 권한 id.

## 추적 ID
행 구현은 202 ~ 207. 계약 시험 제목에 F-003 · F-1260 · F-1357 · F-1365 · F-1366과 관련 BH-mypage · BH-approvals · BH-audit · BH-settings-025 ~ 029 ID를 관련된 곳에 넣는다.

## 검사(G1)
`npm run typecheck`(worktree가 main dist를 읽으면 T-P4-301처럼 worktree dist를 잡은 임시 tsconfig로 확인하고 방법을 적는다) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/api-client packages/rules packages/db`(실패 0 · 건너뜀 0) · `npm run test:integration`(여유 메모리 5GB 이상일 때 — 부족하면 바꾼 통합 시험 파일만 돌리고 적는다) · 바꾼 파일 커버리지 80% · RED→GREEN 기록. 계약을 앞서 넣어 apps 쪽 계약 시험이 빨개지면 어떤 시험이 왜 빨간지 보고에 적는다.

## 보고 → worker_done
바꾼 파일 · operation · 칸 목록 · 마이그레이션 번호와 되돌리기 · 권한 영향 · 202 ~ 207 · 105 · 104가 이어받을 것 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
12. **F-1399(낮음)**: docs/arch/05-api-contract.md에 사용자 목록 · 상세 pendingWait 칸(D-141 — 확인 대기 여부만) 설명을 더한다.
