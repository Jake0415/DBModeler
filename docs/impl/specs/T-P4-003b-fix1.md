
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).

# T-P4-003b 수정 1 — 리뷰 1 막는 실패(시험 단언)

## 작업
- worktree t-p3-101, 이 작업 브랜치 그대로 이어서. main을 다시 합치지 않는다.
- 모델 claude-opus-5-5 · medium(수정 1). 지시서 docs/impl/specs/T-P4-003b.md 그대로. 쓰기 범위 apps/web · 이미 바꾼 e2e 파일.
- 고칠 것(리뷰 1):
  - **TP4003b-01(높음)**: e2e/behaviors/dict-grid-g6b13.spec.ts:327 — BH-dict-grid-008에서 끝 탭을 클릭하면 선택 탭과 포커스가 같아져, 포커스 기준으로 움직이는 회귀도 통과한다(F-1236 첫째 · 목업 930 ‘보고 있는 탭 기준’). 끝 탭을 고른 뒤 **다른 탭에 포커스만 옮기고** → 를 누르면 첫 탭이 선택되고 포커스도 첫 탭으로 가는지 확인한다.
  - **TP4003b-02(높음)**: dict-grid-g6b13.spec.ts:286(+ 같은 순서의 단위 시험) — 복원 안내 [비우기] 직후 바로 단어 탭으로 가서, [비우기]가 잘못된 탭을 골라도 통과한다. [비우기] 직후 **도메인분류가 골라졌는지 먼저 단언**한 뒤 기존 단어 행 · 실행 취소 단언을 유지한다(목업 968 fresh()).
- 고치지 않는 것: TP4003b-03(followups F-1343).
- 시험만 바꾸는 수정이지만 제품이 단언을 못 넘기면 제품을 고친다. 단언 약화 금지(D-094 §6).
- G1: typecheck · lint · 바뀐 단위 파일 vitest · dict-grid-g6b13.spec.ts 하나 `--workers=1` — 명령마다 통과 · 실패 · 건너뜀 수.
