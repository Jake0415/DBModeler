# T-P4-G6S1 P4 G6 1회차 수정 ① 결재 정책 · 설정 저장 흐름

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: fe(+ 그 시험 파일 — 조정자가 apps/web/test · e2e 시험 파일 쓰기 허용)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-105, 브랜치 Jake0415/t-p4-g6s1(main 1fb492db — P4 목록 작업 모두 병합). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree DB만).
- 모델 claude-opus-5-5 · medium · 회차 처음. 제품 기능 관문 수정 — 수정 5회까지(관문 G6 2회차 전에 병합해야 함).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.

먼저 읽기: docs/impl/roles/_common.md · roles/fe.md · qa.md, followups F-1492 ~ F-1494, docs/impl/reviews/T-P4-FEG7-review.md · T-P4-105-review.md, docs/impl/03-test-plan.md ‘미룬 항목 확인’.

## 공통
- 관문 실행 결과: main 체크아웃의 .trace/runs/2026-12-14T09-51-54-085Z(main 1fb492db, 관문 DB neodb_gate — playwright.json · vitest.json에 실패 내용 · 첨부). 읽기만 한다. 실패 판단은 이 결과의 오류 · 첨부로 시작한다.
- 관문은 전체 시험을 한 DB(neodb_gate)에서 차례로 돈다. 단독으로 통과하는 시험이면 **앞 시험이 남긴 설정 · 자료(인증 방식 · 자기 승인 · 결재 정책 · 역할 등)에 기대거나 그것을 되돌리지 않는 것**이 원인일 수 있다 — 시험이 쓰는 설정을 시작할 때 맞추고 끝날 때 되돌리게 고친다(단언은 약하게 하지 않는다).
- 시험 기대가 목업(docs/ux/mockups · assets/app.js)과 다르면 목업을 따른다(예: 결재 이력 ‘최종 승인’ → 목업 문구 ‘기관 담당자 승인’). 제품이 목업과 다르면 제품을 고친다(허용 범위 안에서) — 판단 근거(목업 파일:줄)를 보고에 적는다.
- 만들 수 없는 행(화면 · API가 아직 없음)은 단언을 약하게 남기지 말고 test.fixme(사유)로 두고 보고한다. 단위 시험만 있는 행은 화면 동작이면 E2E를 쓴다.
- 새 E2E 파일 이름은 e2e/behaviors/p4-g6<묶음>-*.spec.ts. 추적 태그는 [행 ID]를 시험 제목에.

## 고칠 것
- 아래 실패 11건: ‘결재 정책 저장’ 창이 안 뜸(approvals-g6b10 · g6b11 · s04 · req-g6b16-a), MD-40 시간 초과, 업무 영역 넓히기 409 안내 토스트 없음(settings-user-areas), s13 역할 회수 저장 시간 초과 3건. FEG7 · 105 · 105b가 바꾼 설정 › 시스템 · 결재 정책 · 사용자 화면과 시험 기대가 갈라진 것인지, 제품 회귀인지 먼저 가른다(목업 settings.html · approvals 관련 + app.js 기준).
- F-1492 · F-1493 · F-1494(SystemTab 초안 유지 · 재저장 500 · 같은 밀리초 판정) — [속도] 높음 · 중간, 이번에 고친다.

### 실패한 시험(첫 오류)
- behaviors/approvals-g6b10.spec.ts:1221 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog', { name: '결재 정책 저장' }) / Expected: visible / Timeout: 5000ms
- behaviors/approvals-g6b11.spec.ts:784 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog', { name: '결재 정책 저장' }) / Expected: visible / Timeout: 5000ms
- behaviors/approvals-g6b11.spec.ts:810 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog', { name: '결재 정책 저장' }) / Expected: visible / Timeout: 5000ms
- behaviors/approvals-g6b11.spec.ts:829 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog', { name: '결재 정책 저장' }) / Expected: visible / Timeout: 5000ms
- behaviors/req-g6b16-a.spec.ts:702 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog') / Expected: visible / Timeout: 5000ms
- behaviors/req-g6b16-c.spec.ts:820 timedOut :: Test timeout of 120000ms exceeded.
- behaviors/settings-user-areas.spec.ts:94 failed :: Error: expect(locator).toContainText(expected) failed / Locator: locator('.toasts') / Expected substring: "할당 업무 영역 넓히기 — 기관 담당자 확인 필요" / Received string:    ""
- scenarios/s04-self-approval.spec.ts:56 failed :: Error: expect(locator).toBeVisible() failed / Locator: getByRole('dialog', { name: '결재 정책 저장' }) / Expected: visible / Timeout: 5000ms
- scenarios/s13-revoke-session.spec.ts:114 timedOut :: Test timeout of 30000ms exceeded.
- scenarios/s13-revoke-session.spec.ts:255 timedOut :: Test timeout of 30000ms exceeded.
- scenarios/s13-revoke-session.spec.ts:270 timedOut :: Test timeout of 30000ms exceeded.

### 통과하지 않은 추적 행
- MD-40 | P2 | 실패 | 시스템 표준 기준 지정 (v1.1)
- MD-41 | P2 | 실패 | 기관 사전 설정 (v1.1)
- S-04 | P2 | 실패 | 자기 승인(겸임) → 최종 승인 자동 부착, 비허용 정책이면 대기함에 안 뜸
- S-13 | P1 | 실패 | 권한 회수 · 사용 중지 → 열린 세션 종료(다른 창 · API 모두)
- BH-approvals-031 | P2 | 실패 | 대기함 · 자기 승인이 비허용으로 설정됐을 때 내 신청 → 내 신청은 DA 단계여도 대기함에 뜨지 않음(같은 단계의 다른 결재자가 처리)
- BH-approvals-052 | P2 | 실패 | 상세 패널 · 결재선 각주 · 문서 열기 → '결재선은 신청 당시 설정 기준 — ' + 최종 승인 끔(생략) / 최종 승인 없음, DA 승인으로 완료 / 시스템
- BH-approvals-094 | P2 | 실패 | 상세 패널 바닥 · 자기 승인 · 자기 승인이 비허용인데 신청자에게 승인 버튼이 그려질 때 → '자기 승인' 버튼이 흐려지고 툴팁 '자기 승인이 비허용으로 설정돼
- BH-approvals-107 | P2 | 실패 | 자기 승인 창(MO-22) · 사유 입력 후 '사유 남기고 승인' → 이력에 승인 줄이 '(자기 승인)'과 사유로 남고 감사 로그 종류 '자기 승인'. 최종 승인
- BH-approvals-109 | P2 | 실패 | 자기 승인 창(MO-22) · 창을 연 사이 자기 승인이 비허용으로 바뀜 → '자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재
- BH-settings-155 | P2 | 실패 | 사용자 › 편집 · 역할에 ‘업무 담당자’를 고르고 할당 업무 영역 체크 → 역할 설명 ‘할당 영역 업무 검토·담당 시스템 모델 수정·사전 신청’, 할당 업무 영


## 범위(쓰기 허용)
apps/web/src/pages/settings/** · apps/web/src/pages/approvals/** · apps/web/test/** · e2e/behaviors · e2e/scenarios 중 위 표의 G6S1 파일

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
