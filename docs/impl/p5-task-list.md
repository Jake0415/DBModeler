# P5 W2(설계 B4) — 작업 나눔 (2026-12-15, D-159로 채택)

> 초안이다. 조정자가 검토 · 수정한 뒤 `docs/impl/01-task-list.md` §5 P5 행을 작업 표로 바꾸고, `docs/impl/trace/assign.json`의 `P5:<묶음>` 이름을 작업 ID로 바꾼다(단계 시작 관문 `trace:check --phase P5 --gate start`).
> 근거: 01-task-list §1(37 · 38줄) · §2(S-21 · S-22, 71 · 72줄) · §5(197 ~ 202줄) · §6 Q-1 · Q-2(217 · 218줄) · 03-test-plan §3(63줄) · §7(135줄 ~) · §8(166줄) · 02-orca-runbook 154줄 · 고객 피드백 계약 [02-db-catalog-plan](../ux/review/customer-feedback-1201/02-db-catalog-plan.md) · [03-c1](../ux/review/customer-feedback-1201/03-c1-contract.md) · [05-c2](../ux/review/customer-feedback-1201/05-c2-contract.md) · 20-priority W2(69 ~ 86줄) · D-158(P4 G6 2회차 마감) · D-156 · D-157 · `trace/requirements.json`(P5 행 175) · `trace/assign.json`(P5 screens 2 · rows 43) · `trace/coverage.md`(run 2026-12-14T17-17-36-942Z, a4a70ce8) · `followups.md`.
> 시작 관문: 이 초안을 만들 때 `trace:check`는 돌리지 않았다(읽기 전용 셈만). coverage.md 기준 P5 175행 중 통과 · 제외 11, 남음 164. 아래 §2-1대로 바꾼 뒤 조정자가 `trace:check --phase P5 --gate start`로 작업 ID 문제 0을 확인한다.
> 셈 기준: followups는 **마지막 두 칸(담당 · 처리 시점, 옛 형식은 처리 시점 · 상태)에 ‘P5’가 있고 닫히지 않은 F- 행**을 셌다 → 57행(높음 8 · 중간 40 · 낮음 9). 여기에 D-158이 ‘이미 후속이 있는 행’으로 그대로 둔 P4 G6 행 · 카탈로그 계약 행 10건(F-036 · F-041 · F-241 · F-1271 · F-1272 · F-1273 · F-1275 · F-1283 일부 · F-1364 · F-1499)을 더해 67건을 배정했다.

---

## 1. 요약

| 항목 | 값 |
|---|---|
| 작업 수 | **37** |
| 역할별 | 계약 5 · BE 8(도구 1 포함) · FE 14 · 공동 편집 2 · UX 3 · QA 3(도구 1 포함) · 역할 시나리오 1 · 권한 감사 1 |
| 묶음 | ⓪ P4 G6 넘어온 실패 · 미완(9) · ① DDL 가져오기 · 영역 이동 · 통합 보기(6) · ② DB 카탈로그 C1 ~ C3(12) · ③ 비교 · 부록(3) · ④ 모델링 완성도 W2(6) · 단계 끝(1) |
| 추적 행 | P5 175행 = 작업에 배정 175(그중 제외 2 — 목업 데모 Q-4: BH-import-005 · BH-db-catalog-013). **미배정 0**. C3 행은 아직 없다 → 201이 만들고 조정자가 `trace:extract` 뒤 208 ~ 210 · 212에 배정 |
| followups | P5 열린 57행 + 이월 10건 = 67건 모두 작업에 배정. **미배정 0**(결정이 먼저 필요한 것은 §4-4) |
| 다음 마이그레이션 번호 | `0041`부터(main 마지막 `0040_p4_203b_my_profile.sql`) — 계약 줄 병합 순서대로 조정자가 배정 |

### 1-1. 계약 줄(공용 패키지 `packages/*` · 마이그레이션 · 잠금 파일 — 하나씩)
`202 DB 카탈로그 C1 · C2(dbcat)` → `001 P4 넘어온 계약 묶음` → `101 DDL 가져오기 · 영역 이동 · 참조 가져오기` → `208 DB 카탈로그 C3` → `402 W2 모델링 완성도 · 비교 · 부록`
- 순서 이유: ① 202가 P5의 가장 긴 줄이다(계약 L4 → BE 203 → 204 → FE 205 → 206 → 207 → 시나리오 212). 새 모듈 `dbcat` · 새 스키마 · S-21 · S-22가 여기 걸려 있어 맨 앞에 둔다. C1 · C2 계약 문서(03-c1 · 05-c2)가 이미 3회 검토를 거쳐 바로 시작할 수 있다 ② 001은 P4 G6에서 넘어온 높음(F-1507 · F-1508 · F-1515 · F-1271 · F-1272)을 푸는 계약 — P5 G6 전에 끝나야 하므로 둘째. 계약이 필요 없는 ⓪ 실패 수정(003 · 004 · 007)은 첫 차례에 바로 돈다 ③ 101의 DDL 파서를 C3(208)가 함께 쓴다(02-db-catalog-plan §8 ‘DDL 파서 공유(RV-R01)’) ④ 208은 201(UX — C3 계약 · 목업 · 동작 목록) · 101 · 202 뒤 ⑤ 402는 401(UX — W2 목업)이 있어야 시작할 수 있어 마지막.
- 마이그레이션이 있는 계약: 202(`dbcat` 스키마 — 원천 · 판(불변) · 판 파일 · 테이블 · 컬럼 · 제약 · `match_runs` · `conform_items`) · 001(계정 중지 사유 · 계정 삭제 표시 · 인증 유형 변경 기록 등 — 필요 시) · 101(가져오기 이력 출처 `ddl` · 영역 이동 기록 — 필요 시) · 208(보관 카탈로그 조회 · 가져오기 기록 — 필요 시) · 402(시스템 컬럼 세트 · 공통 엔터티 라이브러리 · 사용처 — 필요 시). 번호는 병합 순서대로 `0041 ~`.
- 공동 편집 줄(`packages/model-doc` · `apps/collab`): `103`(영역 이동 · 참조 가져오기 · 자동 배치) → `403`(서브타입 칸 · 분류 · 시스템 컬럼 세트). 계약 줄과 겹치지 않게 각각 101 · 402 병합 뒤에 시작.
- 권한표 변경 예상: 208에서 `dbcat.import`(C3 — 02-db-catalog-plan 151줄, 03-c1 §1 ‘쓰는 화면이 생길 때 넣는다’)를 넣으면 PERMS가 바뀐다 → 조정자 결정(D-xxx) + `npm run rbac:matrix` 차이 첨부(§4-4 2).

### 1-2. 병렬 순서 제안(동시 4 ~ 5개, 계약 1 포함)
| 차례 | 계약 줄 | 함께 띄울 작업(파일 안 겹침) | 비고 |
|---|---|---|---|
| **1(P5 시작)** | 202 | 201(UX C3 계약 · 목업) · 003(FE 엑셀 가져오기 회귀 F-1534) · 004(FE 홈 · 자기 승인 · 날짜 경계) · 007(QA 권한 표 · 미완 행) | **첫 병렬 묶음**. 201 · 003 · 004 · 007은 계약 없이 시작. 201은 병합 뒤 조정자 `trace:extract`(C3 행 생김) |
| 2 | 001 | 203(BE C1 — 202 뒤) · 205(FE C1 — 202 뒤, E2E는 203 뒤) · 008(QA 도구 — 시험 위생) · 106(QA 끌려온 행) | |
| 3 | 101 | 002(BE — 001 뒤) · 204(BE C2 — 203 뒤) · 211(BE 도구 — 실제 DBMS 컨테이너, 202 뒤) · 401(UX W2 목업 — 201 뒤) | |
| 4 | 208 | 102(BE — 101 · 002 뒤) · 103(공동 편집 — 101 뒤) · 104(FE DDL 가져오기 — 101 뒤) · 206(FE C2 — 205 · 204 뒤) | |
| 5 | 402 | 005(FE 설정 — 001 · 002 · 004 뒤) · 006(FE 홈 · 감사 — 002 · 004 뒤) · 105(FE 모델 — 102 · 103 뒤) · 209(BE C3 — 208 · 102 · 204 뒤) | |
| 6 | — | 207(FE 카탈로그 연결 화면 — 204 · 005 뒤) · 210(FE C3 — 209 · 206 뒤) · 403(공동 편집 W2 — 402 · 103 뒤) · 404(BE W2 — 402 · 102 뒤) · 009(UX 목업 정정 — 401 뒤) | |
| 7 | — | 301(BE 부록 · 시점 비교 — 402 · 404 뒤) · 405(FE 모델 ① — 403 · 105 뒤) · 303(FE 사전 시점 비교 — 301 뒤) · 212(시나리오 — 207 · 210 뒤) | |
| 8 | — | 302(FE 산출물 부록 — 301 · 207 뒤) · 406(FE 모델 ② — 404 · 405 · 005 뒤) · 951(권한 감사) | → G5 마지막 묶음 · G6 |
- 자리가 비면 같은 역할 다음 작업을 당긴다. 사용량 80%에서 새 배정 중지는 그대로.
- FE는 같은 파일을 만지는 작업을 한 줄로: **설정** 004 → 005 → 207(예약 풀기 부분) → 406(시스템 컬럼 세트 칸) · **홈** 004 → 006 · **모델** 105 → 405 → 406 · **DB 카탈로그** 205 → 206 → 210 · **산출물** 207 → 302 · **엑셀 가져오기** 003 · **DDL 가져오기** 104 · **사전 변경 내역** 303.
- BE `apps/api`: 카탈로그 줄 203 → 204 → 209(새 `dbcat` 모듈), 그 밖 줄 002 → 102 → 404 → 301. 두 줄이 겹치는 곳은 `app.module.ts` 등록 한 줄뿐 — 나중 병합이 맞춘다. `apps/worker`: 002(메일 깨우기 F-1518 · 후보 집계 F-1528) 하나.
- UX 줄(`docs/ux/mockups` · `assets/app.js` 공유): 201 → 401 → 009.

---

## 2. 작업 표

난이도 이유는 L3 이상만. ‘닫는 추적 행’은 `requirements.json` phase P5 행을 이 작업에 배정한 것(대표 · 개수). ⓪의 ‘앞 단계 행 재통과’는 P5 행이 아니라 P5 G6(P1 ~ P5 누적)에서 다시 판정되는 P1 ~ P4 행이다(D-158).

### ⓪ P4 G6 넘어온 실패 · 미완(D-156 · D-157 · D-158 — P5 G6에서 다시 판정)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-001 | P4 넘어온 계약 묶음 — 계정 중지 사유 칸(F-1507) · 설정 화면 계약 없는 행(운영 목표 BH-settings-029 · 역할 변경 요청 띠 121 ~ 123 · 사용 중지 시스템 안내 128 · 결재 담당자 없는 시스템 경고 129 · 계정 삭제 130 · 138 ~ 140 · 삭제된 시스템 꼬리표 149, F-1508) · 사용자 인증 유형 변경(F-1515) · 엑셀 가져오기 applyScope · 올리기 전 기준(baseline) 조회(F-1271 · F-1272) · 124 재현 경로 판단(F-1273) · 위험 조합 역할 부여 사유(F-1496) · 결재 이력 biz 라벨(F-1509 — 결정 뒤) · 감사 목록 act · target 정확 일치 필터(F-1529) · MD-43 문구 함수를 domain으로(F-1530) · 후보 목록 본인 참여(F-1531) · PERMS 참고 문구 · 감리 조회 범위(F-1429) · 최종 승인 끄기 단위(F-1430 — 결정 뒤) · **홈 집계 operation**(BH-home-012 · 021 · 026 · 040 등 ‘API 없는 행’) · 시드: 결재 문서 없는 이전 확정본(F-1275) · 두 번째 관리자 담당 시스템(F-1499) | ⓪ | 계약 | L3 — 여러 영역 계약 · 계정 삭제(데이터를 지움) · 인증 유형(보안) | P4 마감(D-158) | `packages/domain` · `packages/rules`(F-1429 문구만) · `packages/db`(스키마 · 시드) · `packages/api-client/contract/fragments/*`(iam · org · audit · dict-batch · candidates · 홈 집계) | 없음(행은 002 · 003 · 005 · 006) | F-1507 · F-1508 · F-1515 · F-1271 · F-1272 · F-1273 · F-1496 · F-1509 · F-1529 · F-1530 · F-1531 · F-1429 · F-1430 · F-1275(시드 몫) · F-1499(시드 몫) |
| T-P5-002 | P4 넘어온 서버 — 001 계약 구현(계정 중지 사유 · 계정 삭제 · 인증 유형 변경 · 운영 목표 · applyScope · baseline · 감사 필터 · 후보 본인 참여 · 홈 집계) · 메일 깨우기 놓침(F-1518) · 기관명 ‘-’ 공백 정규화(F-1527) · 같은 이름 후보 집계(F-1528) · SSO 회귀 RED 기록(F-1502) · 사업 D-day 서버 날짜 계산 몫(F-1536 — 서버가 UTC로 세면) | ⓪ | BE | L3 — 계정 삭제 · 인증 유형 변경 권한 · 감사 | 001 | `apps/api/src/iam` · `org` · `audit` · `dict` · `dict-batch` · `candidates` · `apps/worker/src/jobs/outbox.ts` · `notify` · `apps/api/test/auth-sso.test.ts` | 없음(앞 단계 행 재통과: BH-excel-import-003 · 052 · BH-settings 계약 행 · BH-home API 행) | F-1507 · F-1508 · F-1515(서버 몫) · F-1271 · F-1272(서버 몫) · F-1518 · F-1527 · F-1528 · F-1529 · F-1531(서버 몫) · F-1502 · F-1536(서버 몫) |
| T-P5-003 | 엑셀 가져오기 회귀 · 남은 행 — `excel-import-p3.spec.ts:284` `#map-ok` 60초 안에 안 보임(BH-excel-import-057 · 095 · 097 ~ 100) 단독 실행 · 관문과 같은 명령 경로로 회귀/부하 가르고 고침 · applyScope · 올리기 전 기준 화면(BH-excel-import-003 · 052 — 002 뒤) · 124(F-1273 판단대로) | ⓪ | FE | L2 | 없음(003 · 052는 002 뒤) | `apps/web/src/pages/excel-import` · `e2e/behaviors/excel-import-p3*.spec.ts` | 없음(앞 단계 행 재통과: BH-excel-import-003 · 052 · 057 · 095 · 097 ~ 100 · 124) | F-1534 · F-1271 · F-1272(화면 몫) · F-1273 |
| T-P5-004 | 홈 · 자기 승인 · 날짜 경계 — 홈 오늘 할 일 행 목록 불일치 · 확인 뒤 ‘확인공백…’ 남음(G6S8 구현과 G6S5 시험 기대 엇갈림 · 공유 관문 DB 자료 섞임 가르기, F-1535) · 사업 목록 D-day KST/UTC 경계(F-1536) · 결재 정책 저장 뒤 ‘마지막 변경’ 빈 값(F-1538) · 시험 시드 순서(F-1510 · F-1513) · 상단 바 기관명을 orgGetInfo로(F-1364 · 태그 없는 시험 p4-107-home 307) | ⓪ | FE | L2 | 없음 | `apps/web/src/pages/home` · `pages/settings`(사업 목록 · 결재 정책) · 셸 `TopBar.tsx` · `e2e/behaviors/p4-107-home` · `p4-g6s5-confirm` · `settings-org` · `e2e/scenarios/s04-self-approval` | 없음(앞 단계 행 재통과: BH-home-009 · 014 ~ 016 · 053 · N-03 · BH-settings-006 · S-04 · R-02) | F-1535 · F-1536(화면 몫) · F-1538 · F-1510 · F-1513 · F-1540(F-1364 몫) · F-1364 |
| T-P5-005 | 설정 남은 fixme 34행 — 001 계약으로 화면 · E2E(계정 중지 사유 BH-settings-118 · 137, 운영 목표 029 · 024 · 039, 역할 변경 요청 띠 121 ~ 123, 128 · 129, 계정 삭제 130 · 138 ~ 140, 149, SSO 계정 Admin 저장 거절 079 등) · 409 뒤 미확인 상태 표시(F-1511) · 늦은 409 감시 해제(F-1520) · MD-41 저장 알림 문구(F-1512) · 감사 대상 계정 ID 단언(F-1505) · 마지막 Admin 분기(F-1506) · BH-settings-047 · 051(§4-4 9 결정대로) | ⓪ | FE | L3 — 계정 삭제 · 인증 유형 · 권한 상태 조합 | 001 · 002 · 004(같은 설정 파일) | `apps/web/src/pages/settings` · `e2e/behaviors/p4-g6s4-settings-*.spec.ts` | 없음(앞 단계 행 재통과: BH-settings 34행 · MS-settings-1) | F-1507 · F-1508 · F-1515(화면 몫) · F-1511 · F-1512 · F-1520 · F-1505 · F-1506 · F-1288 · F-1539(설정 몫) |
| T-P5-006 | 홈 · 감사 API 행 — 홈 ‘API 없는 행’ fixme 14 · 시험 없음 3 · 단위만 1(BH-home-004 ~ 006 · 010 · 012 · 017 ~ 019 · 021 · 022 · 026 · 033 · 038 ~ 040 · 043 · 045 · 046, N-04)을 001 집계로 채움 · 보이는 영역만 준수율 조회 · 동시 요청 제한(F-1525) · 1만 건 상한 불완전 표시(F-1526) · 내 후보 늦게 뜸(F-1531) · 회수 직후 판 검증(F-1532) · 잘못 붙은 태그(F-1533) · SSO 시작 화면 최근 영역(F-1471) · 감사 화면 act · target 필터 사용(F-1529 화면 몫) | ⓪ | FE | L2 | 002 · 004(같은 홈 파일) | `apps/web/src/pages/home` · `pages/audit` · `e2e/behaviors/p4-g6s5-home.spec.ts` | 없음(앞 단계 행 재통과: BH-home 18행 · N-04) | F-1525 · F-1526 · F-1531(화면 몫) · F-1532 · F-1533 · F-1471 · F-1529(화면 몫) · F-1539(홈 몫) |
| T-P5-007 | 권한 표 시험 · 미완 행 — `rbac/p4-matrix.spec.ts:249` 두 번째 관리자 담당 시스템(F-1537 · F-1499) · p4-bypass 정책 복원 중첩 finally(F-1503) · IPv4 고정(F-1504) · R-26 순서 · 가져온 모델 확인(F-1517) · 미완 행 실제 시험으로: N-02 · R-01 · R-09 · R-10 · MS-settings-1 · MD-25 · R-06 · BH-candidates-022 · BH-uploads-029 · BH-std-common-034 · BH-outputs-008(001 시드 뒤) · 제외(사람 결정 대기) 5행 근거 정리(§4-4 7) | ⓪ | QA | L2 | 없음(BH-outputs-008은 001 뒤) | `e2e/rbac` · `e2e/behaviors` · `e2e/scenarios` | 없음(앞 단계 행 재통과: N-05 · N-02 · R-01 · R-06 · R-09 · R-10 · MD-25 · MS-settings-1 등) | F-1537 · F-1499 · F-1540(p4-matrix 몫) · F-1503 · F-1504 · F-1517 · F-1275(시험 몫) · F-1539(권한 · 미완 몫) |
| T-P5-008 | 시험 위생(도구 — 수정 2회까지) — 모의 IdP CA 경로(F-1500) · 다른 드라이브 · UNC 경로 SSO 설정 주입 진단(F-1501) · 재귀 관계선 측정 대기(F-1514) · 마이페이지 최근 영역 저장 대기(F-1516) · 산출물 토스트 전체 비교(F-1519) · states-gen 단언(MS-audit-1 · MS-settings-2 · 7행 값 검증 · 키 중복, F-1521 ~ F-1524) | ⓪ | QA(도구) | L1 | 없음 | `e2e/fixtures/mock-idp.ts` · `scripts/playwright-reporters.mjs` · `scripts/states-gen.mjs` · `scripts/test/states-gen.test.ts` · `e2e/behaviors/model-g6b04` · `p4-204-mypage` · `p4-g6s5-outputs` | 없음 | F-1500 · F-1501 · F-1514 · F-1516 · F-1519 · F-1521 · F-1522 · F-1523 · F-1524 |
| T-P5-009 | 목업 정정 묶음(목업이 틀린 것만 + 변경 기록) — 최종 승인 끄기 단위(F-1430 결정대로) · 확인 요청 메일 화면 링크(F-1432) · 임시 비밀번호 배지(F-1446) · 결재 이력 biz 단계 라벨(F-1509 결정대로) · MD-41 저장 알림 문구(F-1512 목업 몫) | ⓪ | UX | L1 | 401(UX 줄) · §4-4 결정 | `docs/ux/mockups` · `docs/ux/*.md` | 없음 | F-1430 · F-1432 · F-1446 · F-1509 · F-1512(목업 몫) |

### ① DDL 가져오기 · 영역 이동 · 통합 보기 고도화 — SC-36 · RV-R01 · RV-R03 · DG-R02 · 엔터티 영역 이동(D-094 덧붙임 1)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-101 | DDL 가져오기 · 영역 이동 · 참조 가져오기 계약 — **DDL 파서**(Oracle · Tibero · PostgreSQL · MySQL — CREATE TABLE · 제약 · COMMENT · CREATE INDEX, 모르는 문장은 경고 줄, 오류 줄 번호 · 프런트와 서버 같은 코드, C3가 공유) · 리버스 결과 점검(PK 없음 · 타입 없음 · 미매핑 → 표준 맞추기 연결, RV-R03) · `model-imports`에 출처 `ddl`(미리보기 · 가져오기 · 이력 · 직전 시점 · 되돌리기 — 엑셀과 같은 규칙 W-1 · S-20) · 엔터티 다른 영역으로 옮기기 operation(영향 목록 · 대상 영역 작업 중 · 결재 중 · 확정본 불가 · 원본 저장 확인 ERD-06) · 참조 가져오기(같은 시스템 · 확정본 기준 EntityRef) · **마이그레이션 필요 시** | ① | 계약 | L3 — 4개 DBMS 방언 파서 · 두 영역 문서 이동 | 001 | `packages/rules`(DDL 파서 — 설계 01-backend 19줄 ‘DDL 변환’ 옆) · `packages/domain` · `packages/db`(필요 시) · `contract/fragments/model-imports.openapi.json` · `model-work*` | 없음(행은 102 ~ 105) | 없음 |
| T-P5-102 | DDL 가져오기 · 영역 이동 서버 — 파서 호출 · 미리보기 · 가져오기(대상 시스템 상태 W-6 · model.edit 재검사 · 403) · 가져오기 이력 · 되돌리기 · 영역 이동 트랜잭션(양쪽 영역 권한 · 상태 재검사 · 감사) · 참조 가져오기 | ① | BE | L3 — 두 영역 원자성 · 권한 재검사 | 101 · 002 | `apps/api/src/model-imports` · `model-versions` · `catalog`(영역) | 없음(행은 104 · 105) | 없음 |
| T-P5-103 | 공동 편집 — 영역 이동(원본에서 빼고 대상에 넣기 · 이동 중 편집 막기) · 참조 가져오기 편집(ref-refresh) · 자동 배치 결과를 접속 중인 사람에게 같이 반영 · 한 번에 되돌리기(BH-model-105 ‘Ctrl+Z’) | ① | 공동 편집 | L3 — 두 문서 편집 순서 · 되돌리기 | 101 | `packages/model-doc`(edits · ref-refresh · view-ops) · `apps/collab` | 없음(행은 105) | 없음 |
| T-P5-104 | DDL 가져오기 화면(import.html) — 머리 · 배너(모델러 아니면 조회 전용 + 흐리게 + 이유) · DDL 입력 · 실제 .sql 파일 고르기 · 읽기 규칙 · 읽기 미리보기 · 오류 줄 · 가져올 위치(버전 표시 · ‘(편집 불가)’ · ?area= 사전 선택) · 아래 고정 줄 · 완료 화면 · 이력 · 대상 시스템 막음 · fixme 해제(model-g6b01 · req-g6b16-c의 BH-import-001 · 015 · 022) | ① | FE | L2 | 101(E2E는 102 뒤) | `apps/web/src/pages/import`(새) · `screens.ts` · `e2e/behaviors` | SC-36 · RV-R01 · RV-R03 · MS-import-1 · BH-import-001 ~ 028 (32, 그중 제외 1 — BH-import-005) | F-791 |
| T-P5-105 | 모델 — 엔터티 다른 영역으로 옮기기 창(BH-model-419 ~ 425 · 510) · 참조 가져오기(시스템 전체 ERD 카드 · 트리 끌어 놓기 · 트리 메뉴 — BH-model-110 · 111 · 395 ~ 398 · 415, 셸 BH-_shell-103) · 자동 배치 미리보기 · 선택 영역 · 계산 중 취소(DG-R02 · BH-model-105 ~ 107) · model-p3cov NO_REF 7 · NO_MOVE 8 fixme 해제 | ① | FE | L3 — 저장 확인 전 이동 막기 · 두 영역 상태 | 102 · 103 | `apps/web/src/pages/model` · 셸 모델 트리 · `e2e/behaviors/model-p3cov` · `model-tree` | DG-R02 · BH-model-105 ~ 107 · 110 · 111 · 395 ~ 398 · 415 · 419 ~ 425 · 510 (19) | F-1172(P5 몫) · F-1232 · F-1245 · F-1283(BH-_shell-103 몫) |
| T-P5-106 | QA — 다른 화면에서 P5로 끌려온 30행 확인(note ‘단계를 SC-36 · RV-R03 · PH-R05 · LG-R06 · PN-37(P5)에 맞춤’ — 대부분 P2에서 구현됨, 단위만 · 시험 없음 → E2E 태그 · 통과 확인, P5 기능에 기대지 않으면 단계 정정 제안) | ① | QA | L2 | 없음(BH-standardize-050은 207 뒤) | `e2e/behaviors` | BH-_shell-105 · BH-import-excel-002 · 027 · 039 · 049 · 051 ~ 054 · 061 · 064 · 065 · 072 ~ 074 · BH-model-101 · 177 · 186 · 195 · 252 · 314 · 315 · 335 · 411 · 452 · 459 · 460 · BH-standardize-006 · 011 · 050 (30, 이미 통과 8) | 없음 |

### ② DB 카탈로그 C1 ~ C3 — SC-50 · S-21 · S-22 · 새 모듈 `dbcat`
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-201 | **C3 계약 · 목업 상태 · 동작 목록(P5 시작 전 계약 — 독립 행)** — DDL 파일 수집(101 파서 공유) · DB에만 있는 테이블 → 업무 영역 가져오기(RV-R01과 같은 경로) · 삭제한 시스템 카탈로그 보관 화면(Admin · 감리 읽기 전용, F-036) · `dbcat.import` 표시 규칙 안 · C3 시나리오 S-29 초안(허용 · 거부) · 상태를 목업 상태 목록 · `expected-roles.json`에 더하고 기준 스크린샷 다시 만듦 · 추적표에서 C1 ~ C3와 C4 구분(F-041 몫) | ② | UX | L2 | P5 시작 | `docs/ux/review/customer-feedback-1201/12-c3-contract.md`(새) · `docs/ux/mockups/db-catalog.html` · `assets/dbcat.js` · `docs/ux/*.md` · 상태 목록 | 없음(새 C3 행 → 조정자 `trace:extract` 뒤 208 ~ 210 · 212) | F-036(계약 몫) · F-041(추적표 몫) |
| T-P5-202 | **dbcat C1 · C2 계약** — 스키마(원천 · 판 불변 · 판 파일 · 테이블 · 컬럼 · 제약 · `match_runs` · `conform_items`) · `dbcat.openapi.json`(원천 CRUD · 추출 SQL 4종 · 파일 올리기 · 미리보기 · 판 저장 · 수집 이력 · 판 비교 · 테이블/컬럼 조회 · 모델 비교 · 제외 규칙 · ALTER 초안 · 표준 준수 · 결과 CSV · 시스템 홈 요약 · ddl 패널 요약 · 산출물 2종) · 순수 함수(RFC 4180 CSV · 엄격 UTF-8 → CP949 · 종류 판별 · 막음/경고 · `dbcatMatch` · `dbcatAlter` · `dbcatConform` · 타입 정규화) · 상한(100MB 읽기 전 · 50만 행) · CAT-9 코드 예약 해제 막음 · 오류 코드 · **마이그레이션** · 설계 01-backend §3 · §4에 `dbcat` 반영(F-041 — 쓰기 허락 §4-4 5) | ② | 계약 | L4 — 새 모듈 · 큰 파일 · 내려받기 보안(수식 주입) | P5 시작 | `packages/domain`(dbcat) · `packages/rules`(PERMS 변경 없음 — 이미 dbcat.view · collect · source) · `packages/db` · `contract/fragments/dbcat.openapi.json`(새) · `docs/arch/01-backend-architecture-v1.md` §3 · §4(허락 시) | 없음(행은 203 ~ 207) | F-041(계약 몫) |
| T-P5-203 | dbcat C1 서버 — 원천(Admin · 시스템 · 환경 · 스키마 규칙 DBMS별 · 수집 중지) · 추출 SQL 4종 내려받기 · 파일 올리기(CSV · xlsx — §4-4 6) · 읽기 · 검증 · 미리보기(원천 · 스키마 묶음 바뀌면 저장 막음) · 판 저장(불변 · 감사 실패 되돌림) · 수집 이력 · 판 비교 · 조회 · 시스템 상태(R-14 · SYS_REDIRECT) 쓰기 막음 · 권한(view 범위 · collect CAT-10 · source) 가드 + 서비스 재검사 | ② | BE | L3 — 100MB · 50만 행 스트리밍 · 권한 재검사 | 202 | `apps/api/src/dbcat`(새) · `catalog`(CAT-9 예약 해제) | 없음(행은 205 · 207) | 없음 |
| T-P5-204 | dbcat C2 서버 — 모델 비교(확정본 · 작업본, 열람 제한 영역은 확정본 · 영역 미배정 · 두 영역 같은 테이블) · 제외 규칙 저장(Admin · 감사) · ALTER 초안(DBMS별 · DROP은 주석) · 표준 준수(전체 사전 · 그중 공통) · 결과 CSV(BOM · 수식 주입 무력화) · 실행 단위 기록 · 시스템 홈 · ddl 패널 요약 · 산출물 2종 | ② | BE | L3 — 비교 규칙 · 열람 범위 | 203 | `apps/api/src/dbcat` · `outputs` | 없음(행은 206 · 207) | 없음 |
| T-P5-205 | DB 카탈로그 화면 C1 — 머리 · 원천 고르기 · 탭 · 원천 없음 · 수집 탭(추출 SQL · 파일 고르기 · 미리보기 · 판 저장) · 수집 이력 · 테이블/컬럼 · 원천 관리 패널 · 권한 표시(view 없음 = ‘볼 권한 없음’, collect 없음 = 흐리게 + 이유, source 없음 = 숨김) · 목록 표준 · 역할별 화면 · 흐름 편의 · 배치 | ② | FE | L3 — 파일 읽기 경계 · 권한 · 시스템 상태 조합 | 202(E2E는 203 뒤) | `apps/web/src/pages/db-catalog`(새) · `e2e/behaviors` · 상태(MS-db-catalog) | SC-50 · BH-db-catalog-001 ~ 042 · MS-db-catalog-1 ~ 6 (49, 그중 제외 1 — BH-db-catalog-013) | F-037 · F-038 · F-039 · F-040 · F-042 · F-241 |
| T-P5-206 | DB 카탈로그 화면 C2 — 탭 ④ 모델 비교(판 · 기준 · 일치율 · 영역별 표 · 결과 · ALTER 초안 내려받기) · 탭 ⑤ 표준 준수(두 숫자 · 필터 칩 · 결과 표) · 원천 관리 제외 규칙 칸 · 주소 상태 basis · mf · cf | ② | FE | L2 | 205(같은 화면) · 204 | `apps/web/src/pages/db-catalog` | BH-db-catalog-043 ~ 055 · MS-db-catalog-7 ~ 9 (16) | F-043 |
| T-P5-207 | 카탈로그 연결 화면 — 시스템 홈 ‘DB 카탈로그’ 버튼 · 요약 칸(수집일 · 일치율 · 준수율 · ‘수집 n일 지남’) · ddl.html ‘DBMS 비교’ 패널을 판 기준으로(PN-37) · 출력 전 점검 배너 · 패널(끌려온 BH-ddl-018 · 019) · 산출물 카탈로그 카드 2종 · 설정 › 시스템 [예약 풀기] 막음(CAT-9) | ② | FE | L2 | 204 · 005(설정 파일) | `apps/web/src/pages/system` · `ddl` · `outputs` · `settings`(SysTab 예약 풀기) | PN-37 · BH-ddl-018 · 019 · 028 ~ 031 · BH-outputs-033 · BH-settings-154 · BH-system-074 · 075 (11) | 없음 |
| T-P5-208 | C3 계약 — 201 계약대로: DDL 파일 수집(101 파서) · DB에만 있는 테이블 → 업무 영역 가져오기 operation(model-imports 경로 재사용) · 보관 카탈로그 조회(삭제한 시스템 — Admin · 감리) · `dbcat.import` 권한(조정자 결정 → PERMS · `rbac:matrix`) · 마이그레이션 필요 시 | ② | 계약 | L3 — 권한표 변경 · 삭제한 시스템 열람 범위 | 201 · 101 · 202 | `packages/rules`(PERMS — 결정 뒤) · `packages/domain` · `packages/db` · `contract/fragments/dbcat.openapi.json` | BH-db-catalog-059 · 062(단위 — DDL 판 변환 · 막는 문제 규칙, 2) — 201 병합 뒤 배정(D-159 ①) | F-036(계약 몫) |
| T-P5-209 | dbcat C3 서버 — DDL 파일 판 · DB에만 있는 테이블 가져오기(대상 영역 작업 중 · model.edit + dbcat.import 재검사 · 감사) · 보관 카탈로그 조회 | ② | BE | L3 — 다른 모듈(model-imports)로 쓰기 · 열람 범위 | 208 · 102 · 204 | `apps/api/src/dbcat` · `model-imports` | 없음(C3 행은 210) | 없음 |
| T-P5-210 | DB 카탈로그 화면 C3 — DDL 파일 수집 · DB에만 있는 테이블 → 영역 가져오기 창 · 삭제한 시스템 카탈로그 보관 화면 · 권한 표시 | ② | FE | L2 | 209 · 206(같은 화면) | `apps/web/src/pages/db-catalog` | RV-R05 (1) + C3 행 BH-db-catalog-056 · 058 · 060 · 061 · 063 ~ 072 · MS-db-catalog-10 ~ 14 (19, 서버 몫은 209가 API · 통합 시험으로) — 201 병합 뒤 배정(D-159 ①). BH-db-catalog-057(예시 DDL)은 제외 | F-036(화면 몫) |
| T-P5-211 | 실제 DBMS 컨테이너 시험(도구 — 수정 2회까지) — 추출 SQL 4종을 Oracle Free · PostgreSQL · MySQL 컨테이너(Testcontainers)에서 실행(조회 전용 계정 · 출력 열 = 형식 v1 · 구체화 뷰 · 파티션 자식 · 음수 소수 자릿수 · 같은 이름 FK) · ALTER 초안 문법 실행 · CSV 표본 파일(정상 · 깨진 따옴표 · 칸 수 다름 · 중복 머리 · CP949 · 50만 컬럼) · T11 카탈로그 시간 측정. **Tibero 표본은 고객 파일 → 자리만** | ② | BE(도구) | L2 | 202(203 · 204 병합 뒤 실행) | `apps/api/test/dbcat-dbms*.test.ts`(통합) · `e2e/fixtures/dbcat` | 없음(03-test-plan §7 추출 SQL · ALTER 칸) | 없음 |
| T-P5-212 | 역할 시나리오 S-21(원천 등록 → 추출 SQL → CSV 3개 → 미리보기 → 판 저장 → 판 비교 → 모델 비교 → ALTER · CSV → 표준 준수 → 시스템 홈 · ddl 패널 · 산출물 카드 숫자 같음 / 거부: 깨진 CSV · 같은 키 다른 내용 · 원천 바뀜) · S-22(tview · taud · tda2 · tadm · tmod 권한 · 상태) · S-29(C3 — 201 초안) | ② | 역할 시나리오 | L2 | 207 · 210 | `e2e/scenarios` | S-21 · S-22 (2) + S-29(새) | 없음 |

### ③ 비교 · 부록 — PN-37(→ ② 207) · SC-16 시점 비교 · SC-38 W2 부록(OUT-R05)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-301 | 산출물 부록 · 사전 시점 비교 서버 — 산출물 부록(준수율 · 미매핑 목록, OUT-R05) · 같은 결과 옵션 중복 제거 주석(OUT-R03) · 사전 변경 내역 기준 시각 비교(SC-16 W2) — 402 계약대로 | ③ | BE | L2 | 402 · 404 | `apps/api/src/outputs` · `dict`(변경 내역) | 없음(행은 302 · 303) | 없음 |
| T-P5-302 | 산출물 부록 화면 — 부록 선택 · 미리보기 · 준수검사 결과 미리보기 머리(BH-outputs-013 — 모델 화면과 같은 공식) · 옵션 중복 제거 표시 | ③ | FE | L2 | 301 · 207(같은 산출물 파일) | `apps/web/src/pages/outputs` | OUT-R03 · OUT-R05 · BH-outputs-013 (3) | 없음 |
| T-P5-303 | 사전 변경 내역 시점 비교 — 진입점 · 두 시점 고르기 · 결과(401 목업대로). 범위 축소 결정이면 BH-dict-history-013(자리 버튼 안 보임) 단언만 | ③ | FE | L2 | 301 · 401 | `apps/web/src/pages/dict-history` | BH-dict-history-013 (1) + 401이 만든 행 | 없음 |

### ④ 모델링 완성도(W2) — LG-R06 · LG-R08 · LG-R09 · PH-R05 · RP-R03 · 목업 자리표시(F-38)
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-401 | W2 목업(목업에 없는 것만 + 변경 기록) — 서브타입 분할 미리보기 · 물리 변환 전략(BH-model-298 ‘(목업)’) · 엔터티 분류 K/M/A · 단계 · 유형 · 시스템 컬럼 세트 편집(settings.html 119 ‘(목업)’ — 유형별 적용 결정 §4-4 8) · 공통 엔터티 라이브러리 + 사용처 · 변경 알림 · [+ UK] 묶기 · 보안 ‘변경’ 사유 · 논리 변경 대기 [미리보기 · 반영](BH-model-136 · 294 · 296) · 산출물 부록 · 옵션 중복 제거 · 사전 시점 비교 진입점 → 조정자 `trace:extract` | ④ | UX | L2 | 201(UX 줄) | `docs/ux/mockups/model.html` · `settings.html` · `outputs.html` · `dict-history.html` · `assets/app.js` · `docs/ux/*.md` | 없음(새 행 → 303 · 405 · 406) | 없음 |
| T-P5-402 | W2 · 비교 · 부록 계약 — 서브타입(구분 속성 · 배타/포함 · 물리 변환 전략) · 엔터티 분류 · 시스템 컬럼 세트(사전 용어 · 적용 규칙) · 공통 엔터티 라이브러리(등록 · 사용처 · 변경 알림 토픽) · 키 이름 명명(LG-R05 명명 몫 — §4-4 10) · UK · 보안 직접 지정 사유 · 논리 변경 대기 반영 · 산출물 부록 · 옵션 중복 제거 · 사전 시점 비교 operation · **마이그레이션 필요 시** | ④ | 계약 | L3 — 모델 문서 칸 · 알림 · 여러 화면 | 401 · 208 | `packages/domain` · `packages/rules`(판정 · 명명) · `packages/db` · `contract/fragments/model-*` · `outputs` · `dict-changes` · `notify` | 없음(행은 403 ~ 406 · 301 ~ 303) | 없음 |
| T-P5-403 | 공동 편집 — model-doc 서브타입 칸(구분 속성 · 하위 목록) · 엔터티 분류 칸 · 시스템 컬럼 세트 적용 · 라이브러리 참조 갱신 · 검증 · 스냅샷 반영 | ④ | 공동 편집 | L3 — 모델 문서 스키마 변경(옛 문서 호환) | 402 · 103 | `packages/model-doc`(schema · validate · edits · ref-refresh) · `apps/collab` | 없음(행은 405 · 406) | F-1232 · F-1245(model-doc 몫) |
| T-P5-404 | W2 서버 — 시스템 컬럼 세트 설정 API(settings 권한) · 공통 엔터티 라이브러리(등록 · 사용처 · 변경 알림 → notify) · 논리 변경 대기 반영 · 보안 직접 지정 감사 | ④ | BE | L3 — 라이브러리 변경 알림 범위 · 권한 | 402 · 102 | `apps/api/src/catalog` · `model-versions` · `notify` · `rules-policy` | 없음(행은 406) | 없음 |
| T-P5-405 | 모델 ① — 서브타입(캔버스 표시 · 엔터티 탭 · 분할 미리보기 · 모델 트리 서브타입 묶음 BH-_shell-089) · 엔터티 분류 · M:N 해소 미리보기 확인(LG-R06 — P2 구현분 재확인 · 이름 제안) | ④ | FE | L3 — 서브타입 물리 변환 미리보기 | 403 · 105(같은 모델 파일) | `apps/web/src/pages/model` · 셸 모델 트리 | LG-R06 · LG-R08 · LG-R09 · BH-model-179 · 297 · 298 (6) + 401이 만든 행 | F-1232 · F-1245 · F-1283(BH-_shell-089 몫) |
| T-P5-406 | 모델 ② · 설정 — 시스템 컬럼 세트(PH-R05 — 설정 칸 · 물리 보기 적용) · 공통 엔터티 라이브러리(RP-R03) · [+ UK] · 보안 ‘변경’ · 논리 변경 대기 [미리보기 · 반영] | ④ | FE | L3 — 라이브러리 사용처 · 알림 · 설정 연동 | 404 · 405 · 005(설정 파일) | `apps/web/src/pages/model` · `pages/settings`(SysTab 시스템 컬럼) | PH-R05 · RP-R03 · BH-model-136 · 294 · 296 (5) + 401이 만든 행 | 없음 |

### 단계 끝
| 작업 ID | 제목 | 묶음 | 역할 | 난이도 | 선행 | 주요 파일 · 경로 | 닫는 추적 행 | 넣은 followups |
|---|---|---|---|---|---|---|---|---|
| T-P5-951 | P5 권한 감사 — dbcat.view(조회 범위 · 없음 = 화면 대신 안내 + API 403) · collect(Admin · 담당 DA · 담당 모델러, CAT-10 — 흐리게 + 이유 · API 403) · source(Admin — 숨김) · 시스템 상태(R-14) 쓰기 막음 · CAT-9 · dbcat.import(C3) · 보관 카탈로그(Admin · 감리) · DDL 가져오기 model.edit · 대상 시스템 · 영역 이동(양쪽 영역 · 결재 중 · 확정본) · 참조(같은 시스템) · 시스템 컬럼 세트 settings · 라이브러리 · 계정 삭제 · 인증 유형 변경 · 위험 조합 사유(F-1496) + 앞 단계 권한 회귀 | 단계 끝 | 권한 감사 | L2 | 각 묶음 병합 | `e2e/rbac` | 없음(권한 행은 각 작업 · 앞 단계 R-행 재판정) | F-1496(감사 몫) |

### 2-1. assign.json 묶음 이름 → 작업 ID 바꾸기(조정자, 단계 시작)
| assign.json `P5:` 이름 | 작업 ID |
|---|---|
| screens `import.html`(P5:DDL 가져오기) | 104 |
| screens `db-catalog.html`(P5:DB 카탈로그) | 205 · 206(행별: BH-db-catalog-043 ~ 055 · MS-db-catalog-7 ~ 9 → 206, 그 밖 → 205) |
| rows P5:DDL 가져오기(RV-R01 · RV-R03 · SC-36 · BH-import-006) | 104 |
| rows P5:DDL 가져오기 · 영역 이동 · 통합 보기 고도화(DG-R02 · BH-model-419 ~ 425 · 510) | 105 |
| rows P5:모델링 완성도(W2) 16 | BH-model-110 · 111 · 395 ~ 398 · 415 → 105 · LG-R06 · LG-R08 · LG-R09 · BH-model-298 → 405 · PH-R05 · RP-R03 · BH-model-136 · 294 · 296 → 406 |
| rows P5:비교 · 부록(OUT-R03 · OUT-R05 · PN-37) | OUT-R03 · OUT-R05 → 302 · PN-37 → 207 |
| rows P5:DB 카탈로그 11 | RV-R05 → 210 · S-21 · S-22 → 212 · BH-system-074 · 075 · BH-outputs-033 · BH-settings-154 · BH-ddl-028 ~ 031 → 207 |
| 행별 추가(끌려온 38행 · W2 note 행 — assign.json에 행이 없어 참조 번호로 P5가 된 것) | BH-model-105 ~ 107 → 105 · BH-model-179 · 297 → 405 · BH-ddl-018 · 019 → 207 · BH-outputs-013 → 302 · BH-dict-history-013 → 303 · 나머지 30행 → 106 |
- 행별 배정은 이 문서를 만들 때 쓴 셈 스크립트 기준(카탈로그는 번호 043부터 C2, 모델은 위 목록, 끌려온 행은 note ‘단계를 …(P5)에 맞춤’).
- 제외(exempt) 2행(BH-import-005 · BH-db-catalog-013, 근거 Q-4 목업 데모)은 그대로 둔다.
- C3 행은 201 병합 · `trace:extract` 뒤 새로 생긴다 — 그때 208 · 209 · 210 · 212로 행별 배정하고 RV-R05 한 행으로 닫지 않는다(03-test-plan 63줄).

---

## 3. 배정 안 된 것 · 조정자 몫

### 3-1. 추적 행
- **0행.** P5 175행 모두 위 작업에 배정(175, 그중 제외 2). 셈: 205 49 · 104 32 · 106 30 · 105 19 · 206 16 · 207 11 · 405 6 · 406 5 · 302 3 · 212 2 · 210 1 · 303 1.
- 이미 통과 · 제외 11행: BH-_shell-105 · BH-import-excel-049 · 052 · 061 · 073 · 074 · BH-model-296 · 411 · BH-standardize-006 · 제외 2. 남은 164행이 P5 G6 판정 대상.
- C3 행 · W2 목업 행(201 · 401 뒤 생김)은 생기는 대로 이 표에 더한다.
- **W2 목업 행(401 병합 4552115c 뒤, 2026-12-15 조정자 배정)** — assign.json은 묶음 이름(P5:모델링 완성도(W2) · P5:비교 · 부록)으로 남고, 작업 칸은 아래로 나눈다.
  - T-P5-405: BH-model-539 ~ 543(엔터티 분류 · 단계 · 유형) · 544 ~ 547(서브타입 물리 변환 창) — 9행.
  - T-P5-406: BH-model-548 ~ 552(공통 엔터티 라이브러리) · 553 · 554(UK 묶기) · 555 ~ 558(보안 직접 지정) · 559 · 560(반영 미리보기) · 561(시스템 컬럼 표시) · 562(W2 창 공통 — 405도 자기 창에서 확인) · BH-settings-051 · 159 ~ 162(시스템 컬럼 세트) — 20행.
  - T-P5-303: BH-dict-history-023 ~ 027(기준 시각 비교 창) — 5행(+ 013).
  - T-P5-302: BH-outputs-034 ~ 038(산출물 부록) — 5행(+ 013).
  - 이미 배정된 고쳐 쓴 행(BH-model-136 · 294 · 296 · 298 · BH-dict-history-013)은 기존 칸 그대로.

### 3-2. followups
- **0건 미배정.** P5 열린 57행 + 이월 10건 모두 위 작업의 ‘넣은 followups’에 있다.
- 조정자 결정이 먼저 필요한 것: F-1430(최종 승인 끄기 단위) · F-1509(결재 이력 라벨) · F-1273(124 재현 경로) · F-1288(BH-settings-047 제외 근거) · F-036 · F-041(카탈로그 설계 반영 · C3 범위) — §4-4.
- P5 G6 판정 대상 높음: F-1507 · F-1508 · F-1515 · F-1534 · F-1535 · F-1536 · F-1537 · F-1538 + 이월 F-1271 · F-1272 · F-1275 · F-1283(BH-_shell-089 · 103 몫).
- **정리 필요(배정 아님)**: 처리 시점이 ‘P4’ · ‘P4 G6’인데 표에 닫음 표시가 없는 행이 219건이다(새 형식 행은 상태 칸이 없다). 그중 `[속도]` 높음 20건(F-1260 · 1262 · 1263 · 1269 · 1271 · 1272 · 1274 · 1275 · 1278 ~ 1283 · 1296 · 1390 · 1492 · 1493 · 1497 · 1498). P5 G6 ‘높음 이상 [속도] 열림 0’ 판정 전에 조정자가 P4 G6 2회차 결과(D-158)로 닫음 · 이월을 표시해야 한다. 이월이 확실한 것(F-1271 · 1272 · 1273 · 1275 · 1283 일부 · 1499)은 이 문서에서 배정했다.

### 3-3. P5 G6에서 다시 판정될 앞 단계 행(D-158 — 지금 단계 행의 건너뜀 · fixme는 G6 실패)
- 실패 16: BH-excel-import-057 · 095 · 097 ~ 100(003) · BH-home-009 · 014 · 015 · 016 · 053(004) · N-03 · BH-settings-006(004) · S-04 · R-02(004) · N-05(007).
- 건너뜀 · fixme 59: BH-settings 34(005) · BH-home 14 · N-04(006) · N-02 · R-01 · R-09 · R-10 · MS-settings-1 · MD-25 · R-06(007) · BH-_shell-089(405) · 103(105) · BH-outputs-008(001 시드 → 007).
- 단위만 5: BH-excel-import-003 · 052(003) · BH-home-040(006) · BH-candidates-022 · BH-uploads-029(007).
- 시험 없음 5: BH-excel-import-124(003) · BH-home-012 · 021 · 026(006) · BH-std-common-034(007).
- 제외(사람 결정 대기) 5: BH-_shell-110 · BH-term-wizard-057 · BH-dict-grid-058 · BH-standardize-035 · 058 → 조정자 결정(§4-4 7).
- 태그 없는 시험 2: p4-107-home 307 [F-1364](004) · p4-matrix 249(007).
→ 각 지시서에 ‘fixme 해제 + 단언 약화 금지’를 적는다.

---

## 4. P5 끝 관문 확인 항목 · 위험

### 4-1. G5(묶음 끝 — 묶음마다, 실행 최대 2회)
- 반론 리뷰(읽기 전용) 치명 · 높음 0 · 그 묶음 followups 정리.
- 처리 시점이 그 묶음인 `[속도]` 항목: 닫음 · 시험 추가(이름에 F-번호) · 결정 기록 중 하나.
- ⓪ 묶음 끝에서 §3-3 행을 먼저 확인(P5 G6 전에 줄여 둔다).

### 4-2. G6(P5 끝 — 깨끗한 main, 최대 2회)
- `trace:check --phase P5 --gate end`: P1 ~ P5 행 모두 통과 또는 제외(누적 — §3-3 앞 단계 행 포함, C3 · W2 새 행 포함).
- 01-task-list 202줄: fixme가 실제 시험으로 바뀌었는지(model-p3cov NO_REF · NO_MOVE · DDL 가져오기 fixme · 셸 089 · 103) · 20 W2 행(LG-R06 · R08 · R09 · PH-R05 · OUT-R03 · R05 · DG-R02 · RV-R01 · R03 · RP-R03) · 시나리오 S-21 · S-22 · S-29.
- **높음 이상 `[속도]` 열림 0**: §3-2 높음 목록 + P4 처리 시점 정리 결과.
- 권한표: 208에서 `dbcat.import`를 넣으면 결정 기록 + `npm run rbac:matrix` 차이 첨부 · 951 감사 통과. 그 밖에는 변경 예상 없음(dbcat.view · collect · source 이미 있음).
- 실제 DBMS 시험(211): 추출 SQL · ALTER 문법이 Oracle Free · PostgreSQL · MySQL에서 실행됨. T11 카탈로그 50만 컬럼 · 100MB 시간 기록(03-test-plan 77줄).
- 설치 묶음 시험(release-bundle): 의존성이 늘면(202의 xlsx · zip 읽기, 101 파서 라이브러리) 그 작업 G1과 G6에서. 늘지 않으면 G6에서만.
- 단계 끝 요약에 `[속도]` 항목 수(닫음 · 시험 추가 · 넘김 · 열림).

### 4-3. 위험
| 위험 | 내용 | 대응 |
|---|---|---|
| 카탈로그 큰 파일 | 100MB · 50만 컬럼 행을 api가 한 번에 읽으면 메모리 · 시간 초과 | 202에서 스트리밍 읽기 · 읽기 전 크기 검사를 계약으로, 203 통합 시험 + 211 T11 측정. 느리면 worker로 넘기는 결정(D-xxx) |
| 내려받기 보안 | 결과 CSV · ALTER 초안에 DB 이름 · 코멘트가 그대로 들어감 — 수식 주입 · 줄바꿈 | 202 순수 함수 하나로 무력화(= + - @ 탭 CR), 204 · 951에서 시험 |
| 실제 DBMS 시험 비용 | Oracle Free 이미지가 크고 시작이 느림 — G1마다 돌면 시간 초과 | 211을 도구 작업으로 분리, G1은 PostgreSQL만 · Oracle · MySQL은 211 G1과 G6에서 |
| 계약 줄 5개 직렬 | 202 → 001 → 101 → 208 → 402 — 하나가 늦으면 C3 · W2가 밀림 | 201 · 401(UX)을 앞 차례에 둬 계약 입력을 미리 준비. 402가 늦으면 RP-R03 · 시점 비교를 범위 축소 후보로(§4-4 8 · 11) |
| 두 영역 이동 원자성 | 엔터티 영역 이동이 원본 · 대상 두 모델 문서와 서버 기록을 함께 바꿈 — 중간 실패 시 엔터티가 둘 또는 0 | 101 operation을 한 트랜잭션 + 재실행 안전(멱등 키), 103에서 편집 순서 · 되돌리기, 105 E2E에 연결 끊김(BH-model-510) |
| model-doc 스키마 변경 | 서브타입 · 분류 칸 추가 → 옛 문서 · 스냅샷 · 확정본 호환 | 403에서 옛 문서 읽기 시험 · 스냅샷 재생 시험, 402와 403을 한 줄로 |
| 목업 없는 W2 기능 | 라이브러리 · 분류 · 부록 · 시점 비교는 목업 화면이 없음(자리표시만, mockup-findings F-38) | 401을 둘째 UX 차례로 · 조정자 `trace:extract` 뒤 행 배정. 안 되면 범위 축소 결정 |
| 끌려온 행 · 화면 기본 단계 | 38행이 참조 번호로 P5가 됨(대부분 P2 구현) | 106이 시작 때 통과 · 태그만 확인, P5 기능에 기대지 않으면 단계 정정 제안 |
| P4 넘어온 실패 원인 미상 | F-1534(회귀 또는 부하) · F-1535(공유 관문 DB 자료 섞임) | 003 · 004를 첫 차례에, 관문과 같은 명령 경로 · 단독 실행 둘 다로 재현 |
| 마이그레이션 번호 · journal 충돌 | 계약 5개 모두 마이그레이션 가능 | 병합 순서대로 조정자가 번호 배정(0041 ~) |

### 4-4. 확인 필요(추측하지 않음 — 조정자가 추천안으로 결정)
1. **C3 계약이 아직 없다** — 01-task-list 198줄 ‘P5 시작 전 계약 · 목업 상태 · 동작 목록을 만들어 독립 행으로’, 03-test-plan 63줄, 02-orca-runbook 154줄 ‘P5 시작 전: DB 카탈로그 C3 계약’. 고객 피드백 폴더에 C3 문서 없음(02-db-catalog-plan 162줄에 범위 한 줄만).
   - **추천**: 201(UX)을 P5 첫 차례에 띄워 계약 · 목업 · 동작 목록 · S-29를 만들고, 그 병합 · `trace:extract` 뒤 C3 행을 208 ~ 210 · 212에 배정(RV-R05 한 행으로 닫지 않음).
2. **`dbcat.import` 권한을 넣을지** — 02-db-catalog-plan 151줄 ‘업무 영역 편집 권한이 있는 사람(모델러 · 업무 담당자)’, 03-c1 §1 ‘dbcat.import(C3)는 쓰는 화면이 생길 때 넣는다(승인 범위 안)’. 지금 PERMS(`packages/rules/src/perms.ts` 27 · 43 ~ 45줄)에는 view · collect · source만 있다.
   - **추천**: 승인된 계획대로 208에서 `dbcat.import`를 추가(역할 = 대상 영역 `model.edit` 보유 역할, scope sys) + 서버는 model.edit(대상 영역 작업 중)도 함께 재검사. 권한표 변경이므로 D-xxx + `rbac:matrix` 차이 첨부.
3. **DDL 파서 위치 · 의존성** — 설계 01-backend 19줄(`packages/rules` — DDL 변환) · 103줄(`modeling` — DDL 가져오기) · 20-priority RV-R01 ‘서버 파서’. 라이브러리(예: SQL 파서 패키지)를 쓰면 잠금 파일 · 설치 묶음이 바뀐다.
   - **추천**: 의존성 없이 `packages/rules`에 자체 파서(CREATE TABLE · 제약 · COMMENT · CREATE INDEX만, 나머지는 경고 줄) — 프런트 · 서버 같은 코드, C3 공유, release-bundle 영향 없음.
4. **DDL 가져오기 목업과 제품 차이** — BH-import-005(예시 DDL 미리 채우기)는 목업 데모로 제외(Q-4), BH-import-006 note ‘구현 = 실제 .sql 파일 고르기 · 읽기’.
   - **추천**: 제품은 빈 입력 + 파일 고르기 · 붙여넣기. 제외 유지.
5. **`dbcat` 모듈이 백엔드 설계에 없다(F-041)** — `docs/arch/01-backend-architecture-v1.md`에 dbcat 언급 0건, 02-db-catalog-plan §8 ‘설계 문서(백엔드 §3 · §4.2에 dbcat)’. docs/arch 쓰기 담당이 정해져 있지 않다.
   - **추천**: 202(계약 담당)에게 §3 · §4에 dbcat 절을 쓰도록 허락(P4 T-P4-001이 05-api-contract.md를 쓴 선례). 결정 기록 한 줄.
6. **수집 파일 형식 범위** — 03-c1 §3 52줄 ‘엑셀(.xlsx) · zip은 실제 제품에서 받는다(CAT-1)’. xlsx는 exceljs가 `apps/worker`에만 있고, zip은 새 의존성이 필요하다.
   - **추천**: P5는 CSV + xlsx(exceljs를 api에도 — 202에서 의존성 추가 시 release-bundle 시험), zip은 P6로 미룸(속도 규칙 3) + followups.
7. **제외(사람 결정 대기) 5행** — coverage.md(P2 · P3): BH-_shell-110 · BH-dict-grid-058 · BH-standardize-035 · 058(D-114 구조 차이) · BH-term-wizard-057(D-121 권한표상 생기지 않는 상황). P5 G6에서 ‘사람 결정 대기’로 다시 걸린다.
   - **추천**: 위임 모드로 조정자가 제외 확정(D-xxx, 근거 D-114 · D-121) — 007이 근거 · 단위 시험 위치만 정리.
8. **시스템 컬럼 세트 적용 단위** — 20-priority 79줄 PH-R05 ‘테이블 유형별 자동 적용’ vs 목업 settings.html 111줄 ‘모든 시스템 공통 · 표준 용어로만’(119줄 추가 버튼은 ‘(목업)’ 토스트).
   - **추천**: 목업(사양) 기준 ‘기관 공통 세트 하나’로 구현하고 유형별 적용은 401에서 ‘제외할 테이블 유형’ 한 칸으로만 보완. 더 넓은 유형별 세트는 followups.
9. **BH-settings-047 · 051 fixme(F-1288)** — T-P4-010 리뷰가 ‘P6 제외 근거’ 다시 판정을 요구(24-settings-layout-guide §11 · 25-correction-flows). D-158에서 건너뜀으로 남음.
   - **추천**: 047(명명 템플릿 편집 · 영향 미리보기)은 이미 있는 naming-preview API(`catalog.openapi.json`)로 005에서 구현, 051은 목업 ‘(목업)’ 범위면 제외(D-xxx).
10. **01-task-list 200줄 W2 목록과 추적표 차이** — ‘키 이름 명명 템플릿(LG-R05 중 명명)’ · ‘표준대상 · 정보보호(LG-R10)’가 P5 목록에 있으나 LG-R05는 P2(T-P2-406) · LG-R10은 W1로 올려 P3(20-priority 124줄)에 있고 P5 행이 없다.
    - **추천**: LG-R10은 P5에서 뺌(목록 문구만 조정자가 정정). LG-R05 명명은 402에서 이미 있는 명명 템플릿으로 키 이름이 되는지만 확인하고, 안 되면 406에 행을 더한다.
11. **사전 시점 비교(SC-16 W2)의 행** — SC-16은 P2 행(통과), P5에는 BH-dict-history-013(‘[기준 시각 비교 (W2)] 자리 버튼이 보이지 않는다’)만 있고 목업에 시점 비교 화면이 없다.
    - **추천**: 401이 진입점 · 화면을 목업에 넣고 행을 만들면 303이 구현. 402 · 401이 늦으면 범위 축소(BH-dict-history-013 ‘안 보임’ 단언만 통과시키고 시점 비교는 followups).
12. **끌려온 38행** — note ‘단계를 SC-36 · RV-R03 · PH-R05 · LG-R06 · LG-R08 · DG-R02 · PN-37 · OUT-R05(P5)에 맞춤’, 대부분 P2 구현(예: M:N 해소 BH-model-314 · 315).
    - **추천**: P5에 두고 106이 E2E 태그 · 통과 확인(P4 109와 같은 처리). P5 기능에 기대는 것(179 · 297 서브타입 · 105 ~ 107 자동 배치 · ddl-018 · 019 · outputs-013)만 해당 FE 작업으로.
13. **F-1430 최종 승인 끄기 단위** — 목업은 업무 영역별, 계약은 시스템별(F-1430).
    - **추천**: 계약(시스템별) 유지 — 결재 정책이 시스템 단위로 저장 · 감사되고 두 사람 확인(R-01)도 그 단위. 009가 목업을 시스템별로 정정.
14. **F-1509 결재 이력 biz 단계 라벨** — domain `apprActLabel` ‘업무 검토 승인’ vs 목업 STEP_ROLE.biz ‘업무 담당자’ + ‘승인’.
    - **추천**: 목업(사양) 기준으로 domain 라벨을 맞춤(001) — 목업 수정 없음.
15. **F-1273 BH-excel-import-124 재현 경로 없음**(D-156 ②).
    - **추천**: 001에서 제품에서 그 상태가 생길 수 있는지 판정 → 생길 수 없으면 제외(D-xxx), 생기면 시험용 시드.
16. **실제 DBMS 시험 쓰기 위치** — 03-test-plan 166줄 ‘P5 DB 카탈로그 묶음의 BE 통합 시험’, Tibero는 ‘고객 표본 파일’(사람만 줄 수 있음).
    - **추천**: 211을 BE 도구 작업으로(`apps/api/test`, Testcontainers — infra 변경 없음). Tibero는 자리만 + followups(사람 확인).

---

## 5. 지시서 초안 — T-P5-202 (첫 계약 작업)

```
역할: 계약
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, docs/ux/review/customer-feedback-1201/02-db-catalog-plan.md §4 · §7 · §8 · 03-c1-contract.md(전체) · 05-c2-contract.md(전체, §10 ~ §12 수정 기록 포함) · 04-review1-summary.md, docs/impl/03-test-plan.md §7, docs/impl/followups.md F-041 · F-036 행, docs/arch/05-api-contract.md §0 · §1, packages/rules/src/perms.ts 43 ~ 45줄
작업: T-P5-202 DB 카탈로그 C1 · C2 계약(dbcat)
난이도: L4 — 새 모듈 · 큰 파일 · 내려받기 보안
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: t-p5-202(main 최신 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1` 한 번. db:up · npm install 금지(의존성 추가가 필요하면 ask).
동시에 도는 작업: T-P5-201(docs/ux — db-catalog.html · assets/dbcat.js) · 003(apps/web excel-import) · 004(apps/web home · settings · 셸) · 007(e2e/rbac · behaviors) — 이 파일들은 건드리지 않는다.

## 만들 것
1. 스키마(packages/db): dbcat 스키마 — 원천(sys · env · dbms · schemas · st · 제외 규칙 ex) · 판(불변 — 고치기 · 지우기 없음, seq · files(name · size · hash) · counts · warns) · 판 테이블 · 컬럼 · 제약(원래 철자 보관, R-05) · match_runs · conform_items. CAT-9(시스템 영구 삭제해도 원천 · 판 보관 · 그 코드 예약 해제 막음). 마이그레이션 번호는 조정자에게 ask(0041 예상).
2. 계약 조각 contract/fragments/dbcat.openapi.json: 원천 목록 · 만들기 · 바꾸기 · 수집 중지(dbcat.source) · 추출 SQL 4종 내려받기 · 파일 올리기(멀티파트, 100MB 읽기 전 검사) · 미리보기(막음/경고 · 원천 · 스키마 묶음 지문) · 판 저장(dbcat.collect, 지문 다르면 409) · 수집 이력 · 판 비교 · 테이블/컬럼 조회 · 모델 비교(basis 확정본/작업본) · 제외 규칙 저장 · ALTER 초안 · 표준 준수 · 결과 CSV · 시스템 홈 요약 · ddl 패널 요약(영역) · 산출물 2종. 오류 코드(x-errors)와 권한(x-perm)을 operation마다.
3. 순수 함수(packages/domain): RFC 4180 CSV 읽기 · 엄격 UTF-8(BOM) → CP949 · 종류 판별(필수 열 조합) · 막음/경고 목록(03-c1 §4) · 상한(원본 행 수 50만) · dbcatMatch(대문자 비교 키 · 타입 정규화 · 일치율 분모 · 영역 미배정) · dbcatAlter(DBMS별 · DROP은 주석) · dbcatConform(전체 사전 · 그중 공통) · CSV 수식 주입 무력화. 03-test-plan §7 ‘반드시 시험할 사례’를 단위 시험으로.
4. 시스템 상태(R-14 · SYS_REDIRECT)와 권한 판정 입력 모양 — 화면 · 서버가 같은 함수를 쓰게.
5. 설계 반영(F-041): docs/arch/01-backend-architecture-v1.md §3 · §4에 dbcat 절(조정자 허락 뒤 — 허락 없으면 보고에 초안만).
6. xlsx 수집(CAT-1): 의존성 추가가 필요하면 ask(zip은 P6로 미룰 예정 — §4-4 6).
7. 생성물이 필요하면 `npm run api:generate` — 손으로 고치지 않는다.

## 범위(쓰기 허용)
packages/domain/** · packages/api-client/** · packages/db/**(마이그레이션은 ask 뒤) · docs/arch/01-backend-architecture-v1.md §3 · §4(허락 뒤)

## 금지
apps/* · packages/model-doc · 목업 · package.json · package-lock.json(ask 없이) · PERMS · e2e/rbac/perm-matrix.json · main 병합/push · 다른 worktree DB.

## 권한 영향
PERMS 변경 없음(dbcat.view · collect · source 이미 있음). operation마다 권한 id · scope(view 범위 · sys · org)를 적고, 표시 규칙(view 없음 = 화면 대신 안내 + 403 · collect 없음 = 흐리게 + 이유 + 403 · source 없음 = 숨김 + 403 · CAT-10 담당 DA만)을 계약 설명에 남긴다.

## 추적 ID
assign.json P5 배정 행: SC-50 · BH-db-catalog-* · MS-db-catalog-*(구현은 203 ~ 207). 시험 제목에 행 ID · F-번호를 넣는다.

## 검사(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/api-client packages/db`(실패 0 · 건너뜀 0) · 마이그레이션이 있으면 `npm run test:integration` · 바꾼 파일 커버리지 80% · RED→GREEN 기록.

## 보고 → worker_done
바꾼 파일 · operation · 칸 · 오류 코드 목록 · 마이그레이션 여부 · 의존성 요청 여부 · 203 · 204 · 205 · 206 · 207 · 211이 이어받을 것 · 명령별 통과/실패/건너뜀 수 · 커밋 해시.
```
