# T-P4-G4F1 수정 2 — 재리뷰 1 TPG4F1-01 일부(높음)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-111, 이 작업 브랜치 그대로(main 다시 합치지 않음). 모델 claude-opus-5-5 · medium. 지시서 T-P4-G4F1.md · T-P4-G4F1-fix1.md 그대로. **도구 · 운영 작업의 마지막 회차(수정 2)** — 이 뒤에도 막는 실패가 남으면 조정자가 결정한다.

## 고칠 것(재리뷰 1, 커밋 9e252591 기준 — docs/impl/reviews/T-P4-G4F1-review.md)
- **TPG4F1-01(일부 · 높음)** activity.ts:44 — 셸 확인이 **무응답**이면 모델 요청은 RETRY_MS(10초) 뒤에도 **새 입력이 와야** 보낸다. 15초마다 입력하면 5분 15초에야 나가고, 마지막 입력이 5분 경계면 0회. 
  - 고칠 방향: 진행 중 셸 확인에 주기를 맡길 때 **타이머를 걸어** RETRY_MS 뒤(또는 셸 확인이 실패 · 무응답으로 끝나는 즉시) 결과를 보고, 성공이 아니면 **새 입력을 기다리지 않고** 모델 요청을 보낸다(활동이 있었던 주기이므로). 화면을 떠나면(unmount) 타이머를 치운다.
  - 시험: 셸 무응답 + 15초 간격 입력 · 마지막 입력이 5분 경계인 경우 둘 다 — 모델 요청이 **5분 + RETRY_MS 안**에 나가는지, 무활동이면 0회인지 단언(shell-idle-share.test.ts:984의 5분 15초 기대는 이 기준으로 바꾼다 — 단언을 약하게 하지 않는다). RED→GREEN.
- **TPG4F1-R11(낮음 — 같이 고쳐도 됨)** idleRules.ts:64 · activity.ts:57 — 셸 확인이 401이면 셸이 만료 처리를 시작한 직후 모델이 authGetMe를 한 번 더 보낸다. 위임 결과에서 401을 재시도 가능한 실패와 구분해 막는다. 고치지 않으면 보고에 적는다(F-1347).

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client apps/web/test/model-collab-page.test.ts apps/web/test/shell-idle*` — 명령마다 통과 · 실패 · 건너뜀 수. RED→GREEN 증거.
