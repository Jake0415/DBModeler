# T-P4-G4F2 G4 단위 시험 빨강 1건 — 행위자 헤더 대상 목록 기대값(도구 — 수정 2회까지)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109(main 최신에 맞춰 둠). 역할 계약. 모델 claude-opus-5-5 · medium. 난이도 L1.

## 상황
- main G4(604d040e) vitest 1 실패: packages/domain/test/actor.test.ts:79 `[F-721] 제외 목록 = 로그인 · 로그아웃(이유 있음) — 비밀번호 변경은 대상, 허용 목록 판정이 모두 끝났다`.
- 기대 [authChangePassword, notifyMarkRead, notifySetPrefs], 실제는 여기에 orgCreateMyProfileRequest · orgWithdrawMyProfileRequest가 더해짐. T-P4-102(4d303c01)가 D-130 ①로 open-operations.json에 @session 쓰기 2건(POST /api/v1/me/profile-request · /withdraw)을 넣었는데 이 시험 기대값을 고치지 않았다.

## 할 것
1. 두 operation이 행위자 헤더(X-NeoDB-Actor) 대상이어야 하는지 확인한다: 자기 자신 대상 쓰기 = 대상(로그인 · 로그아웃만 제외 — F-721). apps/web이 이 두 요청에 헤더를 보내는지, apps/api 가드가 요구하는지 읽어서 확인(고치지 않는다 — 어긋나면 멈추고 보고).
2. 맞으면 시험 기대값과 77줄 주석에 두 operation을 더한다(단언을 느슨하게 바꾸지 않는다 — 정확한 목록 비교 유지).
3. 쓰기 범위: packages/domain/test/actor.test.ts 한 파일.

## G1
- `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/domain`(실패 0 · 건너뜀 0). 명령마다 통과 · 실패 · 건너뜀 수. 커밋 메시지: `🧪 test(domain): T-P4-G4F2 ...` + `opus-5-5 medium · 처음`.
