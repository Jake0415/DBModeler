역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F20.md, 앞 묶음 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F18-review.md(같은 종류 지적 참고)
작업: T-P2-G6F20 리뷰 — worktree t-p2-g6f20. 커밋 `01ae2853`(`git show 01ae2853` — 1 ~ 8번). 9번(36b20f89 · 99ddc7d2)은 조정자가 확인해 이미 main에 병합했다 — 보지 않는다.
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **1 파서**: 묶음만 빼고 나머지를 남기는 조건이 맞는지, 틀린 block · warn · rulesVer에서 지금처럼 null인지, 옛 기록 통과.
- **4 담당 모델러 후보 API**: 가드 x-perm area.info가 맞는지(목록이 다른 계정 이름 · 소속을 노출 — 그 모달을 열 수 있는 계정만 보는지), 후보 조건(model.edit 범위 · 기한 · 멈춤 · 잠김 포함)이 설명에 정확한지, 500 상한 · truncated, x-errors · 404/403 구분이 다른 areas operation과 같은지. domain 새 타입 · 상수.
- **5 · 8 설명**이 구현(main apps/api의 model-versions snapshotDocAccess · std-align.service.ts 126 ~ 146)과 맞는지.
- **6 · 7 선택 칸**: 옛 응답(칸 없음) 통과, 7 was가 change=change 행에만(allOf if/then) · minProperties 1 · 칸 이름이 SnapshotItemRow 현재 값 칸과 같은 이름인지, 목업 approvals.html 588 · 589와 맞는지.
- **생성물 · 대조 사본**: 손으로 고친 생성물이 없는지, apps/api 사본이 조각과 같은지, PENDING_OPS 처리.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 보고는 50줄 이내(접두 TPG6F20-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
