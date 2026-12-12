역할: fe
작업: T-P3-G6F5 수정 2 — worktree t-p3-112, 재리뷰 1 대상 bf9b7d2f..b2294750
모델 · effort: claude-opus-5-5 · medium   회차: 수정 2
먼저 읽기: docs/impl/roles/_common.md, 리뷰 docs/impl/reviews/T-P3-G6F5-review.md(재리뷰 1), 지시서 docs/impl/specs/T-P3-G6F5-fix1.md, 목업 outputs.html · app.js 135 ~ 138
**시간 상한 60분.** 화면 · API로 만들 수 없는 상황(DB insert 금지)은 그 행의 추적 태그를 빼고 보고에 이유를 적는다(단언을 약하게 하지 않는다).

## 할 일(재리뷰 1 높음 5건 — 수정 1에서 덜 고쳐진 것)
1. R1-02 OutputsPage.tsx:379: 목록에서 고른 사본도 열람 거절 403이면 주소 유무와 관계없이 바로 선택지에서 빼고 확정본으로 바꾼다. 준수율 재조회가 먼저 403을 받아 /error?code=403으로 가지 않게 한다. E2E로 확정본 전환까지 확인.
2. R1-03 outputs-g6f5.spec.ts:448 BH-outputs-008: 결재 문서 없는 이전 확정본의 표시 · 선택을 E2E로 확인. 그런 확정본을 화면 · API로 만들 수 없으면 BH-outputs-008 태그를 그 부분에서 빼고 이유를 보고.
3. R1-04 RequestPanel.tsx:640: 바구니 행을 [고치기]로 폼에 불러올 때 1음절 확인값을 초기화(이름이 같아도). 단위 시험 RED → GREEN.
4. R1-05 RequestPanel.tsx:1533: 현재 이름의 서버 분해가 진행 중이면 담기를 막는다. 응답을 늦춘 시험에서 확인 전 바구니가 비어 있는지 단언.
5. R1-09 term-wizard-g6f5.spec.ts:319 BH-term-wizard-082: 한 행만 실제로 [모델에 반영]하고 모델에서 고른 대상만 바뀌었는지 확인. 못 하면 082 태그를 빼고 보고.
- 중간 R1-12(BH-outputs-032 논리명 · 물리명 · 기본값 기호)는 쉬우면 자료 · 단언에 넣고, 아니면 그대로 두고 보고(조정자가 followups).
> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다. 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만**(다른 작업자도 E2E를 돌린다). E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).
- 시작: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed`(실패하면 이 worktree DB에만 -Reset -Seed -TestAccounts) → `npm run e2e:db:reset -- --snapshot`.
- packages/** · 마이그레이션을 바꿔야 하면 멈추고 ask. 이미 만들어진 기능인데 fixme만 남은 행은 fixme를 풀고 통과를 확인한다. 이번에 만들 수 없는 행은 이유와 필요한 계약을 보고에 적는다(시험은 그대로).
## 검사
typecheck · lint · 바꾼 web 시험 vitest · E2E outputs-g6f5 · term-wizard-g6f5 · dictionary-g6f5 · privacy-904(각각 --workers=1). trace:test · test:record 금지.
보고 → worker_done: 지적별 처리 · RED → GREEN · 통과 · 실패 · 건너뜀 수 · 뗀 태그 · 커밋 해시.
