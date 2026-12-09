역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F21.md, 결정 D-083
작업: T-P2-G6F21 리뷰 — worktree t-p2-g6f21. 커밋 `b1e894a3`(`git diff 8f1f29bf..b1e894a3` — apps/api/src/model-imports/plan-context.ts · apps/worker/src/intake/plan-context.ts · 통합 시험).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- 원인(표준 적용이 속성 타입에 논리 축약 'V'를 넣어 planModelDef의 물리 타입 비교가 REF_TYPE_UNKNOWN) 판단이 맞는지, physAttrConv 변환(시스템 매핑 physType)이 **계획 판정용 사본에만** 쓰이고 문서 · 저장 값을 바꾸지 않는지.
- 작업본 · 지운 항목 · 확정본 모두에 변환을 적용한 것이 fileDiff(타입 바뀜 판정) · 같은 영역 부모 판정을 바꾸는 회귀가 없는지 — 매핑에 없는 축약 · 이미 물리 타입인 값 · 길이 · 소수점.
- api · worker 두 사본이 같은 결과인지(첫 계획은 worker, 다시 계획은 api).
- 볼 수 없는 영역(다른 시스템) 후보 제외 · 확정본 없는 영역 ok false가 그대로인지.
- 시험이 결과(relations 부모 · ok · 경고 코드)를 직접 보는지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F21-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
