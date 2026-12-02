# NeoDB 구현 진행 기록

> 조정자가 갱신한다. 규칙: [00-orchestration-plan.md](00-orchestration-plan.md). 오케스트레이션이 멈추면 이 파일에서 이어 간다.

## 확인 필요 (사람)
> 자체 결정 · 보류 건. 응답: **확인**(그대로) · **뒤집기**(새 작업) · **방향 제시**(의견을 적으면 새 작업, 회차 0부터).

| 결정 | 작업 | 결정 종류 | W1 경로 막음 | 상태 | 응답 |
|---|---|---|---|---|---|
| [목업 장치 제외 38행](trace/mockup-device-exempt.md) | 시험 계획 §0-7 — 결정 ID 없는 목업 장치 제외 BH 38행(목업 도구 · 역할 바꾸기 · 예시 데이터 등) | 제외 확인(결정 ID Q-4 붙이기) | 아니오 — 배정 P1 ~ P5, 그 단계 끝 관문 전까지 | 확인 필요 | (대기) — 확인되면 assign.json 행마다 decision Q-4 |
| 호스팅 CI 선택(Q-5) | T-P1-01 — 설계(인프라 03 ‘개발망 CI’)에 제품이 정해져 있지 않음. 이번엔 로컬 `npm run ci`(build · lint · test · test:integration)만 만들고 호스팅 설정 파일(GitHub Actions 등)은 만들지 않음 | 도구 선택 | 아니오 — T-P1-01b(CI에 E2E) 전까지 | 확인 필요 | (대기) — GitHub Actions(비용) · 사내 개발망 CI · 로컬만 중 선택 |
| 리뷰어 띄우는 방식 | 계획 §(worker-start + Agent Permissions read-only) ↔ runbook · 조정자 지시서(읽기 전용 Codex 터미널) 두 가지 | 실행 방식 통일 | 아니오 | 확인됨 | 확인 — **읽기 전용 터미널 하나로**, 계획 문서 예시 고침 (사용자 2026-12-02) |
| [D-005](decisions/D-005-fb4-relink.md) | FB-4 F4-05 행 안 용어 고르기(목업) | 5회 뒤 채택 — 동료 편집 검사 도메인 · PK 다시 연결 FK 전파는 구현 때(F-051 · F-052) | 아니오 | 확인됨 | 확인 (사용자 2026-12-02) |
| [D-004](decisions/D-004-fb11-profile-request.md) | FB-11 이름 · 부서 수정 승인(목업) | 수정 3회 뒤 원인 점검 · 채택 — 이중 실패는 구현 때 트랜잭션(F-050) | 아니오 | 확인됨 | 확인 (사용자 2026-12-02) |
| [고객 피드백 FB-1 ~ FB-12](../ux/review/customer-feedback-1201/01-plan.md) | 고객 피드백(2026-12-01) 17항목 분석 · 수정 플랜 — 모델 이동 취소 · 작성/승인 상태 · 사전 사용/삭제 규칙 · 차수 · 결재 읽음 · 현업 역할 · DB 카탈로그 · 연계 등 | 목업 동작 변경 · 권한표 변경(FB-7) · 사용자 결정 변경(FB-8) · 범위 | 아니오 | 확인 필요 | 2026-12-01 FB-1 · FB-7(업무 담당자 할당 + 다른 업무 영역 수정 — 세부 FB-7a 남음) · FB-8(카탈로그 수집 넣음 → [02-db-catalog-plan](../ux/review/customer-feedback-1201/02-db-catalog-plan.md), 결정 CAT-1 ~ CAT-8 중 CAT-2 접속 수집 허용 · CAT-4 파일 수집 = DA · Admin · 담당 모델러 · CAT-8 권장안 · `dbcat.*` 권한 승인 2026-12-01, CAT-1 · 3 · 5 · 6 · 7은 C1 계약 때) · FB-12(막는 검사 없음) 확인됨. 나머지 FB-2 ~ 6 · 9 ~ 11 (대기). **C1 목업 1차 구현**(2026-12-01): 계약 [03-c1-contract](../ux/review/customer-feedback-1201/03-c1-contract.md) · db-catalog.html(SC-50) · assets/dbcat.js · 권한 dbcat.view/collect/source(PERMS · rbac:matrix 갱신 — 승인됨) · 동작 BH-db-catalog-001 ~ 033 · 추적 RV-R05 → P5. **1차 검토**(Codex · Claude · UX) → 결정 CAT-9 · CAT-10 · 계약 §4 = 권장안(2026-12-01) → **수정 2회차까지**(R-01 ~ R-17, 검증 V1 · UV 반영 — [04-review1-summary](../ux/review/customer-feedback-1201/04-review1-summary.md) §5), 넘긴 것 F-036 ~ F-042. **C2 목업 1차**(2026-12-01): 계약 [05-c2-contract](../ux/review/customer-feedback-1201/05-c2-contract.md) — 모델 비교 · 일치율 · 제외 규칙 · ALTER 초안 · DB 기준 표준 준수(탭 ④ · ⑤) · 시스템 홈 · ddl.html 비교 패널 · outputs 산출물 2종, 권한표 변경 없음, CAT-11 ~ 15 권장안 적용, 동작 BH-db-catalog-042 ~ 055 · ddl-028 ~ 031 갱신 |
| [백엔드 01 §14](../arch/01-backend-architecture-v1.md) 버전 기준선 | 최신 버전 기준선(2026-12-01 조사) — 예외 2개(PostgreSQL 19.0 첫 판 → 18, TypeScript 7 → 6.0 · eslint 미지원) · **개발 DB PostgreSQL 16 → 18 = 개발 · worktree DB 재생성(데이터 지움)** | 사람 결정 · 데이터 삭제 | 아니오 — T-P0-04 전 | 확인됨 | 확인 — PostgreSQL 18 · TypeScript 6.0, 개발 DB 16 → 18 재생성 진행(T-P0-04 전) (사용자 2026-12-02) |
| [01-task-list §6 Q-3](01-task-list.md) | 고객 피드백 미결(FB-2 ~ 6 · FB-9 ~ 11 · FB-7a) · **FB-7 업무 담당자 권한표 변경 승인**(PERMS · 시험 계정 tbiz 미반영) | 사람 결정 · 권한표 변경 | 아니오(걸린 작업만 보류) — P2 시작 전 권장 | **확인됨** | 모두 권장안(사용자 2026-12-01) — FB-7a 시스템 안 모든 영역 수정 · 할당 밖 승인 불가 · 사전 신청 = 모델러, **FB-7 권한표 변경 승인**, FB-2 삭제 안 함, FB-3 세 값 · 강제 안 함, FB-4 경고 뒤 삭제 · 연결 끊김, FB-5 유효/사용 중지, FB-6 차수, FB-10 파일 연계 먼저 · R5 W1, FB-11 수정 요청 · 자동 비번. **FB-9는 양식 원본 대기**. 기록: [01-plan §7.2](../ux/review/customer-feedback-1201/01-plan.md). **반영 진행**: FB-7 업무 담당자 = 목업 · 권한표 · rules · 시험 계정 tbiz 반영(계약 [06-fb7-contract](../ux/review/customer-feedback-1201/06-fb7-contract.md), 2026-12-01), FB-10 = 우선순위 20 §2.1b(LG-R10 W2 → W1, P3 묶음) 반영, FB-5 = 목업 표시 이름 반영(아래 ‘이어서 할 일’), FB-3 · FB-4 · FB-6 · FB-11 목업 반영 · 리뷰 닫음(2026-12-02, D-003 · D-004), **남음 = FB-9 양식 원본** |
| [01-task-list §6 Q-1](01-task-list.md) | DDL 가져오기(SC-36) W1/W2 | 문서 충돌 — 우선순위 20 §2.0(W1) ↔ 백엔드 설계 §13.9(W2). 지금은 P5(W2) | 아니오(엑셀 정의서 경로로 W1 완주 가능) | 확인됨 | 확인 — W2(P5) 유지 (사용자 2026-11-25) |
| [01-task-list §6 Q-2](01-task-list.md) | W3 요구 3개(PH-R06 · RV-R04 · RV-R05) — **2026-12-01 변경: RV-R05는 DB 카탈로그로 범위에 넣음(C1 ~ C3 = P5, C4 = W3 이후)** | 계획 밖 — PH-R06 · RV-R04는 추적표에서 제외(사유 기록), RV-R05는 P5 배정 | 아니오 | 확인됨 | 제외 확정(사용자 2026-11-25) → **RV-R05만 범위에 다시 넣음**(사용자 2026-12-01, FB-8 · CAT-8) |
| [처음 표준화 흐름 Q-F1 ~ Q-F5](../ux/review/model-requests/02-flow-plan.md) | SC-34 ↔ SC-35 역할 · 진행 띠 · 모델 검증 일괄 처리 · 시스템 전체 테이블명 유일(F-013) · 범위 A+B | 목업 동작 변경 | 아니오 | 확인됨 | 확인 — 5개 모두 권장안대로 (사용자 2026-11-26) |
| 권한표 이름 변경 | dict.request 이름 ‘사전 신청 · 엑셀 가져오기 · 후보 등록’ → ‘사전 신청 · 사전 엑셀 일괄 · 후보 등록’(역할 · 범위 변경 없음) | 권한표 변경 | 아니오 | 확인됨 | 확인 — 바꿔줘 (사용자 2026-11-26), rbac:matrix 실행 |
| [D-002](decisions/D-002-work-cycle-mockup.md) | 반복 작업 흐름 목업 — 수정 5회 뒤 남은 탭 경합 2 · 좁은 조합 3(F-033 · F-034) | 목업 동작 보류 · 구현에서 처리 | 아니오 | 확인됨 | 확인 — 권장안대로, 5건은 구현 · E2E에서 처리 (사용자 2026-12-01) |
| [F-032](followups.md) | 영구 삭제한 시스템 코드 영원히 재사용 금지 여부(권한 승계 막기) | 정책 결정 · 목업 동작 변경 | 아니오 | 확인됨 | 확인 — 권장안대로: 기본 예약 유지 + Admin 확인으로 예약 풀기(남은 담당 배정 0일 때만) — 목업 반영 (사용자 2026-12-01) |
| [W-8 해석](../ux/review/work-cycle/01-plan.md) | 엑셀 처음 업로드의 시스템 테이블명 중복 — 파일 전체를 막을지, 그 테이블만 빼고 가져올지 | 목업 동작 해석 | 아니오 | 확인됨 | 확인 — 권장안대로: 중복이 하나라도 있으면 처음 업로드 전체를 막음(빼고 가져오기 불가) · 지금 목업 그대로 (사용자 2026-12-01) |
| [반복 작업 흐름 W-1 ~ W-10](../ux/review/work-cycle/01-plan.md) · [삭제 · 복원 Q-D1 ~ Q-D4](../ux/review/delete-restore/01-check.md) | 가져오기 묶음 취소 · 제자리 지움 · 다시 가져오기 id 재사용 · 작업본 시점 · 영역/시스템 30일 보관 · W-7 권한표 유지([Admin에게 삭제 요청]) · W-8 M-3 변경(막힌 테이블만 빼고 가져오기) · W-10 설계 §13.1 변경 | 목업 동작 · 설계 변경 · 사용자 결정 변경 | 아니오 | 확인됨 | 확인 — 권장안대로 (사용자 2026-11-30) |
| [ERD 저장 규칙 Q-S1 ~ Q-S3](../ux/review/erd-save-rules/01-check.md) | 논리·물리 동기화 신청 막음 · 복구 사본 30일/확정까지 · 서버본 바뀌면 비교 후 적용 | 목업 동작 · 설계 변경 | 아니오 | 확인됨 | 확인 — 권장안대로 (사용자 2026-11-27) |
| [F-022](followups.md) | 1366×768 가로 스크롤 — 최소폭 1600 유지 여부 | 화면 틀 결정 | 아니오 | 확인됨 | 확인 — 1600 유지 (사용자 2026-11-26) |
| [D-001](decisions/D-001-flow-mockup.md) | 처음 표준화 흐름 목업 — 수정 5회 상한 뒤 남은 높음 2건 | 자체 결정: R6-1 기각(목업 일시 초안) · R6-2 보류(목업 동작 — 구현 T-P2-406에서 사양대로, F-019) | 아니오 | 확인됨 | 뒤집기 — R6-2 지금 고침 (사용자 2026-11-26) |
| 모델 화면 담당 모델 변경 | 처음 표준화 흐름 수정 2회차(L3) | Fable 5.2 사용 한도(11/29 07시 재설정)로 중단 → **Opus 5.5 · high로 이어 감** | 아니오 | 확인됨 | 확인 — Opus 5.5로 이어 가기 (사용자 2026-11-26) |
| [고객 모델 요청 M-1 ~ M-9](../ux/review/model-requests/01-summary.md) | 중복 속성 해소 · 엑셀 최소 검증 · ‘추가만’ · PK 삭제 · 모델 검증 · 승인본 DDL · 표기 · 우선순위(LG-R07 · LG-R05 → W1) | 목업 동작 변경 + 26 §6-1 · 6-2 결정 변경 + 우선순위 변경 | 아니오 | 확인됨 | 확인 — 9개 모두 권장안대로, 목업 반영 지시 (사용자 2026-11-25) |

## 이어서 할 일 (2026-12-02 세션 정리)
> 새 세션은 이 절부터 읽는다. 기준 커밋은 git log 맨 위.

- **고객 피드백 반영 — FB-3 · FB-4 · FB-5 · FB-6 · FB-11 목업 리뷰 닫음**(결정: [01-plan §7.2](../ux/review/customer-feedback-1201/01-plan.md), 계약 07 ~ 11, 최신 결과 [verify3-all-codex.md](../ux/review/customer-feedback-1201/verify3-all-codex.md) 치명 0 · 높음 1 → D-004)
  - FB-5 닫음(수정 3회). FB-3 닫음(수정 5회, [D-003](decisions/D-003-fb3-work-state.md) · F-049).
  - FB-4 닫음(수정 5회) — F4-01 · F4-N03 고침, **F4-05 = 사람 확인 ‘행 안 용어 고르기’**(계약 09 §8) 구현, 남은 높음 2건은 조정자 결정 채택 [D-005](decisions/D-005-fb4-relink.md) · F-051 · F-052.
  - FB-11 닫음(수정 3회) — F11-N01 고침, F11-06 이중 실패는 조정자 결정 채택 [D-004](decisions/D-004-fb11-profile-request.md) · F-050(구현 때 한 트랜잭션).
  - FB-6 닫음(수정 3회) — F6-03 고침(결재함이 승인 저장 전에 `dictDocStale` 검사).
  - 남은 고객 피드백: **FB-9 양식 원본 대기**. D-004 · D-005 사람 확인(위 표).
  - 편집 주의: 줄 중간에 `//` 주석 금지 → `/* */`. 고친 뒤 인라인 스크립트 전부 `new Function` 문법 검사. Codex는 `codex exec -s read-only "…" < /dev/null`(입력을 닫지 않으면 멈춤).
- **P1 시작 전 정리(2026-12-02) 끝**: 목업 기준 스크린샷 다시 찍음(화면 27 · 상태 79 → 195장, 화면 목록 변화 없음) · 추적표 다시 뽑음(2821행, 변화 없음) — P1 · P2 시작 관문 통과, P3 관문 실패는 작업 목록 §5대로 P3 시작 때 묶음을 작업 ID로 나눌 때 해소 · 권한 검사 표 = PERMS 일치(matrix.test 26 통과, 다시 만들 필요 없음). 
- **T-P0-04 버전 기준선 적용 끝(2026-12-02)**: PostgreSQL 18.7(@sha256 · 16 데이터는 `infra/data/pg16-backup-20261202`) · Node 26.14 고정 · npm 11.21.3 · TS 6.0.3 · Nest 12.6 · Drizzle 0.45 · Vitest 5 · typecheck 실제 검사 · **ESM 전환**(Nest 12 ESM 전용, 01 §14.3). build · typecheck · vitest 51 · npm ci · 마이그레이션 · 시드 · API 로그인 · 401 · 403 확인. Codex 리뷰 치명 0 · 높음 0([t-p0-04-codex.md](reviews/t-p0-04-codex.md)), 문서 지적 2건 반영, npm audit 4건 → F-053.
- **백엔드 검토 높음 정리 끝(2026-12-02)**: 작업 목록 v1.3 — T-P1-03b 감사 테이블 계약 · T-P1-17 DB 역할(I-03) · T-P1-18 운영 compose · 이미지(I-01 · I-04) · T-P1-19 nginx(I-02) · T-P2-200 worker 틀, 중간 · 낮음 → F-054 ~ F-058.
- **Orca 실행 전 정리(2026-12-02)**: 루트 로컬 자료(zip 2 · 폴더 · 빈 model.html)는 지우지 않고 `.git/info/exclude`(작업 트리 깨끗), 문서 어긋남 정리(시험 계정 14 · 시나리오 S-25 · npm ci · 리뷰어 방식), T-P1-11a에 Playwright Test Agents(판 고정 커밋 · healer skip 금지), `_common.md` 실행 증거 · 시험 안티패턴 · QA 화면 시험 순서. 플러그인 설치는 하지 않음(superpowers · playwright-mcp · 커뮤니티 모음 = 받지 않음).
- **시험 · 보안 도구 구성(2026-12-02, 사용자 지시)**: ① Microsoft playwright-cli 0.1.25(루트 devDependency 고정, 스킬 `.claude/skills` · `.agents/skills`, 기본 Chrome · 헤드리스 · 메모리 프로필) → QA · UX · 역할 시나리오 · 권한 감사의 브라우저 탐색 · 재현(합격 판정은 @playwright/test) ② ECC tdd-workflow(MIT, commit 998f25d) + ‘NeoDB 적용 규칙’(npm · Vitest 고정, RED/GREEN 필수, 바꾼 파일 줄 커버리지 80%, 체크포인트 커밋 우리 형식, 증거는 완료 보고) → 계약 · BE · FE · 공동 편집, @vitest/coverage-v8 5.1.2 · `npm run test:coverage` ③ Codex Security 0.1.33(사용자 `~/.codex` 플러그인, Proprietary라 저장소 복사 안 함) `triage-finding` → 새 역할 **보안 판정**([security-triage.md](roles/security-triage.md), 읽기 전용 Codex), 판정 기준 루트 `SECURITY.md`. 시험 계획 G1(TDD 증거 · 커버리지) · G2(보안 confirmed 0), runbook 점검 5-1 · 12-1.
- **P0 끝(2026-12-02, f724540)**: 도구 작업 T-P0-01 · 02 · 03 · 05 · 06 병합, 요약은 아래 ‘현재 단계’. **다음 = P1 — 단계 사이 ‘단계마다 멈춤’이므로 사람이 P1 시작을 승인하기 전에는 Run을 만들거나 배정하지 않는다.** 승인 뒤 할 일은 ‘현재 단계’의 ‘P1 시작 준비(사람 확인 뒤)’ 5항목.
- **P1 진행 중(2026-12-02 사용자 승인)** — Run `run_aa83e9a41350`. 1차 배정 T-P1-01 · T-P1-03 · T-P1-14(아래 ‘현재 단계’ · 작업 표). 다음 배정 차례: T-P1-03 병합 → T-P1-03b → T-P1-17 / T-P1-01 병합 → F-059(lock) → T-P1-02 → T-P1-11a(잠금 파일을 바꾸는 계약 작업은 하나씩). T-P1-11 지시서에 F-069 · F-078 필수. 화면 작업(T-P1-07~) 전 목업 기준 스크린샷.
- **사람 확인 대기**: Q-4 목업 장치 제외 38행(P1 끝 전 필요) · Q-5 호스팅 CI 선택(T-P1-01b 전). 둘 다 지금 작업은 막지 않음. 그 밖에 FB-9 양식 원본 대기.
- **최근 끝난 것**: DB 카탈로그 C1(1216b19) · C2(77a9856), Orca 일괄 구축 문서 · 시험 계획 03-test-plan(ad89909), Q-3 결정(e5f4635), FB-7 업무 담당자 · FB-10 · 버전 기준선(420efa4).

## 현재 단계
- 단계: **P1 기반 — 진행 중(2026-12-02 사용자 승인 · 시작 17:00 무렵)**. P0 끝(16:10)
- **P1 Run ID: `run_aa83e9a41350`**(1차 배정 T-P1-01 · 03 · 14). P0 Run `run_cddc85403b5a`는 끝남
- P1 시작 확인: main = origin/main `09e15bd` 깨끗 · Codex 0.173.0 · Claude Code 2.1.334 · 모델 4종 실제 응답 일치(gpt-6.2-sol · gpt-6.2-astra `model:` 줄 · 경고 0, claude-opus-5-5 · claude-fable-5-2 `modelUsage`) · `neodb-dev-postgres` healthy · 사용량 = Orca 표시를 CLI로 읽을 수 없어 16:10 값(Claude 세션 40% · 주간 6%) 기준 80% 미만 · 추적 P1 start 관문 통과(P0 끝 확인 그대로)
- 1차 배정 근거: 잠금 파일을 바꾸는 계약 작업은 하나씩(T-P1-01만). T-P1-03은 packages/domain만 · T-P1-14는 `spikes/collab-pin`(루트 workspaces 밖 자체 lock — spikes/yjs-sync와 같은 방식)이라 동시 실행. T-P1-03b는 T-P1-03 의존, T-P1-02 · 11a · F-059는 lock을 바꿔 T-P1-01 뒤
- **환경 사고(16:27, F-084)**: T-P1-01 구현자가 worktree에서 npm install → 접합을 따라 main `apps/api/node_modules/@nestjs/*` 등이 비워짐 → T-P1-03 build TS2307. 조정자가 main `npm install`(lock 그대로)로 복구 · main build exit 0 · t-p1-03 build exit 0. contract.md 규칙 3에 ‘설치 전 안쪽 접합 떼기’ 추가. 근본 = F-059
- **Run ID: `run_cddc85403b5a`** (목표: NeoDB P0 준비 — 도구 작업 T-P0-01 · 02 · 03 · 05, P1 Run 준비)
- 단계 사이: **단계마다 멈춤**(킥오프 값이 비어 기본값 — 사용자가 조정자에게 맡김 2026-12-02)
- 멈출 지점: P0 확인 · 도구 작업 병합 뒤 요약 보고
- 시작 확인(2026-12-02): 기준 커밋 main = origin/main `d2a5bda` 깨끗함 · Codex 0.173.0 · Claude Code 2.1.334 · 모델 4종 실제 응답 일치(gpt-6.2-sol · gpt-6.2-astra `model:` 줄, claude-opus-5-5 · claude-fable-5-2 `modelUsage`) · 개발 DB `neodb-dev-postgres`(postgres:18.7)가 꺼져 있어(Exited 255) 조정자가 `npm run db:up`으로 올림(healthy, 사용자 위임) · 사용량(`orca account list`) Claude 세션 1% · 주간 0% · Fable 주간 0%, Codex 주간 1% · `trace:check --phase P1 --gate start` 통과(2821행, P1 97행 = 테스트 없음 96 · 제외 1)
- P0 확인(시험 계획 §3 P0 줄): 추적표 최신(`trace:extract` 변화 없음) · 목업 기준 스크린샷 = 12-02 09:48 촬영(마지막 목업 커밋 ef695af 09:12 뒤, 그 뒤 목업 · 동작 · 화면 목록 커밋 없음 → 다시 찍지 않음) · 시험 계정 14개(TEST_ACCOUNTS — tbiz 포함, worktree t-p0-01 DB에 시험 계정 14개 시드 확인 — tadm ~ tbiz) · 권한표 기준 파일 일치(`npm test` 51 통과 · 실패 0)
- 목업 변경 대조(§0-5): 직전 단계 끝 커밋 없음(P0) — 12-02 재촬영 · 재추출 뒤 바뀐 화면 없음
- 목업 장치 제외(§0-7): 38행 목록 [trace/mockup-device-exempt.md](trace/mockup-device-exempt.md) → ‘확인 필요’
- 지시서: [specs/](specs/)
- **P0 요약**
  - 작업 5건(도구 4 + 환경 1) 모두 병합 · 보류 0 · 자체 결정(5회 뒤) 0
  - 회차 분포: 0회 1(T-P0-01) · 1회 2(T-P0-02 · 06) · 2회 2(T-P0-03 · 05). 상향: 수정 1 = Opus xhigh, 수정 2 = Fable high
  - 리뷰 · 판정: 리뷰 · 재리뷰 13회(Codex Sol medium, 읽기 전용 — 모두 worker_done이 샌드박스 EPERM으로 막혀 ‘보고 = 출력에서 읽음’) · 보안 판정 1회(Sol high + Codex Security triage-finding: confirmed 1 → 수정 · needs_review 1 → T-P1-11). 조정자 기각(높음으로서) 4건(T-P0-06 R04 · T-P0-05 07 · 재리뷰 2 [01] 2건) — 근거는 작업 표
  - 후속: 이번 실행 새 F-059 ~ F-081(23건, F-062 처리됨). **T-P1-11 필수 2건: F-069(Allure trace 뷰어 외부 전송) · F-078(Playwright --forbid-only)**. F-059(lock dedupe — apps/api/node_modules 없애기)는 P1 초 계약 작업 권장
  - 사용량(16:10): Claude 세션 40% · 주간 6% · Fable 주간 6%, Codex 주간 3%
  - **도구 실전 확인(깨끗한 main f2fdf48)**: `npm run trace:test` 종료 0 · meta runners {vitest 0} · runnersOk · vitestTasks(실행 사실 299건 · 예상된 실패 0) · allure-results · `test:record --phase P0 --gate G6` → [20261202-1607_P0-G6_처음](test-runs/20261202-1607_P0-G6_처음.md)(통과 299 · 실패 0 · 건너뜀 0 · 미실행 0 · 불안정 0) · `test:report` → .test-history 보고서(외부 주소 0) · `trace:check --phase P1 --gate start` 통과(목업 장치 제외 38행 표시) · `--gate end` 실패 = P1 행에 시험 없음(맞는 결과)
  - 추적: 2821행 · P1 범위 97행 = 테스트 없음 96 · 제외 1(통과 0 / 97 — P1 작업 전)
  - 환경 발견: Orca 새 worktree는 루트 node_modules만 main과 접합 → T-P0-06으로 apps/* · packages/* 안쪽 node_modules 접합 + -Drop 안전 해제(실전 확인). 작업 worktree에서 npm install 하면 루트 접합이 worktree 전용 폴더로 바뀜(F-067). main npm install에서 esbuild postinstall 승인 경고(npm 11 install-scripts — 기존)
- **P1 시작 준비(사람 확인 뒤)**: ① Q-4(목업 장치 제외 38행) 응답 — P1 행 1개 포함, P1 끝 전 필요 ② P1 Run 새로 만들기(run-create) ③ 첫 배정 후보: T-P1-01(lint · CI · test:integration, L1) · T-P1-02(API 계약 L2) · T-P1-03(오류 코드 L1) · T-P1-14(collab 스파이크 L4 Fable xhigh) · F-059(lock dedupe — 계약 작업) — 계약 담당 쓰기 범위(packages/* · 루트 package.json)가 겹치는 것은 하나씩 ④ T-P1-11 지시서에 F-069 · F-078 필수 넣기 ⑤ 화면 작업 전 `node scripts/mockup-baseline.mjs --shots`

## 연쇄 실패 지표
| 지표 | 값 | 기준 |
|---|---|---|
| 묶음별 보류 · 자체 결정 | — | 3건 이상이면 묶음 중지 |
| 같은 원인 보류 | — | 2건 이상이면 원인 작업 먼저 |
| 전체 보류 비율 | — | 20% 초과면 전체 중지 |

## 작업
| ID | 제목 | 단계 · 묶음 | 담당 | 난이도 | 상태 | 회차(수정) | 모델 | 결과 · 링크 |
|---|---|---|---|---|---|---|---|---|
| T-P0-01 | trace:test 러너 실패 = 실패 | P0 도구 | 계약 | L2 | **병합됨** ba7d1a9 | 0 | claude-opus-5-5 · high | [지시서](specs/T-P0-01.md) · 리뷰 Sol medium 통과(치명 · 높음 · 중간 · 낮음 0, 보고 = 출력에서 읽음) · G4 build 0 · test 67 통과 · worktree · 브랜치 · DB 삭제(--run-hooks) |
| T-P0-02 | 입력 지문에 목업 파일 | P0 도구 | 계약 | L2 | **병합됨** 7fcfe38 | 1 | 처음 opus-5-5 · high → 수정 1 opus-5-5 · xhigh | [지시서](specs/T-P0-02.md) · 리뷰 높음 1 [TP002-01] 채택 → [수정 1](specs/T-P0-02-fix1.md) c710eed → 재리뷰 통과(새 중간 2 → F-063 · F-064, 보고 = 출력에서 읽음) · G4 build 0 · test 84 통과 · trace:extract 변화 없음 · worktree · 브랜치 · DB 삭제 |
| T-P0-03 | trace:check 태그 없는 실패 · 제외 근거 | P0 도구 | 계약 | L2 | **병합됨** f2fdf48 | 2 | 처음 opus-5-5 · high → 수정 1 opus-5-5 · xhigh → 수정 2 fable-5-2 · high | [지시서](specs/T-P0-03.md) (F-060 포함) · Task task_746d953cef2f · Dispatch ctx_bc92b82df4e6 · worktree t-p0-03 · 브랜치 Jake0415/t-p0-03 · 제출 e8b3e8e(npm test 103 통과 · trace-lib 줄 100%) → 리뷰 Sol medium Task task_0c531c91c069 · Dispatch ctx_53a8ec2b78dc · 리뷰 높음 2: TP003-01 동적 제목 it.fails 놓침(거짓 통과) 채택 · TP003-02 근거 없는 제외 판정 함수 ↔ CLI 불일치 채택(조정자 방향: exempt-no-decision은 어느 단계든 실패, 범위 판정은 pending만) · TP003-03 중간 → F-068 → [수정 1](specs/T-P0-03-fix1.md) Task task_c984180337e3 · Dispatch ctx_57f134462392 (직전 검토 SHA e8b3e8e) · 수정 1 제출 e7edb0d(gateVerdict 한 함수 · 정적 어휘 수집 · test 111 통과 · trace-lib 줄 99%) → 재리뷰 1 Task task_ffa64a0584ea · Dispatch ctx_da7e42c27d5a · 재리뷰 1: TP003-02 해결 · TP003-01 미해결(새 높음 TP003-04 별칭 import · 05 같은 줄 나눗셈을 정규식으로 오인 · 06 템플릿 보간 속 ID를 태그로 오인 — 모두 정적 어휘 분석의 거짓 통과) → 채택, 같은 지적 두 번 = Fable 상향 · 방향 전환: vitest 실행 리포터가 fails 표시를 직접 기록(trace-test.mjs 연결이 필요해 T-P0-05 병합 뒤) → [수정 2](specs/T-P0-03-fix2.md) Task task_596dd40d43c3 · Dispatch ctx_c377a9771dd2(먼저 main 14cf645 합침) · 수정 2 제출 9de548b(vitest-task-reporter → vitest-tasks.json 실행 사실 · --includeTaskLocation · test 299 통과 · 리포터 줄 100% · G1 요약 20261202-1600_T-P0-03_수정2) · 조정자 수용: ‘시험 파일인데 최근 실행 결과 없음 = end 실패’(§0-2) → 재리뷰 2 Task task_aa46b7dab55b · Dispatch ctx_95de1bb3d79c · 재리뷰 2: TP003-01 · 04 · 05 · 06 · F-068 해결, 새 높음 07(Playwright .only — 지금 닿지 않음 → T-P1-11 필수 F-078) · 08(읽기 예외 — 실패 쪽이라 중간 F-079) · 중간 09 · 10 → F-080 · 081 · G4 build 0 · test 299 · worktree · 브랜치 · DB 삭제 |
| T-P0-05 | 시험 결과 기록(Allure) | P0 도구 | 계약 | L2 | **병합됨** 14cf645 | 2 | 처음 opus-5-5 · high → 수정 1 opus-5-5 · xhigh → 수정 2 fable-5-2 · high | [지시서](specs/T-P0-05.md) · Task task_a986f9a69f07 · Dispatch ctx_36dfb41b437f · worktree t-p0-05 · 브랜치 Jake0415/t-p0-05 · 제출 638b014(npm test 126 통과 · allure 3.33.0 · allure-vitest 3.15.0 · G1 요약 docs/impl/test-runs/20261202-1455_T-P0-05_처음) → 리뷰 Sol medium Task task_f60a56b6d616 · Dispatch ctx_da4baeabd4b8 · 병합 뒤 main npm install · 리뷰: 치명 0 · 높음 4 · 중간 2(보고 = 출력에서 읽음) — 01 · 02 보안 높음 → 보안 판정 Sol high(Task task_dade7c8c6ee7 · Dispatch ctx_7f8e9e2df37f), 03 Playwright flaky가 첫 실패를 지움 · 04 test:report 이력 추가 실패를 성공으로 · 남은 폴더가 재처리 막음 = 채택(판정 뒤 한 수정으로), 05 · 06 중간 → F-065 · F-066 · 보안 판정(보고 = 출력에서 읽음): 01 confirmed(요약에 비밀번호 · 홈 경로 누출 가능) · 02 needs_review(Playwright trace 버튼 외부 뷰어 전송 — 지금 닿지 않음 → T-P1-11 동적 확인 F-069) → [수정 1](specs/T-P0-05-fix1.md)(01 · 03 · 04) Task task_5e7bfda9f994 · Dispatch ctx_868353474a97 (직전 검토 SHA 638b014) · 수정 1 af7ab30 → 재리뷰 1: 03 해결 · 01 미해결(프로세스 환경 비밀 · 파일 이름 · 일부 경로) · 04 미해결(게시 뒤 정리 실패) → 채택 · 새 높음 07 동시 게시 **기각**(§6-1 조정자 main 단독 실행 → 낮음 F-073) · 중간 08 → F-074 → [수정 2](specs/T-P0-05-fix2.md) Task task_6e4021c9538e · Dispatch ctx_e043fe64b05b (직전 검토 SHA af7ab30) · 수정 2 제출 c2df613(secretValues · 경로 17형태 · 게시 뒤 정리 = 경고, test 213 통과, G1 요약 20261202-1541_T-P0-05_수정2) → 재리뷰 2 Task task_1127ae343fac · Dispatch ctx_f9d7ba8fd6a5 · 재리뷰 2: 04 해결 · 01 미해결 주장 2건 **기각** — ① ‘.env 모든 값’은 조정자 지시서 문구 잘못(포트 · DB 이름 같은 비밀 아닌 설정까지 가리면 근거를 못 읽음, 의도 = 비밀 값 · 구현의 이름 규칙이 맞음) ② 파일 칸 구분자 정규화 뒤 비교 — 파일 칸은 저장소 안 시험 파일 상대 경로(이미 git에 커밋된 이름)라 새 노출 없음 → 중간 F-076 · 중간 09 → F-077 · G4 main npm install(allure 3.33.0 · allure-vitest 3.15.0) · build 0 · test 230 통과 · .test-history 무시 확인 · worktree · 브랜치 · DB 삭제 |
| T-P0-06 |(환경) worktree 안쪽 node_modules 공유 | P0 환경 | 계약 | L2 | **병합됨** e9d9bff | 1 | 처음 opus-5-5 · high → 수정 1 opus-5-5 · xhigh | [지시서](specs/T-P0-06.md) · Task task_0e4a6563448d · Dispatch ctx_0d7fd57ec386 · worktree t-p0-06 · 브랜치 Jake0415/t-p0-06 · 원인: Orca는 루트 node_modules만 접합, main의 apps/api/node_modules(@nestjs 등 미호이스팅) 미공유 → 새 worktree build TS2307. 01-task-list 행은 T-P0-02 병합 뒤 추가(입력 지문 충돌 피함) · 리뷰 높음 2(R01 다른 대상 링크도 해제 · R02 main에서 -Prune -Drop 조합으로 보호 우회) 채택 · 중간 R03 → F-062 → [수정 1](specs/T-P0-06-fix1.md)(직전 검토 SHA 00ba147) Task task_32a9593b3c72 · Dispatch ctx_eb756680d9b9 · 수정 1 제출 f1ed66b(R01 · R02 해결 보고, R03도 함께) → 재리뷰 1 Task task_a4a546bf7890 · Dispatch ctx_3783b0ce4964 · 재리뷰 1: R01 · R02 · R03 해결, 새 높음 R04 **기각**(전제 = git 추적 폴더 apps/api 자체가 다른 worktree 접합 — git이 만들지 않는 상태, 결과는 링크 해제뿐 · 데이터 손실 없음 · -ModulesOnly로 복구 → 낮음 F-070), 중간 R05 · R06 → F-071 · F-072 · G4 build 0 · test 84 · 새 -Drop 후크로 worktree 삭제 실전 확인(접합 해제 · main 의존성 보존 · DB 삭제) |
| T-P1-01 | CI · 검사 명령(lint · test:integration · ci) | P1 기반 | 계약 | L1 | 수정 | 2 | 처음 opus-5-5 · medium → 수정 1 opus-5-5 · high → 수정 2 fable-5-2 · high | [지시서](specs/T-P1-01.md) · Task task_8c83fccc4fbc · Dispatch ctx_adaa99a5b290 · worktree t-p1-01 · 브랜치 Jake0415/t-p1-01 (기준 3a560bf) · 제출 8625c1d(6db7177 + main 병합 5394e78 · lint 오류 0 · npm test 299 · test:integration 4 · ci exit 0 · 추가 dev 패키지 6 · lock 추가 235/변경 0) · [G1 요약](test-runs/20261202-1631_T-P1-01_처음.md) · 리뷰 [지시서](specs/T-P1-01-review.md) Task task_930701e288a9 · Dispatch ctx_5afb0542bd3a(Sol low 읽기 전용) · 리뷰 결과 높음 1 · 중간 1 · 낮음 1(보고 = 출력에서 읽음): [TP101-01] 높음 채택(통합 시험이 모두 건너뜀이면 exit 0) → [수정 1](specs/T-P1-01-fix1.md) Task task_33d2d2ce0522 · Dispatch ctx_99ca9db30193 · [TP101-02] 중간 → F-082 · [TP101-03] 낮음 기각(lint 대상 확대 = 검사 강화, 범위 밖 파일 변경 아님) · 수정 1 제출 0ba787a(2ed3ab8 판정 리포터 scripts/integration-verdict.mjs · 줄 100% · npm test 314 · ci exit 0 · 직접 확인 skip→exit 1 · Docker 없음→exit 1) · [G1 요약](test-runs/20261202-1639_T-P1-01_수정1.md) · [재리뷰 1](specs/T-P1-01-rereview1.md) Task task_e5a5e220f6fe · Dispatch ctx_93933c68581e · 재리뷰 1 높음 2(보고 = 출력에서 읽음): [TP101-01] 기본 실행 해결 · `--reporter` 바꿔 실행하면 판정 빠짐 → 조정자 중간 F-087(관문 명령은 인자 없이 고정) · [TP101-04] 높음 채택(it.fails 예상된 실패를 통과로 셈) → [수정 2](specs/T-P1-01-fix2.md) Task task_11f165cc9c05 · Dispatch ctx_1cd49d9437af |
| T-P1-03 | domain 오류 코드 · 문구 키 | P1 기반 | 계약 | L1 | 리뷰 | 1 | 처음 opus-5-5 · medium → 수정 1 opus-5-5 · high | [지시서](specs/T-P1-03.md) · Task task_35a76b4bab87 · Dispatch ctx_9e58d288429a · worktree t-p1-03 · 브랜치 Jake0415/t-p1-03 (기준 3a560bf) · 제출 a887224(오류 코드 29 · npm test 352 · errors.ts 줄 100% · messages.ts 줄 100%) · [G1 요약](test-runs/20261202-1632_T-P1-03_처음.md) · 보고한 build 실패 = 환경(F-084, 복구 뒤 build 0 확인) · 리뷰 [지시서](specs/T-P1-03-review.md) Task task_416f5b340c8d · Dispatch ctx_fee671af1eae(Sol low) — 중점: 목업 문구와 다르게 쓴 토스트 5개 · LOCK_HELD 423 · 리뷰 결과 높음 3 · 중간 2(보고 = 출력에서 읽음): [TP103-01] 높음 채택(목업 = 사양 — 같은 상황 문구는 목업 그대로) · [TP103-02] 높음 채택(실패 문구 세 문장 검사 · passwordWeak 두 문장) · [TP103-03] 높음 → 조정자 중간(어긴 문구 없음, 검사 강도) F-085 · [TP103-04] 중간 → 조정자 방향 LOCK_HELD = 409(설계 §6에 423 없음, 수정에 포함 · 회차 안 셈) · [TP103-05] 중간 F-086 → [수정 1](specs/T-P1-03-fix1.md) Task task_f1809c4483f3 · Dispatch ctx_9aca13e5d06a · 수정 1 제출 05ee99b(b9f8bdf — 목업 문구 5개 글자 그대로 · 실패 문구 세 문장 검사 · LOCK_HELD 409 · npm test 380 · 줄 100%) · [G1 요약](test-runs/20261202-1643_T-P1-03_수정1.md) · [재리뷰 1](specs/T-P1-03-rereview1.md) Task task_92e29d7694d1 — 중점: conflict.state가 서버 409에 ‘다른 탭에서’로 나감(구현자 우려) |
| T-P1-14 | collab 고정 · 제출 스파이크 | P1 기반 | 공동 편집 | L4 | 구현 | 0 | claude-fable-5-2 · xhigh | [지시서](specs/T-P1-14.md) · Task task_10cf05709318 · Dispatch ctx_e8ccf848d362 · worktree t-p1-14 · 브랜치 Jake0415/t-p1-14 (기준 3a560bf) · 범위 spikes/collab-pin |

상태: 준비됨 · 계약 · 구현 · 리뷰 · 수정 · E2E · 병합됨 · 보류 · 대기(의존)

## 모델 · CLI 최신 확인 (2026-11-25 13:15)
- 모델은 모두 최신: **Opus 5.5**(2026-09-22) · **Fable 5.2**(2026-11-09) · **GPT-6.2 Sol · Astra**(2026-11-17). Orca Codex 모델 목록(더 보기 포함)에도 6.2보다 새 모델 없음
- Claude Code CLI 2.1.331 → **2.1.332**(오늘 배포, 공식 win32 실행 파일 · Anthropic 서명) — Opus 5.5 · Fable 5.2 호출 · 실행 뒤 파일 유지 확인. Codex 0.172.0 = 최신
- 새 모델이 나오면: 계획 §3.2 표 · coordinator §4 표 · AGENTS.md/CLAUDE.md 모델 표 · `.codex/config.toml` · Orca 기본 모델을 함께 바꾼다(사용자 승인 뒤)

## Orca 실행 준비 (2026-11-25)
- [x] 역할 지시서 — [roles/](roles/): 공통 규칙 `_common.md` · 지시서 양식 `_spec-template.md` · 역할 10개(조정자 · 계약 · BE · FE · 공동 편집 · UX · 역할 시나리오 QA · 리뷰어 · QA · 권한 감사관), 조정자 시작 프롬프트 [coordinator-kickoff.md](coordinator-kickoff.md), 실행 안내 [02-orca-runbook.md](02-orca-runbook.md)
- 주요 결정: 리뷰어는 `codex -s read-only -a never …` 읽기 전용 터미널, 의존 = 계약은 main 병합 뒤 · 검증은 리뷰 통과 뒤, BE · FE 묶음은 통합 worktree에서 QA → 시나리오 → 권한 감사 차례로, 수정은 같은 worktree에 새 수정 Task(모델 상향), worktree 정리는 `orca worktree rm --run-hooks --delete-branch`(예비: `worktree-env.ps1 -Prune -Target <절대 경로>`), 브랜치는 Orca 기본 이름 기록, T-P1-02 → 02b(BE) → 02c, T-P1-01에 lint
- 실측: Orca 새 worktree 준비(node_modules 공유 · DB · 시험 계정) 성공, `--run-hooks` 정리 성공, `--run-hooks` 없으면 DB 남음
- 리뷰: Codex Sol 4회(REV-01 ~ 24, 수정 4회, 기각 2: REV-02 실측 근거 · REV-16 UX 모델은 계획 §3.2)

## 요구사항 추적 · 완전성 검사 (2026-11-25)
- 목적: 모든 기능이 빠짐없이 구현 · 동작 확인되는지 자동 판정 — 규칙 [계획 §15](00-orchestration-plan.md), 데이터 [trace/](trace/)
- 추적표 `trace/requirements.json` **2,505행**: 요구(REQ 45 · UIR 9) · 화면(UI 45) · 메타(META 49) · 권한(RBAC 35) · 구조(ARCH 9) · 시나리오(SCN 17) · 목업 상태(MS 70) · 화면 동작(BH 2,226, 목업 27개 화면 전수 — [behaviors/](trace/behaviors/))
- 명령: `npm run trace:extract`(추적표 생성) → `npm run trace:test`(커밋된 깨끗한 트리에서 vitest · Playwright 실행, `.trace/runs/<시각>/`) → `npm run trace:check -- --gate start|end --phase Pn [--report]`
- 판정: 테스트 이름의 `[ID]` 태그 + 실행 결과(그 ID를 태그한 파일에서 통과, 화면 행은 e2e, 목업 상태 행은 역할별 통과). 건너뜀 · fixme · 예상 실패는 불인정. 제외는 사람 결정(Q-n · D-nnn 응답 = 확인) 있을 때만
- 관문: 묶음 시작 = 모든 행에 단계 · 실제 작업 ID, 묶음 끝 = 범위 행 전부 통과 + 실행이 HEAD · 깨끗한 트리 · 입력 지문 일치 · 실행 중 파일 변경 없음
- 현재: 테스트 없음 2,466 · 제외 39(W3 3개는 Q-2 제외 확정). P1 · P2 시작 관문 통과
- 리뷰: Codex Sol 4회(TR-01 ~ 14), 수정 5회(상한) — 모두 해결, 남은 한계는 후속 F-005 · F-006
- 목업 점검에서 나온 UX 판단 필요 항목: [trace/mockup-findings.md](trace/mockup-findings.md)(F-01 ~ 43 — 특히 F-26 · F-39 · F-40은 목업 ↔ 권한표 충돌, 사람 확인)

## 고객 모델 요청 반영 (2026-11-25 ~ 26)
- 요청 · 리뷰 · 결정 · 반영 결과: [docs/ux/review/model-requests/01-summary.md](../ux/review/model-requests/01-summary.md) (M-1 ~ M-9 확인, 수정 4회, 후속 F-007 ~ F-014)
- 영향: 우선순위 LG-R07 · LG-R05(키 표시) W2 → W1, 작업 T-P2-302 · 402 · 406 · 602 · 603 · 703 범위 보강, 설계 §5.5(공식 DDL = 확정 스냅샷) · §13.1(모델 불변식), 추적표 2,563행(P1 · P2 시작 관문 통과)
- **P1 시작 전**: 목업이 바뀌었으니 기준 스크린샷을 다시 만든다(`node scripts/mockup-baseline.mjs --shots`)

## 목업 최종 점검 (2026-11-26)
- 결과 · 과정: [docs/ux/review/final-check/00-summary.md](../ux/review/final-check/00-summary.md) — 30개 화면 완성, 마지막 검증 새 결함 0. 사람 결정 F-022(1366 최소폭) · F-023(품의 문구 · 반려/거절)

## P0 준비 점검표
- [x] Orca 에이전트 권한 — 2026-11-25 설정: **Codex = ‘대신 승인’**(`--approve-for-me` = workspace-write 샌드박스 + 승인 자동 검토, 리뷰어는 지시로 읽기 전용 · QA/권한 감사관은 `e2e/`만 씀) + 인수 `-c windows.sandbox=unelevated`(관리자 샌드박스 팝업 방지) · 실행 확인. **Claude = 전체 액세스 유지**(구현 에이전트, worktree 안에서 작업) · 기본 모델 Opus 4.8 → **Opus 5.5**
- [x] Orca 오케스트레이션 · CLI 켜기, `orca status --json`, 스킬 설치 — 앱 1.4.274 · 런타임 ready · `orca` 사용자 PATH 등록(새 셸부터) · `orchestration worker-list` 응답 · Claude 상태 훅 설치됨 · 스킬 orca-cli · orchestration 사용 가능
- [x] Codex 감지 — Orca가 설치한 Codex 0.172.0, 기본 에이전트, 모델 GPT-6.2-Sol · medium. `orca agent launch --agent codex` 실행 · 응답 확인
- [x] Orca 저장소 설정(DBModeler › 작업트리 후크) — 설정 스크립트 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`(기존 `npm install` 대체), 아카이브 스크립트 `… worktree-env.ps1 -Drop`, **에이전트는 설정 완료 뒤 시작**(`wait-for-setup`), 기준 참조 `origin/main`, worktree 위치 `C:\Users\ysh\orca\workspaces`
- [x] Heartbeat — Orca 1.4.274 설정 화면에 항목 없음(오케스트레이션 화면: **하위 에이전트 최대 단계 10 → 1**(조정자만 작업 에이전트를 띄움, 2026-11-25 변경) · 완료된 워커 자동 닫기 · 코디네이터가 워커 권한 요청 승인 허용). 조정자가 `check --wait`로 기다리므로 영향 적음
- [x] Claude Code CLI(`Documents\Codex\Tools\ClaudeCode`) **2.1.331** — 공식 npm 패키지 `@anthropic-ai/claude-code-win32-x64@2.1.331`(무결성 검증 · Anthropic 서명 유효)의 실행 파일을 `bin\claude.exe`에 넣음. 실행 중인 docuCBD 빈 세션(PID 21180)은 건드리지 않음. 원인: 낡은 버전으로 시작할 때 자동 업데이트가 실행 파일을 `.old.<시각>`으로 바꾸고 새 버전 설치에 실패해 실행 파일이 사라짐(12:14 · 12:21 시험 실행과 일치). 최신 버전이라 다시 실행해도 유지됨을 확인. Orca 실행: ‘Claude Code v2.1.331 · Fable 5.2 with high effort’ 응답
- [x] Orca 실행 인자 확인 — `orca agent launch --agent claude --model claude-opus-5-5 --effort max` → Claude Code가 ‘Opus 5.5 with max effort’로 실행 · 응답(모델 · effort 그대로 전달)
- [x] Orca 브라우저 — 같은 프로필의 탭끼리 쿠키 · localStorage 공유(역할 동시 로그인 불가), **브라우저 프로필을 나누면 완전히 분리**(임시 프로필로 확인 후 삭제) → 역할별 화면 확인은 역할마다 프로필(`orca tab profile create` · `tab create --profile`)
- [x] Codex CLI ≥ 0.171.0 + Windows 샌드박스 셔임 재적용 + DBModeler 신뢰 등록 — 2026-11-25: 0.172.0, 셔임 재적용, 신뢰 등록. Claude Code 2.1.290 → 2.1.331(Fable 5.2 인식)
- [x] 모델 확인(계획 §3.3) — 2026-11-25: `gpt-6.2-sol` · `gpt-6.2-astra` · `claude-opus-5-5` · `claude-fable-5-2` 모두 경고 없이 응답, Codex 프로젝트 기본값 Sol · medium 적용 확인
- [x] 미커밋 목업 · 검토 문서 커밋 — 이미 커밋돼 있음(남은 것: `NeoDB-mockups-20261120.zip`·폴더, 빈 `model.html` — 사용자 판단)
- [x] worktree 준비 스크립트(DB 이름 · API 포트) — `scripts/worktree-env.ps1`, Codex Sol 리뷰 4회(수정 3회 + 후속 2건 반영, 기각 1건: `-Drop` 뒤 기록 저장 실패 시 기록 잔존 — 다음 실행이 DB를 다시 만들 뿐 해가 없음)
- [x] 시험 계정 시드 · DB 초기화 — `npm run db:seed:test` · `scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`, 13개 계정(계획 §9.1). API 로그인 확인: 정상 4 · 임시 비밀번호 변경 요구(tdatmp) · 기한 만료(texp) · 사용 중지(tstop) 401 + 이유. Codex Sol 리뷰 3회(R-01~07: 수정 2회, 후속 F-001 · F-002, 기각 1건 — 빈 `?`/`#` 주소는 접속지가 같아 해 없음)
- [ ] 역할별 로그인 상태 저장 틀(Playwright storageState) — web · E2E 틀이 생기는 P1로 이동. 시나리오별 빠른 초기화(시드가 끝난 DB를 TEMPLATE으로 복제)도 P1 E2E 틀에서
- [x] PERMS → 권한 검사 표 생성기 — `packages/rules/src/matrix.ts`(권한 판정 637칸 + 결재 행위 6사례 — 2026-12-01 dbcat 뒤 728칸 · 78행 → **FB-7 업무 담당자 뒤 826칸 · 결재 행위 8종 × 14계정 = 112행**), 기준 파일 [rbac-matrix.md](rbac-matrix.md) · `e2e/rbac/perm-matrix.json`, 갱신 `npm run rbac:matrix`(사람 승인 뒤). 시험 계정 정의를 `@neodb/domain` TEST_ACCOUNTS로 옮겨 시드와 같이 씀. 문서 기대값 테스트 22개. Codex Sol 리뷰 3회(RBAC-01~07: 수정 2회, 보류 → 후속 F-003 감리 감사 로그 범위)
- [x] 작업 목록(기능 → 목업 → API → 테스트 대응표) — [01-task-list.md](01-task-list.md) v1.1: 화면 26개 대응표 · 다중 계정 시나리오 17개 · P1 작업 15개 · P2 묶음 7개(작업 35개, 의존 열) · P3 ~ P6 묶음. Codex Sol 리뷰 2회(REV-01 ~ 15 반영, Q-1 사람 확인)
- [x] 목업 기준 스크린샷 — `node scripts/mockup-baseline.mjs --shots`: 화면 목록 [screen-manifest.json](screen-manifest.json)(26개 · 상태 70개) + 상태별 · 목업 사용자 5명별 1920×1080, `e2e/baseline/mockups/`(저장소 제외, 목업에서 다시 만듦). 후속 F-004
- [x] Orca 브라우저 탭 쿠키 공유 여부, `--effort max` 전달 여부 확인 — 위 두 항목
