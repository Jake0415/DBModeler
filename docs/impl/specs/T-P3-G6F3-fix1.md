역할: fe + qa
먼저 읽기: docs/impl/roles/_common.md, 원 지시서 docs/impl/specs/T-P3-G6F3.md, 리뷰 docs/impl/reviews/T-P3-G6F3-review.md, 결정 docs/impl/decisions/D-070*.md, 목업 app.js 3407 부근(&then=std)
작업: T-P3-G6F3 수정 1
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 수정 1
worktree: t-p3-110(브랜치 Jake0415/t-p3-110, a15a19c9). env는 이미 있다(DB가 깨졌을 때만 worktree-env.ps1 -Reset -Seed -TestAccounts).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

## 할 일
1. **G6F3-01(높음)** apps/web/src/pages/model/ModelPage.tsx:1469 부근 &then=std: ?snap= 없이 검토 중 · 확정 버전(처음부터 조회 전용 세션 — state.lock 없음)을 열어도 표준 맞추기로 넘어간다. BH-model-491은 편집 가능한 작업본에만 적용 → 현재 문서가 편집 가능한 작업본인지(버전 상태 · 권한) 확인하고, 아니면 모델 화면에 남는다. 단위 + model-g6f3 E2E에 ‘검토 중 버전 &then=std → 모델 화면에 남음’ 단언(RED → GREEN).
2. **G6F3-02(높음)** e2e/scenarios/s06-confirm-lock.spec.ts:279: 작업본의 [작업 완료 표시] 버튼 표시가 deferred 기록뿐이라 버튼이 사라져도 통과한다 → 편집 가능 상태에서 버튼 표시를 필수 단언(expect)으로. ⑦ ‘v3 자동 생성 없음’은 그대로.
- 리뷰 03 · 04 · 05(중간)는 하지 않는다(후속).

## 검사(G1)
- typecheck · lint · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · E2E: model-g6f3 · s06-confirm-lock(파일 하나씩 --workers=1). 명령마다 통과 · 실패 · 건너뜀 수. trace:test · test:record 금지.

보고 → worker_done: 항목별 결과, 바꾼 파일, RED → GREEN, 수, 커밋 해시.
