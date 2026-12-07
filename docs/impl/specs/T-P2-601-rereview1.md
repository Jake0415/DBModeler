역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-601-fix1.md
작업: T-P2-601 재리뷰 1 — 커밋 3385fef(worktree t-p2-601). 변경 보기: `git diff 3385fef~1 3385fef`(앞의 origin/main 병합 커밋 dea1477은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 막는 지적 6건(TP2601-01 ~ 06)이 고쳐졌는지만:
  - 01 0009가 기존 데이터(확정 · 결재 중 버전 · model 문서)에서 멈추지 않음 — 제약 전 이전 행 채우기(legacy 스냅샷 · 문서 연결 · snapshot_legacy + 가드 트리거), 데이터 지우는 변경 없음
  - 02 snapshotHash 입력 형이 model-doc Snapshot을 받음(인덱스 시그니처 없는 readonly 구조 형)
  - 03 신청마다 새 스냅샷(같은 해시 고유 제거, 계약 설명)
  - 04 비교 기준 base_ver · base_hash · origin(제약 snapshots_base_ck · origin_ck), 계약 baseVer · baseHash · origin, 항목 change = 신청 때 직전 확정본 대비
  - 05 문서별 열람 거절 = 404 NOT_FOUND, 403은 FORBIDDEN · FORBIDDEN_SCOPE만
  - 06 검사 묶음 sync(MODEL_CHECK_GROUPS · ModelCheckItem.sync · 422 예시)
- 선택 08 · 09 · 10도 보았으면 참고로.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 업그레이드가 다른 데이터 모양에서 멈추는지, 가드 트리거가 정상 쓰기를 막는지, 해시 골든 값이 바뀌었는지, 새 제약이 정상 신청을 막는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
- 07은 F-440으로 넘겼으니 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright · DB 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2601-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
