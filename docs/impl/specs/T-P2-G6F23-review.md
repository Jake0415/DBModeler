역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F23.md, 계약 조각 packages/api-client/contract/fragments(catalog · model-imports · model-versions), §13.2(docs/arch/01-backend-architecture-v1.md)
작업: T-P2-G6F23 리뷰 — worktree t-p2-g6f23. 커밋 b8ec3f32 · 6b5470db · 6937dc2f(`git diff 83c16d56..6937dc2f`).
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- 1 후보 API: 후보 판정(model.edit · 담당 범위 · 기한 · 활성)이 assertOwner 저장 판정과 같은지, 가드 area.info와 403(역할 없음 · 범위 밖) · Admin 404가 계약 설명과 맞는지, 상한 500 · truncated, 다른 영역 계정이 새지 않는지.
- 3 undo entityId: 엔터티 · 속성 행 값이 맞는지, 관계 행 칸 없음이 계약과 맞는지.
- 4 사본 was: change 행에만 · 보이는 칸 중 다른 칸만 · 직전 확정본 짝 찾기(이름 바뀐 행 · 확정본 없음) · 열람 권한 밖 값이 새지 않는지.
- 생성물(packages/api-client/src/generated) 커밋이 api:export · api:generate 결과와 같은지.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 40줄 이내(접두 TPG6F23-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
