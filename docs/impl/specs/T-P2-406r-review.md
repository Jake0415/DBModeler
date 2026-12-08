역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 지시서 docs/impl/specs/T-P2-406r.md(조정자 덧붙임 포함), 결정 docs/impl/decisions/D-049-p2-406w-collab-wiring-scenarios.md · D-051-p2-406w-406r-open-questions.md, 목업 docs/ux/mockups/model.html 2220 ~ 2238 · 2271줄 근처(필요한 줄만)
작업: T-P2-406r 리뷰 — 범위 `5fe4ed1...4448b3e`(worktree t-p2-406r, 브랜치 Jake0415/t-p2-406r). FE L3: 복구 사본 저장소(IndexedDB) · 406w 손잡이 연결(keepSource · markKept · kept 전환) · 이동 가로채기 · 복구 띠 · 3자 비교 · 만료 정리 · 지운 항목 · 가져오기 취소 · 작업본 기록(포트 + 가짜, 실제 메뉴 숨김) · 마이페이지 복구 사본 탭.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 데이터 손실: 406w 원칙(현재 연결의 ACK만 저장 증거, 나머지는 보관)을 이 작업이 깨지 않는지. 보관 실패 · 사생활 모드(IndexedDB 없음) · 보관 중 이동 · 다시 열기에서 편집이 조용히 사라지는 경로가 없는지. 저장소 키(사용자 · 영역 · 버전 · 열기 id)가 다른 사용자 · 다른 버전 사본을 섞지 않는지.
- 3자 비교 · 적용: 서버본 ≠ base(changed)일 때 덮어쓰기 없이 비교 먼저인지, 종속 행 규칙(엔터티를 빼면 딸린 속성 · 관계도), 적용이 일반 편집 경로(권한 · 잠금 · 406w 세션)를 지나는지. locked(검토 중)는 비교만인지.
- 이동 가로채기: 목업 2220 ~ 2238(묻지 않고 이동 · 확인 창 · 머무르기 초점 복귀 · Esc)과 같은지. 
- 권한: model.view만 있는 사람 · 잠금 상태에서 복구 적용 · 지운 항목 되살리기 · 가져오기 취소가 막히는지(숨김 · 흐리게+이유).
- 시험 강도: 새 시험 49건이 실제 동작을 단언하는지(숨은 skip · 통과만 하는 시험 없음). 406w 시험 9건 수정(store.ready 뒤 보관됨 표시)이 기대값을 약하게 바꾼 것이 아닌지.
- 조정자 결정(지적하지 않음): 516 완전히 지우기 숨김(F-529). 작업본 기록 실제 연결은 406kb · 406kc 뒤(지금 포트 null · 메뉴 숨김). 520 변경자 이름 · 사용자 이름 조회 없음(F-530). #rc-n 배지를 탭 글자로 대신. 목업 나란히 비교 · E2E는 706 · 707b.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406r-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
