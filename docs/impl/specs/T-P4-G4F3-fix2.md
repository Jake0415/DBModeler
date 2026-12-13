# T-P4-G4F3 수정 2 — G4 통합 실패 1건(migrate.smoke)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109, 이 브랜치 그대로(e3980514 위). 모델 claude-opus-5-5 · medium. G4 로그 C:/Users/ysh/AppData/Local/Temp/g4i.log 1242줄(읽기만).

## 고칠 것
- apps/api/test/integration/migrate.smoke.test.ts:24 — 0037(T-P4-301)이 만든 iam.auth_policy · iam.sso_flows · iam.sso_links · iam.sso_seen이 기대 목록에 없다. 기대 목록에 이 4개를 **더한다**(빼거나 느슨하게 하지 않는다 — 정확 일치 그대로). 0038(201)의 iam.delegations는 201이 병합될 때 넣는다(지금 넣지 않음).

## G1
`npx vitest run --config <통합 설정> apps/api/test/integration/migrate.smoke.test.ts`(이 worktree DB, worktree-env 먼저) · `npm run lint`. 통과 · 실패 · 건너뜀 수. 커밋 메시지: `🧪 test(api): T-P4-G4F3 …` + `opus-5-5 medium · 수정 2`.
