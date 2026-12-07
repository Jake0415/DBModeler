역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406.md(맨 끝 조정자 결정 포함), docs/impl/decisions/D-042-p2-406-603-port-before-collab.md
작업: T-P2-406 리뷰 — 범위 `a41acad...6b5d50f`(worktree t-p2-406, 브랜치 Jake0415/t-p2-406). FE L3(제품 — 수정 5회 규칙). 범위가 크다 — 막는 실패(치명 · 높음) 찾기에 집중하고, 작은 화면 차이는 낮음으로 짧게.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 쓰기 경로: 모든 문서 쓰기가 packages/model-doc `transactAtomic`(쓰기 검증)을 거치는지 — 우회(직접 Y.Map set · doc.transact)가 없는지. edits.ts의 쓰기 함수(renameEntity · setAttr · deleteAttr(del 표시) · setPositions · createEntity · 메모 등)가 model-doc 구조 · 검증 규칙과 맞는지, 지움이 del 표시인지(실제 삭제 아님).
- 권한: packages/rules PERMS model.edit(modeler · biz) · model.view, 범위(scope sys), 역할별 편집 / 흐리게 + 띠 + 요청 링크 / 숨김 + ‘조회 전용’, 범위 밖 → /error 403 need · what, 보관함 영역. 조회 전용에서 키보드 · 두 번 클릭 · 끌기로 쓰기가 일어나지 않는지.
- 되돌리기(UndoManager) 범위가 내 쓰기만인지(LOCAL origin), 되돌리기가 검증을 우회하지 않는지.
- 늦은 응답 · 주소 바뀜(?area=) 뒤 이전 영역 문서 · 상태가 섞이지 않는지, 컴포넌트가 사라질 때 Y.Doc · Worker(elkjs) · 구독 정리.
- 보안: 사용자 입력(엔터티 · 속성 · 메모 이름)이 HTML로 해석되지 않는지(BH-model-497), dangerouslySetInnerHTML 유무.
- 화면 동작이 목업 docs/ux/mockups/model.html + assets/app.js와 맞는지 — ‘구현’으로 보고한 BH 행 중 표본(만들기 143 · 149 · 151 · 153, 지움 216 ~ 219, 키보드 220 ~ 222, LOD 230 ~ 237, 자동 배치 105 ~ 107).
- 시험이 실제 동작을 확인하는지(jsdom 가짜 크기로 거짓 통과하지 않는지), memoryPort · catalog 가짜 서버가 계약과 맞는지.
- 공용 변경: apps/web/src/shell/Toast.tsx(actions — 하위 호환인지) · App.tsx 분기 · session-gate.test.ts 수정이 검증 내용을 약하게 하지 않았는지.
- 이미 넘긴 것(지적하지 않음): 실제 collab 연결(406w) · 관계 · 보기 · 논리/물리 · 제약 탭(406c · 406g) · 확정 신청 꽂기(603w) · 준수율 · 상태 점 · 분류(504 · P5) · 계약 없는 칸(속성 기본값 · 메모 작성자 · 용어 신청 중 · 삭제된 영역) · transactAtomic 비용(F-466 — 조정자 기록) · 아이콘 대신 글자 기호.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2406-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
