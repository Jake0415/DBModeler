역할: 공동 편집(시험 맞춤) — 먼저 읽기: docs/impl/roles/_common.md, docs/impl/specs/T-P2-403.md
작업: T-P2-403 병합 G4 실패 고침 — worktree t-p2-403(브랜치 Jake0415/t-p2-403). 모델 claude-opus-5-5 · medium. 회차로 세지 않는 병합 맞춤.
먼저: 브랜치를 main으로 fast-forward(`git merge --ff-only main` — main에 403 · 602a · 605 · 703b 병합이 들어 있음). 안 되면 멈추고 보고. 그 뒤 worktree DB 마이그레이션(powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1).
실패: main에서 `npm run test:integration` → apps/collab/test/integration/collab.server.test.ts · collab.durability.test.ts 두 파일이 준비 단계에서 실패(34건 건너뜀).
원인: apps/collab/test/integration/setup.ts:54 `update model.model_versions set state = 'review'`가 0009의 CHECK model_versions_snapshot_ck(state = 'edit' ⇔ snapshot_id 없음 — 0009_snapshots_exports.sql:129)를 어긴다. 403 브랜치는 0009 전 main에서 갈라져 worktree에서는 통과했다. 0011(submit 사본 check_ver 필수)도 함께 지켜야 한다.
고칠 것: setup.ts에서 review 상태 버전에 맞는 사본(model.snapshots origin submit · check_ver = defaultCheckPolicy().ver — apps/api/test/integration/outputs.test.ts 방식, 가능하면 packages/db의 snapshot-fixture 도우미 재사용)을 넣고 snapshot_id를 함께 채운다. 시험의 뜻(review 영역에서 편집 막힘 등)은 그대로. 다른 collab 시험 준비에도 같은 꼴이 있으면 함께.
시험: `npx vitest run -c vitest.integration.config.ts apps/collab`(2회 — 통과 · 실패 · 건너뜀 수) · npm run lint. trace:test · npm install 금지.
커밋 메시지: "🧪 test(collab): 0009 · 0011 제약 — 통합 시험 review 버전 사본 맞춤 · G4 맞춤 · opus medium".
보고(worker_done): 커밋 · 바꾼 파일 · 시험 수.
