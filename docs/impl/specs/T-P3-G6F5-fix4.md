역할: fe
작업: T-P3-G6F5 수정 4(high) — worktree t-p3-112, 재리뷰 3 대상 d66a5496..203f34d3
모델 · effort: claude-opus-5-5 · high   회차: 수정 4
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F5-review.md(재리뷰 3 · 조정자 원인 점검)
**시간 상한 60분.**

## 조정자 원인 점검(수정 3 뒤)
재리뷰마다 같은 두 곳에서 요청 순서 경합의 새 경계가 나온다 → 경계마다 덧대지 말고 **상태 모델을 하나로** 바꾼다.

## 할 일
1. R3-02 RequestPanel(담기 대기): 이름이 바뀌는 **모든 경로**(입력 · 되돌림 · 바구니 [고치기] · 바구니에서 다른 이름 불러오기)가 같은 함수 하나(예: startAnalysis(name))를 거쳐 분석 상태 · 1음절 확인값을 초기화하고 요청 회차를 올린다. 담기 대기는 **응답의 회차 == 현재 회차**일 때만 풀린다. 같은 이름으로 돌아와도 새 요청을 보낸다(옛 응답 재사용 금지). 불변식 단위 시험: 무작위 순서(입력 · [고치기] · 되돌림)와 늦은 응답 조합에서 “확인 전 의심 분해가 담기지 않는다”.
2. R3-01 OutputsPage(거절 사본): 403을 받은 **시각**을 사본별로 기록하고, 버전 목록의 받은 시각(dataUpdatedAt 등)이 그보다 **뒤**인 목록에 그 사본이 있을 때만 다시 보인다. 만들기 요청 중 먼저 도착한 목록으로는 복원하지 않는다. 단위 시험: 목록 도착 → 403 → (같은 목록) 숨김 / 새 목록 → 복원.
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · 바꾼 web 시험 vitest · E2E outputs-g6f5 · dictionary-g6f5(각각 --workers=1). trace:test · test:record 금지.
보고 → worker_done: 지적별 처리 · RED → GREEN · 통과 · 실패 · 건너뜀 수 · 커밋 해시.
