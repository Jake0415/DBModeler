역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-106-review.md(재리뷰 2), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-106-fix3.md, docs/impl/specs/T-P3-003.md(13 — 공용 사용자 바뀜 처리), docs/ux/15-rbac.md(41 excel.viewall) · 결정 D-056, 목업 excel-import.html + assets/app.js(BH-excel-import-126)
작업: T-P3-106 재리뷰 3 — git diff 17c65d91..6a894d1f(수정 3만). worktree t-p3-106. apps/web.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 2 치명 1 · 높음 2)
- TP3106-R2-01 치명: 계정이 바뀐 뒤에도 이전 계정의 묶음 · 검토 행이 보인다(ExcelImportPage.tsx:1335).
- TP3106-R2-02 높음: 다른 화면에서 보낸 쓰기의 409가 엑셀 화면 진입 뒤 오면 엑셀이 가로챈다(ActorMismatchWatch.tsx:33).
- TP3106-R2-03 높음: 업로드가 사용자 불일치로 거절된 뒤 [다음]을 다시 누르면 남은 파일을 새 계정으로 올린다(ExcelImportPage.tsx:352).

## 볼 것
- R2-01 ~ 03이 고쳐졌는가(각각 고쳐짐 / 남음). 사용자 바뀜 부류가 한 상태로 닫혔는가.
- **공용 세션 모듈 회귀**: actor.ts watchActorFetch(origin) · ActorMismatchWatch actorChangeHolderFor가 다른 화면의 사용자 바뀜 처리(T-P3-003)를 바꾸지 않는가. 화면을 떠나면 등록이 풀리는가.
- 바뀜 상태에서 막은 쓰기 진입점에 빠진 것이 없는가. 시험이 실제 실패를 잡는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-R3-을 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
