역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-605a.md, docs/impl/decisions/D-043-p2-605a-seed-no-catalog.md
작업: T-P2-605a 리뷰 — 범위 `33b05d9...2f108b0`(worktree t-p2-605a, 브랜치 Jake0415/t-p2-605a). 계약 L2(마이그레이션 0010 — 제품 계약, 수정 5회 규칙).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 마이그레이션 0010_user_areas_hist_acts.sql: iam.user_areas(PK · FK · CASCADE/NO ACTION · 색인 · 권한 neodb_app SELECT/INSERT/DELETE · neodb_ro SELECT), doc_history_act_ck DROP · ADD가 기존 행을 깨지 않는지(기존 act 값 모두 포함), 데이터 지우는 변경 없음, _journal · snapshot과 일치, 되돌림 가능성.
- ‘할당 ⊂ 담당’ DB 제약을 두지 않은 근거(06 §7 · F7-04)가 타당한지, 그러면 서버가 어디서 검사해야 하는지 계약 설명에 있는지.
- 도우미 replaceUserAreas: 동시 실행 직렬화(사용자 행 FOR UPDATE) · 빠진 것만 지움 · by/at 유지 · 트랜잭션 전제. loadUserAreas 빈 입력 · 순서.
- domain APPR_SYS_ACTS · APPR_HIST_ACTS · 문구, rules daIds · bizIds 정규식 거르기(/취소|실패|단계 추가/)가 승인 셈을 정확히 하는지 — 문구 기반이라 깨지기 쉬운 곳, 새 act가 승인으로 잘못 세지는 경우.
- 조각 approvals.openapi.json ApprovalHistoryEntry.act enum 추가가 기존 클라이언트 · 생성물과 호환되는지.
- 시드(D-043 반영): seedTestAccounts가 catalog를 만들지 않는지, 다시 실행 시 시드 계정 할당 CASCADE 삭제가 의도인지.
- rbac:matrix 차이 0.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2605a-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
