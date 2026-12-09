역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F07.md, 목업 docs/ux/mockups/system.html · ddl.html · settings.html · assets/app.js(목업 = 사양)
작업: T-P2-G6F07 리뷰 — `git diff aa8311bb..4ec43cbc`(커밋 706f819a · d8376d17 · cac8cf66 · 4ec43cbc). worktree t-p2-g6f07.
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **권한 · 노출**: 담당 후보 · 무담당 경고 판정(Admin iamListUsers · 모델러 modelVersionsListCcCandidates → canUser(model.edit))이 권한 없는 사용자에게 다른 사용자 목록을 부르게 하거나 403을 오류 화면으로 만드는 길, PERMS 밖 판정, 흐림+이유 패턴(D-070 2).
- **사용자 바뀜 재확인**(system-012 · 026): 실행 직전 authGetMe 실패 · 지연 때 동작이 막히거나 두 번 실행되는 길.
- **DDL**: 물리 트리 publishTree · leaveTree(떠날 때 비움 — 다른 화면 트리를 지우는 길), 기준 선택의 이전 확정본(볼 수 없는 문서 번호 노출), 기본 영역(area 없음 → 편집 가능한 첫 영역) 판정과 404 처리.
- **설정**: 기관 정보 읽기 전용(저장 계약 없음) · 시스템 탭 .pane.on 수정이 다른 탭 표시를 깨는지.
- **시험**: 새 단위 시험이 결과를 직접 단언하는지, 목업과 다른 문구.
- 조정자가 아는 것(지적하지 않음): BE noEditor 미구현(F-728) · DDL-027 스키마(G6F10) · ST-R02 시험 #sr-ok(G6B16 시험 몫) · SC-40 나머지 묶음(P4).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 근거 줄 · 실패 상황(접두 TPG6F07-). 보고는 60줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
