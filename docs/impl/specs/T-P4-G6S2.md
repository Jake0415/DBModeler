# T-P4-G6S2 P4 G6 1회차 수정 ② 결재 이력 문구 · 시나리오 · 모델 · 셸 · 성능

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(+ 제품 결함이면 apps/web 해당 화면 — 조정자 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-106, 브랜치 Jake0415/t-p4-g6s2(main 1fb492db — P4 목록 작업 모두 병합). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 기능 관문 수정 — 수정 5회까지(관문 G6 2회차 전에 병합해야 함).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/qa.md · fe.md, followups F-1278 ~ F-1282 · F-1285 · F-1296, docs/impl/03-test-plan.md ‘미룬 항목 확인’.

## 공통
- 관문 실행 결과: main 체크아웃의 .trace/runs/2026-12-14T09-51-54-085Z(main 1fb492db, 관문 DB neodb_gate — playwright.json · vitest.json에 실패 내용 · 첨부). 읽기만 한다. 실패 판단은 이 결과의 오류 · 첨부로 시작한다.
- 관문은 전체 시험을 한 DB(neodb_gate)에서 차례로 돈다. 단독으로 통과하는 시험이면 **앞 시험이 남긴 설정 · 자료(인증 방식 · 자기 승인 · 결재 정책 · 역할 등)에 기대거나 그것을 되돌리지 않는 것**이 원인일 수 있다 — 시험이 쓰는 설정을 시작할 때 맞추고 끝날 때 되돌리게 고친다(단언은 약하게 하지 않는다).
- 시험 기대가 목업(docs/ux/mockups · assets/app.js)과 다르면 목업을 따른다(예: 결재 이력 ‘최종 승인’ → 목업 문구 ‘기관 담당자 승인’). 제품이 목업과 다르면 제품을 고친다(허용 범위 안에서) — 판단 근거(목업 파일:줄)를 보고에 적는다.
- 만들 수 없는 행(화면 · API가 아직 없음)은 단언을 약하게 남기지 말고 test.fixme(사유)로 두고 보고한다. 단위 시험만 있는 행은 화면 동작이면 E2E를 쓴다.
- 새 E2E 파일 이름은 e2e/behaviors/p4-g6<묶음>-*.spec.ts. 추적 태그는 [행 ID]를 시험 제목에.

## 고칠 것
- 아래 실패: s02 · s03 · s23(이력 ‘최종 승인’ → 목업 ‘기관 담당자 승인’ 확인 뒤 맞춤 — domain apprActLabel과 목업 대조), s12(인계 이력 act handover vs comment — 계약 확인), fixtures/actor-header(행위자 헤더 대상 목록에 203b 연산 — packages/domain actor.ts가 기준, G4F9와 같은 원인), model-g6b04 1411(재귀 관계선 누를 점 null) · g6b05 501(막음 6 vs 7 — 공유 자료 의존), shell-p3 1017(밑줄 탭 키보드 이동), perf/dict-batch-perf 203(중간 진행률 표본), apps/web/test/login.test.ts [BH-login-028][BH-login-030](변경 폼 포커스 — 관문 부하에서 실패, G4 단독은 통과).
- [속도] F-1278(성능 시험 ALL_SYSTEMS) · F-1279(진행 막대 표본) · F-1280(BH-model-300 · 368) · F-1281(BH-system-076) · F-1282(BH-uploads-030) · F-1285(태그 없는 시험) · F-1296(trace-lib test.fail 분류 — scripts/trace-lib.mjs 쓰기 허용) — 이번 실행에서 아직 남았는지 확인하고 남았으면 고친다.

### 실패한 시험(첫 오류)
- fixtures/actor-header.spec.ts:78 failed :: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 8 / @@ -5,6 +5,14 @@
- perf/dict-batch-perf.spec.ts:203 failed :: Error: 중간 진행률 표본 0 → 14000 / expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 2 / Received:    1
- behaviors/model-g6b04.spec.ts:1411 failed :: Error: 누를 점 = 재귀 관계선 / expect(received).toBe(expected) // Object.is equality / Expected: "r-ee" / Received: null
- behaviors/model-g6b05.spec.ts:501 failed :: Error: expect(locator).toHaveText(expected) failed / Locator:  locator('#pn-check').locator('#ck-go') / Expected: "확정 신청 계속 (막음 6건)" / Received: "확정 신청 계속 (막음 7건)"
- behaviors/shell-p3.spec.ts:1017 failed :: Error: 보안 왼쪽 이웃 / expect(locator).toBeFocused() failed / Locator:  getByRole('tab', { name: '내 신청' }) / Expected: focused
- scenarios/s02-dict-approve.spec.ts:166 failed :: Error: 최종 승인(town) / expect(received).toBeTruthy() / Received: undefined /   170 |     // 감사 내용은 단계 이름이 붙은 승인(domain apprActLabel — ‘DA 승인’ · ‘최종 승인’)
- scenarios/s03-dict-reject-withdraw.spec.ts:127 failed :: Error: expect(locator).toContainText(expected) failed / Locator: getByRole('complementary', { name: '결재 문서' }).locator('#dp-hist') / Expected substring: "최종 승인" / Received string:    "12/14 21:38시험 모델러(내부)신청E2E206B 문서2 신청12/14 21:38시험 DA항목 1건 반려E2E206B 사 — 약어 다시12/14 21:38시험 DADA 승인12/14 21:38시험 기관 담당자기관 담당자 승인"
- scenarios/s12-project-close.spec.ts:181 failed :: Error: expect(received).toBe(expected) // Object.is equality / Expected: "comment" / Received: "handover" /   187 |     expect(h, `이력에 인계 기록 — ${JSON.stringify(d.history.map((x) => [x.act, x.why]))}`).toBeTruthy();
- scenarios/s23-dict-excel.spec.ts:189 failed :: Error: expect(received).toEqual(expected) // deep equality / Expected: ArrayContaining ["신청", "DA 승인", "최종 승인", "사전 반영"] / Received: ["기관 담당자 승인", "사전 반영", "DA 승인", "신청"] /   207 |     expect((await getBatch(p, batchId)).batch.state).toBe('반영됨');

### 통과하지 않은 추적 행
- MD-28 | P2 | 실패 | 항목별 부분 승인 · 반려 (DX-12)
- R-02 | P2 | 실패 | 자기 승인 기본값은 비허용. 허용하더라도 자기 승인한 문서는 최종 승인 단계를 자동으로 붙인다(최종 승인을 끈 결재선이어도).
- S-02 | P2 | 실패 | 사전 신청 → DA 승인 → 최종 승인 → 반영 → 변경 내역 · 진행 중 문서는 신청자 · 결재선만 보임
- S-03 | P2 | 실패 | 사전 신청 반려 · 항목별 반려 · 회수 · 재신청
- S-12 | P4 | 실패 | 사업 종료 → 인계(신청 · 영역 담당 · 엑셀 묶음) → 일괄 중지
- S-23 | P3 | 실패 | 사전 엑셀 일괄 왕복(10만 행): 헤더 매핑 미리보기 → 신규/동일/충돌 분류 → 비동기 진행률 → 보정 → 이어서 작업(업로드 이력) → 신청 → 결재 → 반
- BH-_shell-059 | P3 | 실패 | 세션 · 계정이 사용 중지됐거나, 지금 세션 시작 뒤 관리자가 세션을 끊음(비밀번호 초기화 · 상태 변경) → 로그인 · 오류 화면이 아닌 화면을 열면 login
- BH-_shell-071 | P3 | 실패 | 밑줄 탭 · 탭 버튼에서 ← → Home End → 이웃 탭으로 포커스 이동하며 바로 열림(숨긴 탭 건너뜀)
- BH-_shell-072 | P3 | 실패 | 밑줄 탭 · 주소에 #탭이름 → 그 탭이 열린 채 화면 시작
- BH-login-028 | P1 | 실패 | 비밀번호 변경 폼 · 임시 비밀번호로 로그인 성공 → 로그인 폼 · SSO 숨기고 변경 폼 표시 — 경고 ‘임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야
- BH-login-030 | P1 | 실패 | 비밀번호 변경 폼 · 변경 폼 표시 → 규칙 ‘N자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지
- BH-model-300 | P2 | 실패 | 관계 패널 · 관계선 선택 → 제목 ‘관계’(재귀는 ‘관계 · 재귀’), 부제 ‘<부모> → <자식>’, 머리에 두 엔터티와 관계 모양 그림(배타면 배지), ‘모
- BH-model-346 | P2 | 실패 | 모델 검증 패널 · 막음이 남아 있을 때 → [확정 신청 계속 (막음 <n>건)]이 흐리게 보이고 그 위에 이유 ‘막음 <n>건이 남아 있습니다 — 모두 풀면 신


## 범위(쓰기 허용)
e2e/(scenarios · fixtures · perf · behaviors) 중 위 표의 G6S2 파일 · apps/web/test/login.test.ts · 제품 결함이면 apps/web/src 해당 화면 · scripts/trace-lib.mjs(F-1296만)

## 금지
apps/api · apps/worker · packages/* · 마이그레이션 · PERMS · 목업 · infra/ · package.json · package-lock.json · main 병합/push. 다른 G6 묶음이 맡은 시험 파일(아래 표).

| 묶음 | 맡은 시험 파일 |
|---|---|
| G6S1 | approvals-g6b10 · g6b11 · s04 · req-g6b16-a · -c · settings-user-areas · s13 |
| G6S2 | s02 · s03 · s23 · s12 · fixtures/actor-header · model-g6b04 · g6b05 · shell-p3 · perf/* · apps/web/test/login.test.ts |
| G6S3 | p4-304-login-sso · p4-304-settings-sso-mail · p4-307-* |
| G6S4 | 새 p4-g6s4-* (설정 화면) |
| G6S5 | 새 p4-g6s5-* (홈 · 알림 · 산출물) |
| G6S6 | states/mockup-states · p4-204-mypage · p4-203-mypage · 새 p4-g6s6-* · excel-import 관련 |

## 검사(G1)
- npm run typecheck · npm run lint · 바꾼 vitest 파일(VITEST_MAX_FORKS=2) · 바꾼 API면 npm run test:integration(관련 파일) · 바꾼 E2E 파일 하나씩 --workers=1(여유 메모리 5GB 이상). 명령마다 통과 · 실패 · 건너뜀 · fixme 수.

## 보고 → worker_done
행 · 시험마다 원인(시험 · 제품 · 순서 의존) · 고친 내용 · RED 증거 · 남은 fixme(사유) · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
