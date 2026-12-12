# T-P4-G4F1 수정 1 — 리뷰 1 높음 1건

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- worktree t-p3-111, 이 작업 브랜치 그대로(main 다시 합치지 않음). 모델 claude-opus-5-5 · medium. 지시서 docs/impl/specs/T-P4-G4F1.md 그대로. 회차: 도구 · 운영(수정 2회까지).

## 고칠 것(리뷰 1, 커밋 a1302698 기준 — docs/impl/reviews/T-P4-G4F1-review.md)
- **TPG4F1-01(높음)** activity.ts:36 — 셸(IdleWatch)이 먼저 보낸 확인 요청이 실패 · 무응답이면, 15초마다 입력이 와도 매번 셸이 먼저 보내 모델 화면 활동 요청(F-393)이 계속 건너뛰어진다(가상 시계: 셸 8회 · 모델 0회). F-393 인수 기준(T-P2-406w): **활동이 있으면 5분에 1회, 없으면 0회**.
  - 고칠 방향: 모델 활동 요청은 **겹치는 요청이 성공했을 때만** 그 주기를 채운 것으로 친다. 진행 중 요청이 실패 · 시간 초과면 모델 요청을 곧 보낸다(5분 주기 안에 1회는 반드시 성공 시도).
  - 시험: 호출 **출처를 구분**해(셸 · 모델) 모델 요청의 5분 경계(직전 0 · 직후 1)와 무활동 0회를 직접 단언하는 단위 시험 + '셸 요청 실패 · 무응답이 이어져도 모델 요청이 5분 안에 나간다' RED→GREEN. 기존 F-393 화면 시험은 약하게 하지 않는다.
- **TPG4F1-02(중간 — 같이 고쳐도 됨)** idleRules.ts — 모델 확인이 진행 중이라 셸 입력 확인을 건너뛰면, 셸 경고 판단은 자기 pinging만 보므로 응답 대기 중에도 만료 경고가 뜬다. 다른 출처의 진행 중 확인도 '확인 대기'로 보아 기존 유휴 감시 규칙을 지키게 하고, 실제 두 요청 경로를 같은 가상 시계로 연결한 시험을 붙인다. 고치지 않으면 보고에 적는다(F-1347로 남김).

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client apps/web/test/model-collab-page.test.ts apps/web/test/shell-idle*` — 명령마다 통과 · 실패 · 건너뜀 수. RED→GREEN 증거.
