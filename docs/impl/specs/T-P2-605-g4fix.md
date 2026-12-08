역할: BE(시험 맞춤) — 먼저 읽기: docs/impl/roles/_common.md, docs/impl/specs/T-P2-605.md
작업: T-P2-605 병합 G4 실패 고침 — worktree t-p2-605(브랜치 Jake0415/t-p2-605). 모델 claude-opus-5-5 · medium. 회차로 세지 않는 병합 맞춤.
먼저: 브랜치를 main으로 fast-forward(`git merge --ff-only main` — main에 602a · 605 병합이 이미 들어 있음). 안 되면 멈추고 보고.
실패: main(602a 0011 + 605 병합)에서 `npm run test:integration` → apps/api/test/integration/approvals-biz.test.ts 10건 실패. 원인: 0011의 CHECK(origin = 'submit'이면 check_ver 필수, 23514)를 시험 준비 단계의 model.snapshots 행 넣기(origin submit, check_ver 없음)가 어긴다.
고칠 것: approvals-biz.test.ts의 submit 사본 넣기에 checkVer = defaultCheckPolicy().ver(602a 맞춤과 같은 방식 — apps/api/test/integration/outputs.test.ts 참고)를 넣는다. 시험의 뜻은 바꾸지 않는다. 같은 파일 · 605가 추가한 다른 시험 · scripts에도 같은 꼴이 있으면 함께. apps/api/src/approvals/model-effects.ts 등 제품 코드가 snapshots 행을 넣는 경로가 있으면 check_ver를 넣는지 확인 — 없으면 보고만.
시험: worktree DB에 0011 적용(powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1) 뒤 `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/approvals-biz.test.ts apps/api/test/integration/approvals.test.ts`(통과 · 실패 · 건너뜀 수) · npm run lint. trace:test · npm install 금지.
커밋 메시지: "🧪 test(api): 0011 check_ver — 605 통합 시험 submit 사본 맞춤 · G4 맞춤 · opus medium".
보고(worker_done): 커밋 · 바꾼 파일 · 시험 수.
