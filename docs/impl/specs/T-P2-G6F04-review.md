역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F04.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md, 목업 docs/ux/mockups/dict-grid.html + assets/app.js(목업 = 사양)
작업: T-P2-G6F04 리뷰 — 범위 `54862e0...fe58bb6`(worktree t-p2-g6f04, 브랜치 Jake0415/t-p2-g6f04). FE L3: 직접 등록(사전 그리드) 화면을 목업대로 다시 맞춤 — model.css #grid 선택자 · DictGridPage.tsx · grid.ts · dict-grid.css + 단위 시험. 합격 E2E(보강 dict-grid-g6b13) 67/70.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치: 키보드 · 열 구성 · 검사 · 붙여넣기 · 고치기 방식(?ids= · ?mode=basket) · 자동 저장 복원 · 실행 취소가 dict-grid.html 동작과 같은지(줄 근거로).
- 권한: `dict.request` 없는 계정의 숨김 · 흐리게 + 이유가 PERMS(packages/rules) 이름 그대로인지(하드코딩 금지), 조회 전용에서 쓰기 경로가 막히는지.
- 자료 안전: 자동 저장(브라우저 보관) · 바구니 반영(고침 · 새로 · 뺌)에서 다른 사용자 · 다른 종류 행을 덮어쓰거나 잃는 길, 요청 경합(늦게 온 응답이 최신 입력을 덮음), 추천 도메인용 상세 요청 30건의 실패 · 취소 처리.
- model.css `#grid` → `div#grid` 선택자 변경이 모델 화면 표 보기에 회귀를 만들지 않는지.
- 시험 강도: 새 단위 시험이 통과만 하는 시험이 아닌지 · 기다림 누락(경합) 흔적.
- 조정자 결정(지적하지 않음): 규칙 판정은 서버 dictionaryCheckItems 한 번(batch), 단어 분해는 화면에서(사전 검사 문맥 API는 G6F14 병합됨 — 연결은 뒤 회차) · 적용 범위 열은 화면 · 바구니 값만 · ‘사용처’ 열 ‘—’ · 합격 E2E 002 뒷부분(사전 화면 #bk-newform)은 G6F03 몫 · 080 · 084는 시험을 목업에 맞게 고침(장부 결정 행) · 013 · 014 · 코드 탭은 P3.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6F04-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
