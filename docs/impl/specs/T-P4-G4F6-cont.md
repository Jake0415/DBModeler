# T-P4-G4F6 이어서 — 앞 작업자가 주간 한도로 멈춤

- 앞 작업자가 apps/web/test/fixtures.ts를 고치다 멈췄다(커밋 전 변경이 worktree에 남아 있음). **처음부터 다시 하지 말고** git diff로 남은 변경을 확인해 이어서 마친다. 아래 원래 지시서 그대로.

# T-P4-G4F6 302 병합 뒤 타입 검사 실패 — web 시험 도우미 meOf에 Me 새 필수 칸

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-109(main 504aca85에 맞춰 둠 — T-P4-302 병합 efe7bdca 포함). 역할 fe. 모델 claude-opus-5-5 · medium · 처음. 작은 작업(L1).
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다. main의 packages dist는 이미 504aca85로 빌드돼 있다.
- main에서 npm run typecheck 실패 1건: apps/web/test/fixtures.ts(30,3) TS2739 — meOf가 돌려주는 값에 Me의 auth · pwAgeDays · pwChangeReason · pwDays · session이 없다(T-P4-302가 계약 Me에 더함, packages/api-client/src/generated/types.gen.ts).

## 고칠 것
- apps/web/test/fixtures.ts meOf — 새 칸을 서버(apps/api의 /auth/me 응답 만드는 곳)가 평소 계정에 주는 기본값과 같게 채운다(예: local 인증 · 만료 없음 · 변경 사유 없음 — 실제 값은 서버 코드와 계약 설명을 보고 정한다). 시험 계정 정의(TEST_ACCOUNTS)에 이미 관련 칸이 있으면 그것을 따른다.
- apps/web/src · apps/web/test · e2e에서 Me를 직접 만드는 다른 곳이 타입 검사에 걸리면 같이 고치고, 걸리지 않으면 보고에 '없음'. 제품 코드가 새 칸 없이도 동작하는지는 바꾸지 않는다(범위 밖).
- 단언은 바꾸지 않는다.

## G1
- npm run typecheck(main dist를 읽으면 그대로 — 이미 504aca85) · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web(실패 · 건너뜀 수를 적고, 이 변경과 상관없는 실패는 파일명만).
- 명령마다 통과 · 실패 · 건너뜀 수, 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
