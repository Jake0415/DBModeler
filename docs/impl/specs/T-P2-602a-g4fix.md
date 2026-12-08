역할: 계약 담당(시험 맞춤) — 먼저 읽기: docs/impl/roles/_common.md, docs/impl/specs/T-P2-602a.md
작업: T-P2-602a 병합 G4 실패 고침 — worktree t-p2-602a(브랜치 Jake0415/t-p2-602a, 93d2db1). 모델 claude-opus-5-5 · medium. 회차로 세지 않는 병합 맞춤.
실패: main 병합(0a60125) 뒤 `npm run test:integration`에서 apps/api/test/integration/outputs.test.ts(T-P2-702) 1파일 실패(512 통과 · 24 건너뜀 — 첫 준비 단계 실패로 나머지 건너뜀).
원인: 0011이 넣은 CHECK(origin = 'submit'이면 check_ver 필수, SQLSTATE 23514)를 702 시험의 준비 단계가 어긴다 — model.snapshots에 origin submit 행을 check_ver 없이 넣는다(outputs.test.ts 20줄 주석 근처의 행 넣기 도우미).
고칠 것:
- outputs.test.ts의 submit 사본 행 넣기에 check_ver를 채운다(0011 · rules의 판 상수를 쓰고 숫자를 손으로 박지 말 것). 시험의 뜻(확정본 · 결재 중 · 회수 사본)은 바꾸지 않는다.
- 같은 꼴로 submit 사본을 check_ver 없이 넣는 다른 시험 · 시드 · 스크립트가 있는지 저장소 전체를 grep(model.snapshots · snapshots insert · origin 'submit')해서 함께 고친다. apps/api의 제품 코드가 submit 사본을 만드는 경로가 있으면 그 경로도 check_ver를 넣는지 확인 — 없으면 보고만.
- 0011 제약은 바꾸지 않는다.
시험: `npx vitest run -c vitest.integration.config.ts apps/api/test/integration/outputs.test.ts`(통과 · 실패 · 건너뜀 수) + grep으로 고친 다른 파일의 시험. npm run lint. worktree DB가 0011을 적용했는지 먼저 확인(필요하면 powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1). trace:test · npm install 금지.
커밋 메시지: "🧪 test(api): 0011 check_ver — 702 통합 시험 submit 사본 맞춤 · G4 맞춤 · opus medium".
보고(worker_done): 커밋 · 바꾼 파일 · 시험 수.
