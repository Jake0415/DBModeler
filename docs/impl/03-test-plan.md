# NeoDB 시험 계획 — Orca 일괄 구축용 (빠짐없이)

> 2026-12-01 · 상위 규칙: [00-orchestration-plan.md](00-orchestration-plan.md)(§4 작업 흐름 · §5 회차 · §9 RBAC · §15 추적) · 작업: [01-task-list.md](01-task-list.md) · 실행: [02-orca-runbook.md](02-orca-runbook.md)
> 목적: Orca로 P0 → P6을 한 번에 구축할 때 **어떤 시험을 · 누가 · 언제 · 어떤 명령으로 · 무엇을 통과로 보는지**를 한 곳에 정한다. 계획 문서와 다르면 계획 문서가 우선한다.
> 핵심 원칙: **추적표의 모든 행은 단계 끝에 ‘통과’ 또는 ‘제외(사람 결정)’여야 한다. 실행하지 않은 시험 · 건너뛴 시험 · 예상된 실패는 통과가 아니다.**

## 0. 빠짐없이 — 다섯 가지 규칙
1. **추적 연결**: 모든 시험은 테스트 제목(`it`/`test` 첫 인자)에 행 ID를 `[ID]`로 단다(계획 §15). 지시서의 ‘추적 ID’는 하나도 빠뜨리지 않는다. 태그만 있고 확인(assertion)이 없는 시험은 리뷰 높음.
2. **미실행 = 실패**: `test.skip` · `test.fixme` · `test.todo` · `test.fail` · 실행 결과 없음은 관문에서 실패로 센다. 권한 감사는 ‘미실행 칸 n > 0’이면 `failed`.
3. **화면 · API 행은 E2E로**: `verify: e2e` 행(화면 동작 BH · 목업 상태 MS · 시나리오 SCN · RBAC)은 `e2e/` 시험이 통과해야 통과. 단위 시험만으로는 ‘단위 시험만’ 상태.
4. **최신 결과만**: 단계 끝 관문은 깨끗한 main HEAD에서 막 돌린 `npm run trace:test` 결과만 읽는다(커밋 · 변경 여부 · 입력 지문 일치).
5. **목업이 바뀌면 시험도**: 목업 · 동작 목록(`trace/behaviors/*.json`)이 바뀌면 `node scripts/mockup-baseline.mjs`(상태 목록) → `npm run trace:extract`. 새 행은 화면 기본 배정을 물려받아 **미배정으로 안 뜰 수 있다** — 그래서 조정자는 단계 시작 때 `git diff --stat <직전 단계 끝 커밋>..HEAD -- docs/ux/mockups docs/impl/trace/behaviors docs/impl/screen-manifest.json`으로 바뀐 화면을 찾고, **바뀐 화면마다 상태 · 동작 목록이 함께 고쳐졌는지 대조**하고, 새/바뀐 행이 화면 기본 배정(단계 · 작업)을 그대로 물려받았으면 **행마다 맞는 실제 작업 ID를 확인해 `assign.json`에 행별로 적는다**. 그 결과(화면 · 새/바뀐 행 · 배정 단계 · 작업 ID)를 progress에 남긴다. 목업 HTML · JS만 바뀌고 동작 목록이 그대로면 UX 담당 작업을 만든다(입력 지문에 목업 파일을 넣는 도구 작업 T-P0-02 전까지 사람 손 대조).
6. **필수 사례 목록**: 행 하나에 시험 하나가 통과하면 그 행은 통과로 보이므로, 조정자는 지시서에 **필수 사례**를 적는다 — 시나리오는 단계마다 허용 · 거부 · 경계 경로, 권한 감사는 계정 × 권한 × 대상 × 검사 경로(API · 화면 · 주소 · 단축키 · 오른쪽 클릭 · 세션 회수)와 결재 행위 사례, 화면 동작은 `expected`의 갈래(예: 판이 있을 때 / 없을 때 / 권한 없을 때). 검증 역할은 **사례별** 통과 · 실패 · 미실행을 보고하고, G3 · G6에서 조정자가 지시서 목록과 대조한다(빠진 사례 = 실패).
7. **제외**: 화면 동작 중 목업 장치(예시 데이터 · 목업 안내)만 계획 §15에 따라 사유로 충분하다(현재 결정 ID 없는 목업 장치 제외 BH 38행). **P0에서 조정자가 이 38행 목록을 뽑아 사람 확인 한 번을 받아(progress ‘확인 필요’) 결정 ID를 붙인다** — 그 뒤 새로 생기는 목업 장치 제외도 같은 방식. G6 보고에 목록과 수. 그 밖의 제외는 결정 ID(Q-n · D-nnn)가 있어야 하고, ‘승인 대기’ 제외는 **그 단계 끝 전에** 사람 결정을 받아야 한다.
8. **러너 결과를 직접 본다**: `trace:test`는 단위(vitest) · 통합(integration — `vitest.integration.config.ts`, Docker 필요) · Playwright(설정이 있을 때) 러너를 돌리고, 러너 종료 코드 ≠ 0 · 결과 파일 없음 · 실행 사실 기록 없음이면 실패로 끝난다(통합의 건너뜀 · todo · 실행 안 함은 판정 리포터가 실패로, `test:record`도 필수 러너 vitest · integration을 직접 확인해 통과 요약일 때만 종료 0 — T-P1-F083, 2026-12-03). 다만 `trace:check`는 태그 없는 시험의 실패 · 건너뜀을 세지 않는다. 도구 작업 T-P0-01 · T-P0-03 전까지 G6에서 **러너별 종료 코드와 결과 파일의 실패 · 건너뜀 수를 따로 확인**한다(§2 G6).

## 1. 시험 층 (무엇을 · 누가 · 어디에)

| # | 층 | 무엇 | 도구 · 위치 | 쓰는 역할 | 통과 기준 |
|---|---|---|---|---|---|
| T1 | 정적 검사 | 타입 · 린트 | `npm run build`(실제 tsc 컴파일 — `typecheck`는 `--dry`라 쓰지 않는다) · 앱별 빌드(`npm run build -w @neodb/web` 등) · `npm run lint`(T-P1-01에서 만듦, 그 뒤 모든 관문) | 구현자 | 오류 0 |
| T2 | 단위 | 판정 · 권한(`packages/rules`) · 도메인 · 서비스 로직 · 화면 로직 · 파서(엑셀 · CSV · DDL) | vitest · 각 패키지 `test/` · `apps/*/test` | 구현자(계약 · BE · FE · collab) | 실패 0, 새 판정 함수마다 허용 · 거부 · 경계 사례 |
| T3 | 권한표 기준 비교 | PERMS ↔ `e2e/rbac/perm-matrix.json` ↔ `docs/impl/rbac-matrix.md` | `packages/rules/test/matrix.test.ts`(`npm test`) | 계약 | 차이 0(`vitest -u`로도 덮어쓰지 않음) |
| T4 | 통합 | API 모듈 · 트랜잭션 · outbox · 감사(같은 트랜잭션) · 마이그레이션 up | vitest + Testcontainers(Postgres) · `apps/api/test/integration` — 로컬은 worktree DB, CI는 컨테이너. 명령은 T-P1-01에서 루트 스크립트로(`npm run test:integration`) | BE | 실패 0, 롤백 경로 1개 이상 |
| T5 | API 계약 | OpenAPI 문서 ↔ `api-client` 생성 타입 · 오류 코드 · 권한 id | 생성 스크립트(T-P1-02 · 02c) + 타입 검사 — **API가 바뀐 작업은 필수**: 문서 내보내기 → 클라이언트 재생성 → `git diff --exit-code packages/api-client` | 계약 · BE | 생성 차이 없음 · 타입 오류 0 |
| T6 | 목업 상태 전수 E2E | `screen-manifest.json`의 상태(MS-*, 지금 79개) × 시험 계정 — 열림 · 콘솔 오류 0 · 핵심 요소 · 권한별 숨김/흐리게 · 기준 스크린샷 차이 | Playwright `e2e/states/`(T-P1-16) — 기대 계정 파일 `e2e/states/expected-roles.json`(trace-check가 읽음) · 시험 제목 `[MS-…] … @<계정>` | QA | 모든 MS 행이 기대 계정 전부로 통과. 아직 안 만든 화면의 MS는 **배정 단계 전까지만** fixme, 배정 단계 끝에는 활성 · 통과 |
| T7 | 화면 동작 E2E | 동작 목록(BH-*)의 `verify: e2e` 행 | Playwright `e2e/`(화면별 폴더) | QA | 배정된 BH 행 모두 통과 |
| T8 | 다중 계정 시나리오 | 01-task-list §2 S-01 ~ S-25(허용 + 거부 경로, 시나리오마다 배정 단계에서) | Playwright `e2e/scenarios/` · 역할별 storageState | 역할 시나리오 QA | 단계별 확인(화면 · API · 감사 행 · 다른 계정 가시성) 모두 통과 |
| T9 | 권한 감사 | perm-matrix의 perms(계정 × 권한 × 대상) · acts(결재 행위) — API 직접 403 + 이유 · 화면 숨김/흐리게 + `aria-disabled` · 범위 밖 주소 · 단축키 · 오른쪽 클릭 · 회수 시 세션 종료 | Playwright + API 호출 `e2e/rbac/` | 권한 감사관 | 불일치 0 · **미실행 0** |
| T10 | UX 화면 비교 | 목업 ↔ 구현 스크린샷(역할별 브라우저 프로필) · 정보 구조 · 문구 · 역할별 표시 · 키보드 · 포커스 · 접근성(디자인 가이드 §6.8 · 22-list-standard) | Orca 브라우저 + `e2e/baseline/mockups/*.png` | UX 담당 | 큰 불일치 0(작은 것은 followups) |
| T11 | 성능 | **엑셀 · 사전 성능은 3만 행으로 잰다(D-108).** [23-performance-spike §6](../spec/da-feature-spec/23-performance-spike.md) 확정 숫자 — 사전 검색(trigram · 2글자 앞부분 · 1,000건 캡), 300 엔터티 캔버스 · 1,000 엔터티 LOD, 가상화 표(약 40행 그림), 엑셀 20MB/10만 행, 자동 배치 Worker, DB 카탈로그 컬럼 50만 행 · 100MB(C1 계약) | Playwright 측정 · 서버 측정 스크립트 `e2e/perf/` | QA | 기준선 이하, 측정값을 보고 · progress에 기록 |
| T12 | 보안 | 인증 · 세션 고정 · 회수 전파 · CSRF · 저장형 XSS(파일 이름 · 코멘트 · 사전 값) · CSV 수식 주입 · 파일 업로드(형식 · 크기 · 격리) · 감사 누락 · 비밀값 노출 | 권한 감사관 확대(P6) + 리뷰어 보안 관점 | 권한 감사관 · 리뷰어 | 치명 · 높음 0 |
| T13 | 운영 | 오프라인 설치 묶음 · 백업/복원 리허설(DB 전체 + WAL · 파일) · 업그레이드 마이그레이션 · 시스템 상태 화면 | `infra/` 스크립트 · 리허설 기록 | 계약(infra) · QA | 설치 · 복원 성공, 소요 시간 기록 |

- **구현과 검증은 다른 모델**: T2 · T4는 구현자(Claude), T6 ~ T9 · T12는 Codex 또는 다른 역할이 사양을 보고 쓴다. QA는 구현 코드를 보고 기대값을 맞추지 않는다.
- **데이터를 초기화하는 시험(T6 ~ T9)은 같은 worktree에서 동시에 돌리지 않는다** — 조정자가 QA → 역할 시나리오 → 권한 감사 순서로 배정한다.

## 2. 관문별 실행 (언제 무엇을 돌리나)

| 관문 | 누가 · 어디서 | 돌리는 것 | 통과해야 다음으로 |
|---|---|---|---|
| **G1 작업 제출** | 구현자 · 자기 worktree | T1(`npm run build` · 앱별 빌드 · `npm run lint`*) · T2(`npm test`) · T4(BE 작업 — `trace:test`가 통합 시험을 함께 돌리므로 Docker 필요) · T5(API가 바뀐 작업) · 지시서 완료 기준 · T3(권한 영향이 있으면) · **TDD 증거**(스킬 `tdd-workflow`: RED → GREEN 실행 기록 · **바꾼 파일 줄 커버리지 80%** — `npx vitest run --coverage --coverage.include=<바꾼 파일>`) | 제출(`worker_done`). 자체 시도 3번 · 30분. 건너뛴 시험이 남아 있으면 제출하지 않는다(T6 미래 단계 MS fixme만 예외) |
| **G2 작업 검증** | 리뷰어(읽기 전용) ‖ UX 담당(화면 작업) | diff 리뷰(사양 · 권한 가드 + 서비스 재검사 · 트랜잭션 · 감사 · 보안 · **시험 누락 · 추적 ID 누락 · TDD 증거 · 커버리지**) ‖ T10. 보안 지적이 치명 · 높음이거나 이견이 있으면 **보안 판정**(security-triage, Codex Security `triage-finding` — confirmed만 막는 실패) | 치명 · 높음 0 · UX 큰 불일치 0 · 보안 confirmed 0 |
| **G3 묶음 통합** | 조정자가 만든 통합 worktree(`bundle-<묶음>`) | T6 · T7(그 묶음 행) → T8(그 묶음 시나리오) → T9(그 묶음 권한 + **앞 묶음 전체 권한 회귀**) — 차례로. 조정자가 지시서의 **필수 사례 목록**(§0-6)과 보고를 대조 | 실패 0 · 빠진 사례 0 · 권한 미실행 0 |
| **G4 병합 직전** | 조정자 · main | `git diff --stat main...<브랜치> -- e2e/rbac/perm-matrix.json docs/impl/rbac-matrix.md` 비어 있음(승인된 변경 제외) → `git merge --no-ff` → `npm run build` · `npm run lint`(P1 T-P1-01 뒤) · `npm test` | 빌드 · 린트 · 시험 통과, 실패면 병합 되돌림 |
| **G5 묶음 끝** | 리뷰어 · 조정자 | 반론 리뷰(읽기 전용) · 그 묶음 followups 정리 · T11(성능 기준이 있는 묶음 — §3-1 표의 합격값) | 반론 리뷰 치명 · 높음 0 · 그 묶음 성능 항목 합격(미측정 = 실패) |
| **G6 단계 끝** | 조정자 · 깨끗한 main(커밋 · push 뒤) | ① 관문 DB 준비(T-P1-11a가 만드는 `npm run e2e:db:prepare` — main 전용 관문 DB `neodb_gate`를 만들고 마이그레이션 · 시드 · TEMPLATE, `.env`가 그 DB를 가리키는지 확인. `worktree-env.ps1`은 main에서 돌지 않는다) ② `npm run build` · `npm run lint`(`npm test` · `npm run test:integration`은 ④ `trace:test`가 함께 돌린다) ③ 목업 변경 대조(§0-5) → `npm run trace:extract`(바뀌었으면 커밋) ④ `npm run trace:test` ⑤ **러너 결과 직접 확인**(§0-8): `.trace/runs/<시각>/meta.json`의 러너별 종료 코드 0(필수: vitest · integration), `vitest.json` · `integration.json`의 실패 0 · 건너뜀 0, Playwright 결과 JSON에서 상태가 `failed` · `timedOut` · `interrupted` · `skipped`인 시험 0이고 **예상 상태(`expectedStatus`)가 `failed`인 시험(`test.fail`) 0**(예외: 원본 assign.json에 지금보다 뒤 단계로 배정된 행의 fixme만 — 종류 무관 · 제목의 행 태그가 모두 뒤 단계 · fixme 단독일 때, ci:e2e와 test:record가 같은 판정(deferralRowPhases) — D-090 · 목록을 보고) ⑥ `npm run trace:check -- --phase Pn --gate end --report` → `trace/coverage.md` 커밋 ⑦ 필수 사례 목록 대조(§0-6) · 제외 목록(§0-7) · 그 단계 T11 · T12 · T13 결과 | **P1 ~ Pn 모든 행 통과 또는 제외**, 러너 실패 · 건너뜀 0, 실행 커밋 = HEAD · 변경 없음 · 지문 일치 · Playwright 결과 있음, 빠진 사례 0, **그 단계 T11 · T12 · T13 항목 실패 0 · 미실행 0** |
| **G7 최종 인수 (P6)** | 조정자 + 사람 | 전체 회귀(G6을 P6으로) · T11 전체(§3-1 표) · T12 보안 사례 전부(§3-2) · T13 운영(§3-3) · 사람 확인 체크리스트(§6) | 미실행 0 · 실패 0 · 사람이 인수 확인 |

> **collab 환경(T-P2-G6E · 2026-12-08)**: collab이 필요한 E2E(s06 · s16 · s25 · model-history 등)는 변수 없이 돈다 — playwright.config.ts가 COLLAB_PORT · COLLAB_RPC_PORT(.env, 없으면 API_PORT + 2000 · + 3000) · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/collab-rpc-secret.key 절대 경로 — Vite 기본 deny에 걸리는 이름)을 **없을 때만** 채운다. 실행 명령으로 준 값이 우선. collab 서버는 각 시험 파일이 띄운다. worktree는 `scripts/worktree-env.ps1`을 다시 실행하면 두 포트가 .env에 추가된다.

\* `npm run lint` · Playwright · CI는 P1(T-P1-01 · T-P1-11)에서 만든다. 그 전 작업은 있는 명령만 돌리고, T-P1-11 병합 뒤 S-01 등으로 앞 작업을 **한꺼번에** 검증한다(조정자 §5-8 P1 예외).

## 3. 단계별 시험 범위

| 단계 | 반드시 덮을 것 | 시나리오 | 성능 · 보안 · 운영 |
|---|---|---|---|
| **P0 준비** | 추적표 최신(`trace:extract` 결과 커밋) · 목업 기준 스크린샷(`node scripts/mockup-baseline.mjs --shots`, main) · 시험 계정 시드(14개 — tbiz 포함) 확인 · 권한표 기준 파일 일치(`npm test`) | — | — |
| **P1 기반** | iam · RBAC 가드 · 감사 조회 · web 셸 · 로그인 · 오류 화면 · E2E 틀 · **MS 전수 틀(T-P1-16, 미구현 화면은 fixme → 해당 단계 끝에 통과해야 함)** · 권한 감사 틀 | S-01 · S-09 · S-13 | T13 오프라인 설치 · 복원 리허설(T-P1-15) · 세션 회수 전파(L4) |
| **P2 W1 완주** | 묶음 ① ~ ⑦의 BH · MS · API 행 전부 · 게이트 A/B · 확정 신청 고정 | S-14 · S-02 · S-03 · S-04 · S-15 · S-05 · S-19 · S-20 · S-07 · S-16 · S-06 · S-08 · **S-18(한 데이터로 S0 ~ S6 완주)** | T11 사전 검색 기준선(①) · 300 엔터티(④) · 엑셀 정의서 스트리밍(③) |
| **P3 W1 마무리** | 사전 엑셀 일괄 왕복 · 후보 큐 · 공표 · 도메인 그룹 · 검수 기준 · 데이터 타입 · 공식 ERD · 산출물 · 알림 · 코드 | **S-23 · S-24**(01-task-list §2) + P3 시작 때 조정자가 묶음별로 더함(새 S-번호를 01-task-list에 적고 `trace:extract` · assign) | T11 10만 행 · 헤드리스 Chromium 한글 글꼴 |
| **P4 관리** | 사업 · 두 사람 확인 · 위임 · 조회 범위 · 감리 · SSO · 메일 · 기한 만료 · 회수 시 세션 종료 · **29-rbac 최종 합의표 = 추적표 RBAC 행 35개 전부**(`resolution-rbac-r2.md`) | S-10 · S-11 · S-12 · S-17 | T12 세션 · 위임 우회 |
| **P5 W2** | DDL 가져오기 · 영역 이동 · 통합 보기 · 시점 비교 · W2 부록 · 모델링 완성도 · **DB 카탈로그 C1 · C2 · C3**(§7). **C3(DDL 파일 수집 · 모델로 가져오기 · 삭제한 시스템 카탈로그 보관 화면 F-036)는 P5 시작 전에 계약 · 상태 · 동작 목록을 만들어** 독립 행으로 배정한다(지금은 RV-R05 한 행에 묶여 있어 C1 시험만으로 닫힐 수 있음) | **S-21 · S-22** + C3 시나리오(P5 시작 때 S-번호, 허용 · 거부 사례 포함) — C3 상태를 목업 상태 목록 · `expected-roles.json`에 더하고 기준 스크린샷을 다시 만든 뒤 시작 | T11 카탈로그 50만 컬럼 · 추출 SQL 실제 DBMS 실행(§7) |
| **P6 운영 준비** | 시스템 상태 · 점검 페이지 · 전체 회귀 | 전체 재실행 | T11 전체 회귀 · T12 전체 · T13 복구 리허설 · 설치 문서대로 새 PC 설치 |

- 앞 단계 행은 뒤 단계 관문에서도 다시 통과해야 한다(G6은 P1 ~ Pn 전체).
- 묶음 · 단계를 시작할 때 조정자는 그 단계 행이 모두 실제 작업 ID에 배정됐는지 `npm run trace:check -- --phase Pn --gate start`로 확인한다.

### 3-1. 성능 합격값 (T11 — [23-performance-spike §6](../spec/da-feature-spec/23-performance-spike.md) 확정 숫자)
| 항목 | 데이터 | 합격 | 언제 |
|---|---|---|---|
| 사전 검색 | 공통 + 기관 사전 전체(용어 1.3만+) | trigram 3열 · 2글자 이하 앞부분 일치 · 부분 일치 총건수 1,000건 캡 · 응답 시간은 23 §2 측정 범위 이내 | P2 ①(기준선) · P6 |
| 업무 영역 캔버스 | 300 엔터티(권장 상한) · 1,000 엔터티(시스템 LOD) | 300에서 편집 가능 · 이동 · 확대 프레임이 23 §3 측정 범위 이상(헤드리스 기준 요약 LOD 26 ~ 29fps — 실제 브라우저는 더 높아야 함) · 1,000에서 묶음 보기 · 상세도 전환 약 150ms 뒤 · 요약 0.35배 · 묶음 0.2배 미만 | P2 ④ · P6 |
| 가상화 표 | 사전 목록 · 엑셀 결과 · 속성 표 | 그리는 행 약 40개 | P2 · P3 |
| 엑셀 업로드 | 20MB · 10만 행(먼저 걸리는 쪽) | 스트리밍 읽기 · 상한 초과 안내 · 진행률 | P2 ③ · P3 |
| 자동 배치 | 1,000 엔터티 | Worker 실행 · 진행 · 취소, 1,000 이상은 영역 단위 | P2 ④ |
| DB 카탈로그 | 컬럼 50만 행 · 100MB(C1 계약) | 상한 판정 · 미리보기 · 판 저장 · 비교가 끝남(시간 측정 기록) | P5 |

### 3-2. 보안 필수 사례 (T12 — 사례마다 실행 결과 보고)
인증(로그인 · 잠금 · 임시 비밀번호) · 세션 고정 방지(로그인 · 권한 변경 때 세션 ID 교체) · 권한 회수 → 열린 세션 종료(다른 창 · API) · CSRF · 저장형 XSS(사전 값 · 파일 이름 · 코멘트 · 감사 사유) · CSV 수식 주입(모든 내려받기) · 파일 업로드(형식 · 크기 · 압축 해제 크기 · 격리) · 범위 밖 주소 · API 403 · 감사 누락(쓰기 동작마다 감사 행) · 비밀값 노출(로그 · 오류 응답) · 다운로드 권한(조회만 거부).

### 3-3. 운영 검증 (T13 — [설계 §13.7](../arch/01-backend-architecture-v1.md))
오프라인 설치 묶음(고정 이미지 · 잠금 파일 · 해시 목록 · 사내 CA · 한글 글꼴)을 망 분리 환경에 설치 · 백업(DB 전체 + WAL, 파일 불변 키 · 체크섬)을 별도 장애 영역에 암호화 보관 · **새 장비 복구 리허설**: 기관과 정한 RPO · RTO 안에 복구 · 세션 무효화 · 파일 대조 · 큐 재개 · 투영 재구축 · 업그레이드 마이그레이션. 항목마다 결과와 시간을 기록하고, RPO · RTO 값이 아직 없으면 P6 전에 사람 확인(progress)에 올린다.

## 4. 시험 데이터 · 계정
- 계정: 시드 시험 계정 **14개**(`packages/domain/src/test-accounts.ts` — 2026-12-01 업무 담당자 `tbiz` 추가), 비밀번호 `.env`의 `TEST_PASSWORD`(시험값). 만들기 `npm run db:seed:test` 또는 `worktree-env.ps1 -TestAccounts`. 정의 · 업무 영역 고정은 계획 §9.1. **계정별 로그인 기대**:

| 계정 | 로그인 · 메뉴 기대 |
|---|---|
| tadm · tda · tda2 · tmod · tmodin · town · town2 · taud · tview · tmulti · tbiz | 로그인 성공 → 역할별 메뉴가 목업 · 권한표와 같음(외주 tmod · 감리 taud는 담당 시스템만, 업무 담당자 tbiz는 통합ERP 수정 · 인사관리 업무 검토) |
| tdatmp | 로그인 → **비밀번호 변경 화면으로**, 바꾸기 전 결재 잠김(S-09) → 바꾸면 열림 |
| texp(기한 만료 외주) · tstop(사용 중지) | **로그인 거부** + 이유 문구, API도 거부 |

- 권한 감사 분모는 기준 파일에서 센다: `e2e/rbac/perm-matrix.json`의 perms **826칸**(계정 × 권한 × 대상) · acts **112행**(결재 행위 8종 × 14계정 — 업무 검토 사례 2개 포함) — 2026-12-01 기준, 권한표가 바뀌면 다시 센다. 보고에는 칸 수와 사례 종류 수를 함께.
- **업무 담당자 역할(FB-7)**: 권한표 변경 승인 · 반영됨(2026-12-01 — 계약 [06-fb7-contract](../ux/review/customer-feedback-1201/06-fb7-contract.md)). 시험 계정 `tbiz`(담당 ERP · 할당 `e_hr`). 업무 검토 단계 시나리오는 S-25.
- 초기화: 시나리오 · 권한 감사 시작마다 그 worktree DB를 시드 끝난 TEMPLATE에서 복제(T-P1-11). 다른 worktree DB를 쓰지 않는다.
- **main 관문(G6 · G7)**: `npm run e2e:db:prepare`가 관문 DB(`neodb_gate`)와 그 TEMPLATE을 만들고, 조정자는 실행 전에 ① `.env`의 DB 이름이 `neodb_gate`인지 ② 러너 출력의 접속 DB가 같은지 ③ 시나리오가 다시 만드는 DB · TEMPLATE이 `neodb_gate*`뿐인지(개발 DB `neodb` · 다른 worktree DB를 건드리지 않는지) 확인한다.
- 파일 표본: 엑셀 정의서 · 사전 엑셀(10만 행) · DDL 파일 · **DB 카탈로그 CSV(정상 · 깨진 따옴표 · 칸 수 다름 · 중복 머리 · 같은 키 다른 내용 · CP949 · 100MB 초과 · 50만 행 초과)** — `e2e/fixtures/`(QA). 큰 파일은 시험이 만들어 쓰고 저장소에 올리지 않는다.
- 목업 데이터와 같은 업무 영역: `e_hr` = 통합ERP › 인사관리, `rq` = 요구사항관리 › 프로젝트.

## 5. 실패 · 불안정 처리
- 실패는 **원인 작업**에 돌려보낸다(테스트 없음 = 시험 작업, 실패 = 구현 수정). 회차 규칙은 계획 §5.
- 불안정한 시험: 한 번 다시 돌린다. 또 실패하면 ‘환경’으로 분류해 환경 작업을 만든다. **격리(quarantine)한 시험도 그 행은 통과가 아니다** — 격리는 결정 기록 + ‘확인 필요’에 올리고, 단계 끝 전에 풀어야 한다.
- 시험이 사양과 다르다고 보이면 시험을 고치지 말고 조정자에게(사양 · 계약 문제 = 계획 §5.5).
- 권한표가 틀렸다고 보이면 고치지 않고 근거와 함께 보고(권한표 변경 = 사람 승인).

## 6. 보고 · 기록 (숫자로)
- 작업 보고(`worker_done`): 돌린 명령마다 **통과 n · 실패 n · 건너뜀 n**, 덮은 추적 ID · 못 덮은 ID와 이유, 측정값(성능).
- 권한 감사: 검사한 칸 수 · 사례 수 · 일치 n · 불일치 n · **미실행 n**, 불일치마다 계정 · 권한 · 대상 · 기대 · 실제 · 경로.
- 단계 끝(progress): 작업 수 · 회차 분포 · 보류 · 후속 · 사용량 · **추적 통과 n / 전체 n** · 성능 측정값 · 보안 지적 수.
- **시험 층(2026-12-07)** — **시험 층 줄이기(2026-12-07 사용자 지시 — 전체 시험 반복 금지)**: 전체 시험(`trace:test` — vitest 전체 + 통합 + Playwright)은 **단계 끝 관문(G6 · G7)에서만** 돈다. ① 작업 제출(G1) = `npm run typecheck` · `npm run lint` · **바뀐 패키지 · 앱의 vitest**(`VITEST_MAX_FORKS=2 npx vitest run <바뀐 경로>`, release-bundle 제외) · DB · API 작업이면 `npm run test:integration` · 맡은 E2E 파일만 `npx playwright test <파일>` · 바꾼 파일 커버리지 80% · RED→GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. **G1에서 `trace:test` · `test:record`는 하지 않는다**(지시서에 남은 옛 문구보다 이 규칙이 우선). ② 수정 회차 = 실패했던 시험 + 고친 범위만 다시. ③ 병합(G4) = 조정자가 main에서 `npm run build` · `npm run lint` · `npx vitest run --exclude scripts/test/release-bundle.test.ts`(약 1 ~ 2분). ④ 설치 묶음 시험(release-bundle, 약 30분)은 `infra/release` · 설치 스크립트를 바꾼 작업과 G6 · G7에서만. 위 표의 G1 T2(`npm test` 전체) · T4(`trace:test`)와 G4의 `npm test`는 이 규칙으로 대체한다.
- **느린 시험(2026-12-10, T-P3-020 병합)** — vitest는 **느린 시험(slow)을 기본으로 포함**한다. 빼는 것은 명시적으로만: `npm test` · G4(`--exclude`) · `VITEST_EXCLUDE_SLOW=1` · G1(바뀐 경로만). 예전 `VITEST_INCLUDE_SLOW`는 없어졌다. G6 · G7은 run 기록 meta의 `vitestLimits.includeSlow === true`로 느린 시험이 들어갔는지 확인하고, 아니면 관문 실패(‘느린 시험 빠짐’ — `scripts/trace-check.mjs`, T-P3-025 수정 1).
- **관문 실행 횟수(2026-12-07 사용자 지시)** — **관문(G5 묶음 끝 · G6 단계 끝 · G7 최종) 실행은 최대 2회**(2026-12-07 사용자 지시 — G6 한 번에 약 1시간 + 보강 작업 하루). 2회째도 실패하면 3회째를 돌리지 않는다: 조정자가 남은 실패를 결정 기록(D-xxx)에 적고, 실패 항목마다 followups에 `[속도]`(원래 심각도 · 처리 시점 = 다음 관문)로 올린 뒤 **다음 단계로 바로 넘어간다**. 남은 실패를 고치는 작업은 다음 단계 작업과 함께 돌리고 다음 관문에서 확인한다(G6은 P1 ~ Pn 누적이라 앞 단계 행도 다시 판정). G7은 다음이 없으므로 2회 뒤 남은 실패는 결정 기록 + 사람 확인 체크리스트로. 판정 조건(관문 기준)은 낮추지 않는다 — 실행 횟수만 제한한다.
- **미룬 항목 확인(2026-12-07 속도 규칙)** — followups의 `[속도]` 항목(재리뷰에서 넘긴 새 지적 · 수정 2회 뒤 결정으로 남긴 지적 · P6로 미룬 작업):
  - **G5 묶음 끝 · G6 단계 끝**: 처리 시점이 그 묶음 · 단계인 `[속도]` 항목마다 ① 고쳐서 닫음 ② 그 동작을 확인하는 E2E · 통합 시험을 추가(시험 이름에 F-번호)해 통과 ③ 결정 기록(D-xxx)으로 다음 단계로 넘김 — 셋 중 하나. **원래 심각도 높음 이상인 항목이 아무 처리 없이 열려 있으면 관문 실패.**
  - 조정자는 단계 끝 요약에 `[속도]` 항목 수(닫음 · 시험 추가 · 넘김 · 열림)를 적는다.
  - **G7 최종 인수(P6)**: `[속도]` 항목 · ‘P6로 미룸’ 작업 열림 0(닫음 또는 결정 기록). 남은 결정 기록은 사람 확인 체크리스트에 붙인다.
- **최종 인수 사람 확인 체크리스트(G7)**: ① 계정별 로그인 기대(§4 표 — 14개) ② S-18 한 데이터 완주 ③ 사전 엑셀 10만 행 왕복(S-23) ④ 권한 감사 826칸 · 112행 미실행 0 · 불일치 0 ⑤ 성능 표(§3-1) 전 항목 합격 ⑥ 보안 사례(§3-2) 전부 실행 · 치명 · 높음 0 ⑦ 운영 검증(§3-3) — RPO · RTO 안 복구 · 세션 무효화 · 파일 대조 · 큐 재개 · 투영 재구축 기록 ⑧ 추적 통과 = 전체(제외 목록 §0-7) ⑨ followups 남은 것과 처리 단계.

### 6-1. 시험 결과 기록 (2026-12-02 사람 결정 — 폴더 기록 + Allure)
보고 글만으로는 회차 · 단계에 걸친 이력이 남지 않고, `.trace/runs/`는 git 제외라 worktree를 지우면 사라진다. 그래서 실행 결과를 세 층으로 쌓는다. 외부 서버 · 외부 전송은 없다(오프라인 설치 대상과 같은 조건).

| 층 | 위치 | git | 내용 | 누가 · 언제 |
|---|---|---|---|---|
| 원본 결과 | `.trace/runs/<시각>/` + 그 안의 `allure-results/` | 제외 | 러너 JSON(`vitest.json` · `integration.json` · `playwright.json`) · 실행 사실(`vitest-tasks.json` · `vitest-integration-tasks.json`) · meta · Allure 원본(단위 · 통합 같은 폴더, 첨부: Playwright 스크린샷 · trace · 영상) | `npm run trace:test`가 실행마다. worktree를 지우면 함께 사라진다 |
| 실행 요약 | `docs/impl/test-runs/<YYYYMMDD-HHmm>_<작업 ID 또는 단계-관문>_<회차>.json` + 같은 이름 `.md` | **커밋** | 커밋 · 관문 · 작업 ID · 회차 · 모델 · 러너별 종료 코드 · 통과 / 실패 / 건너뜀 / 미실행 수 · 실패 시험 제목과 추적 ID · 소요 시간 · 입력 지문 | G1(구현자, 자기 브랜치) · G5 · G6(조정자, main) — `npm run test:record -- --task <ID> --gate <G> --round <n>` |
| 이력 보고서 | main 체크아웃의 `.test-history/`(`history.jsonl` · `reports/<시각>/index.html`) | 제외 | Allure 3 정적 HTML — 추이 · 불안정 시험 · 실패 이력 · 첨부 | 조정자가 G6 뒤 `npm run test:report`. 사람은 `index.html`을 연다 |

- 요약 파일은 **실행마다 새 파일**이다. 같은 파일에 덧붙이지 않는다(병렬 브랜치 병합 충돌 방지). 목록 `docs/impl/test-runs/README.md`는 조정자가 main에서 `npm run test:record -- --index`로 다시 만든다.
- 요약에는 비밀번호 · 토큰 · 쿠키 · 개인정보를 넣지 않는다(시험 계정 이름만). 첨부(스크린샷 · trace)는 커밋하지 않는다.
- 작업 보고(`worker_done`)에 요약 파일 경로를 붙인다. T-P0-05 병합 뒤에는 요약 파일 없는 ‘통과’ 보고는 G1 미통과다.
- 관문 판정은 계속 `trace:check`(최신 실행)가 한다. 요약 · 보고서는 이력 · 증거용이며 판정을 대신하지 않는다.
- Allure 첨부가 남도록 Playwright 설정은 실패 때 스크린샷 · trace를 남긴다(`retain-on-failure`) — T-P1-11.

## 7. DB 카탈로그 (P5) 시험 기준 — C1 · C2 계약에서
목업 단계에서 검토 · 수정한 경계 사례를 구현 시험의 최소 목록으로 쓴다(계약: [03-c1-contract](../ux/review/customer-feedback-1201/03-c1-contract.md) · [05-c2-contract](../ux/review/customer-feedback-1201/05-c2-contract.md), 검토 기록: 같은 폴더 `04-review1-summary.md` · `review-c2-*.md` · `verify*.md`).

| 구분 | 반드시 시험할 사례 | 층 |
|---|---|---|
| CSV 읽기 | RFC 4180(칸 중간 `"` 글자 · `""` · 닫히지 않은 따옴표 · 닫는 따옴표 뒤 글자) · 줄 번호(여러 줄 값) · 칸 수 다른 행 · `""`만 있는 한 칸 레코드 · `,`만 있는 빈 레코드 · 첫 줄 열 이름 중복 · BOM | T2 |
| 인코딩 · 상한 | 엄격한 UTF-8 → CP949 · 둘 다 실패 = 막음 · 100MB는 읽기 전에 · 행 상한은 원본 행 수 · 앞선 읽기 무효화(새 파일 · 엑셀만 · 예시) | T2 · T7 |
| 검증 | 종류 판별(필수 열 조합 · 근접 종류 · 둘 다) · 필수 값 빈 행(공백만 포함) · 모르는 제약 종류 · 같은 키 다른 내용 = 막음(원본 칸 값 비교, 제약 종류 포함) · 똑같은 중복 = 경고 · 고아 · 고아 뺀 뒤 컬럼 0 = 막음 · 제약 0행 = 경고 · 대소문자만 다른 이름 따로 보관 · 식별자 공백 보존 · MySQL 대소문자 다른 스키마 섞임 = 막음 · 원천과 철자만 다르면 경고 · `__proto__` 같은 이름 | T2 |
| 원천 · 판 | 미리보기 원천 · 스키마 묶음(바뀌면 저장 막음) · 판 불변 · 감사 실패 되돌림 · 원천 이름 규칙 DBMS별 · 시스템 스키마 막음 · 수집 중지 · 시스템 사용 중지/삭제 · 대체 시스템(SYS_REDIRECT) 쓰기 막음 · 코드 예약 해제 막음(CAT-9) | T2 · T4 · T7 · T9 |
| 추출 SQL | **실제 DBMS에서 실행**(Oracle Free · PostgreSQL · MySQL 컨테이너, Tibero는 고객 표본 파일) — 조회 전용 계정 · 출력 열 = 형식 v1 · 구체화 뷰 한 번 · 파티션 자식 제외 · 미수집 행 수 NULL · 음수 소수 자릿수(PostgreSQL 15+) · 같은 이름 FK 두 테이블 · 시스템 스키마 제외 · BOM 없음 | T4(Testcontainers) |
| 모델 비교 | 짝(대소문자 무시) · 스키마까지 식별(여러 스키마 같은 이름 — 원천 첫 스키마) · 타입 정규화 · 인수 보존(TIMESTAMP(6) · DOUBLE) · 단위 안 봄 · NULL · PK · FK · 뷰 제외(모델과 짝이어도) · 제외 규칙 패턴 · YYYYMMDD · 확정본 없음 · 열람 제한 영역은 확정본(areaView) · 두 영역 같은 테이블 · 일치율 분모 · 영역 미배정 | T2 · T7 |
| ALTER 초안 | DBMS별 문법 · 기존 객체는 판의 원래 이름 그대로 인용 · 스키마 붙임 · 모델 타입 글 그대로 · DROP은 주석 · Oracle LOB ↔ 다른 타입은 실행문 없음(양쪽) · PostgreSQL TEXT ↔ VARCHAR는 실행문 · 길이 줄임 · 타입 변경 주의 · 신규 테이블 = 모델 전체 컬럼 · PK(제외 규칙과 무관) · 주석 값 한 줄 | T2 · T4(실제 DBMS에서 문법 실행) |
| 표준 준수 | 표준 · 도메인 다름 · 도메인 타입 모름(표준 아님) · 용어 미등록 · 단어 미등록 · 제외 · 코멘트 일치 · 전체 사전 기준 · 그중 공통표준 분자/분모 | T2 · T7 |
| 내려받기 | CSV BOM · 수식 주입 무력화(= + - @ 탭 CR) · SQL BOM 없음 · 파일 이름 | T2 · T12 |
| 화면 · 권한 | dbcat.view(조회 범위) · collect(Admin · 담당 DA · 담당 모델러, CAT-10) · source(Admin). **표시 규칙은 C1 계약 §1이 우선**: view 없음(tview) = 화면 대신 ‘볼 권한 없음’ · API 403 / view 있고 collect 없음(taud · hyun 같은 보기만) = 수집 버튼 **흐리게 + 이유**(숨김 아님) · API 403 / source 없음 = [원천 관리] 숨김. 시스템 홈 · ddl.html 패널 · 산출물 카드의 권한별 표시 · 원천 고르기 공용 규칙(dbcatPickSrc) | T7 · T9 · T10 |

## 8. 아직 없는 것 — 만드는 작업
| 없는 것 | 만드는 작업 |
|---|---|
| **trace:test가 러너 실패를 실패로**(결과 파일이 있어도 러너 종료 코드 ≠ 0이면 실패) | **T-P0-01**(계약 · infra) |
| **입력 지문에 목업 파일**(`docs/ux/mockups/**`)을 넣어 목업만 바뀌어도 관문이 다시 돌게 | **T-P0-02** |
| **trace:check가 태그 없는 시험의 실패 · 건너뜀도 실패로** · 목업 장치 제외 목록을 보고서에 | **T-P0-03** |
| **시험 결과 기록**(§6-1) — Allure 리포터(vitest) · `trace:test`가 `allure-results`를 남김 · `test:record` · `test:report` · `docs/impl/test-runs/` · `.test-history/` git 제외 | **T-P0-05**(계약 · infra, T-P0-01 뒤). Playwright 리포터 연결은 T-P1-11 |
| `npm run lint` · CI · `npm run test:integration` | T-P1-01 |
| Playwright 의존성 · 브라우저 설치 · 루트 스크립트(`e2e`, `e2e:db:prepare`) — 루트 package.json은 계약 담당 소유 | **T-P1-11a**(계약) → T-P1-11(QA) |
| CI에 E2E 연결 · CI에서 Playwright 결과가 생기는지 확인 | **T-P1-01b**(계약, T-P1-11 뒤) |
| Playwright 설정 · main 관문 DB(`e2e:db:prepare`) · `trace:test`가 Playwright 결과를 남기는지(확인) | T-P1-11a |
| 역할별 storageState · TEMPLATE으로 시나리오 DB 초기화 | T-P1-11 |
| 목업 상태 전수 E2E · `e2e/states/expected-roles.json` · 제목 형식 · 생성된 시험이 `[MS-…]`로 인식되는지(정적 · 실행) | T-P1-16 |
| 권한 감사 틀(perm-matrix → API · 화면 검사) | T-P1-12 |
| 성능 측정 틀(`e2e/perf/`) | T-P2-104(검색 기준선)에서 시작, 묶음마다 더함 |
| 실제 DBMS 컨테이너 시험(카탈로그 추출 SQL · ALTER 문법) | P5 DB 카탈로그 묶음의 BE 통합 시험 |
| 오프라인 설치 · 복원 리허설 | T-P1-15 · P6 |

## 9. 변경 기록
- 2026-12-01: 처음 작성 — Orca 일괄 구축(P0 → P6)용 시험 층 · 관문 · 단계별 범위 · 데이터 · 실패 처리 · 보고 · DB 카탈로그 기준.
- 2026-12-01 Codex 검토(DOC-01 ~ 19) 반영: 러너 결과 직접 확인 · 필수 사례 목록 · 목업 변경 대조 · 제외 규칙 · 도구 작업 T-P0-01 ~ 03 · T-P1-11a · T-P1-01b · main 관문 DB · 실제 컴파일 · lint · T4 · T5 관문 · 성능 합격값 · 보안 사례 · 운영 검증 · 계정별 기대 · 권한 감사 분모 728 · 78 · S-23 · S-24 · RBAC 35행 · C3 독립 행 · DB 카탈로그 표시 규칙.
- 2026-12-02: §6-1 시험 결과 기록 추가(사람 결정 — 폴더 기록 + Allure 3, 외부 서버 없음) · §8에 T-P0-05.
- 2026-12-06: §2 아래 E2E 일괄 실행(`npm run ci:e2e`, T-P1-01b 병합) 문구 추가.
- 2026-12-10: §6 느린 시험 기본 포함 · 명시적 제외 · 관문 includeSlow 확인 문구(T-P3-020 병합).
