역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406g.md
작업: T-P2-406g 리뷰 — 범위 `16dad0f...24d8180`(worktree t-p2-406g, 브랜치 Jake0415/t-p2-406g). FE L2(표 보기 PN-31G · 사전 탭 PN-32 · 다이어그램 보기 DG-R01 · 트리 연동 · 트리 명령 · Ctrl+F, 메모리 포트 위).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업(docs/ux/mockups/model.html · assets/app.js — 작업자 보고의 줄 번호)과 동작 · 문구 · 권한 일치: 편집 명령 숨김/흐리게+이유(R-17), 조회 전용 표(tview), 트리 명령 이어받기.
- 표 보기: 찾기(IME 조합 중 안 그림) · 바꾸기 · 일괄 줄 · 300행씩 · 한 되돌리기(edits.setAttrs 한 transactAtomic).
- 사전 탭 끌어 놓기(MD-50): 이름 · 물리명 · 도메인 · 타입 적용이 406 용어 적용 규칙과 같은지.
- 보기(ViewSnap): useViewState · itemsInView · 끌기 위치가 지금 보기에 기록(이전 'all' 고정 버그 수정) · 새 엔터티를 지금 보기에 배치 · ?view= 주소.
- ModelPage.tsx 연결이 406 동작(캔버스 · 되돌리기 · 자동 배치)을 깨지 않는지 — 회귀 위주.
- 접근성: 키보드 · 초점 복원 · aria.
- 조정자 결정(지적하지 않음): ① 보기에서 빼기 = pos Y.Map 키 제거 허용(pos는 위치 표 — F-474의 항목 맵 delete 금지와 다름). ② 계약 칸이 없어 못 덮은 BH(078 ~ 080 · 371 · 372 · 380 · 382 · 408 · 073)는 F-497. ③ setAttrs는 apps/web 안에 둔다. ④ worktree 카탈로그 빈 상태 · 브라우저 미확인(환경). login BH-login-028 단독 통과(F-479 계열).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406g-). 보고는 60줄 이내로. outcome: 막는 실패 0이면 succeeded.
