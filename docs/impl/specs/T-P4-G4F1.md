# T-P4-G4F1 — G4 vitest 빨강 2건(F-1345 · F-1346)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `git merge --ff-only main` 은 조정자가 해 두었다. DB가 필요 없으면 worktree-env는 생략해도 된다.
- 역할: 계약 + FE(조정자 결정 — 쓰기 범위를 이 두 파일과 그 원인 파일로 한정). 회차: 도구 · 운영 작업(수정 2회까지). 모델 claude-opus-5-5 · medium.

## 배경
main 9a08fe46 G4: build · typecheck · lint · 통합 녹색, **vitest 2건 실패**(나머지 9988 통과).

## 고칠 것
1. **F-1345** — `packages/api-client/test/catalog-fragment.test.ts:129` [ST-R02]: `ScopeDeniedDetail — 아직 문서에 없다` 단언이 실패. T-P4-002(D-123 ⑤ · F-1260) 병합으로 apps/api 실제 문서에 `ScopeDeniedDetail`이 생겼다. ‘아직 없음’ 예외를 걷고 **실제 문서의 스키마가 조각과 같은 모양인지 비교**하도록 바꾼다(다른 operation과 같은 방식). 실제 문서와 조각이 다르면 어느 쪽이 사양(계약 조각 · D-123 ⑤)과 맞는지 보고하고, 계약 조각을 바꿔야 하면 멈추고 ask.
2. **F-1346** — `apps/web/test/model-collab-page.test.ts` [F-393] ‘포인터 · 키 활동이 있으면 5분에 한 번 authGetMe — 없으면 부르지 않음’: 기대 2회 · 실제 3회. 결정적으로 재현된다. 원인을 찾는다(004 유휴 세션 병합 3590c8c8 — IdleWatch · idleRules · activity.ts의 확인 요청이 authGetMe를 부르는지 등). 
   - 제품이 F-393 사양(활동 있을 때 5분에 한 번만)을 어기면 **제품을 고친다**.
   - 004의 유휴 확인 요청(D-128 · BH-_shell-061)이 사양상 별도로 authGetMe를 부르는 것이 맞다면, 시험이 두 출처를 구분해 F-393 쪽 호출만 세도록 바꾼다 — 단언을 약하게 하지 않는다(세는 횟수 · 5분 간격 · 활동 없으면 0회는 그대로). 어느 쪽인지 근거를 보고에 적는다.

## G1
- `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/api-client apps/web/test/model-collab-page.test.ts apps/web/test/idle` (있는 경로만) — 명령마다 통과 · 실패 · 건너뜀 수. RED(지금 실패) → GREEN 증거. E2E 없음.
