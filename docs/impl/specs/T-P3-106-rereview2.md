역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-106-review.md(재리뷰 1), 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-106-fix2.md, 목업 docs/ux/mockups/excel-import.html + assets/app.js(BH-excel-import-125 · 126), docs/ux/07-dict-excel-roundtrip.md(DX-16)
작업: T-P3-106 재리뷰 2 — git diff 998104c2..17c65d91(수정 2만). worktree t-p3-106. apps/web.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 이전 지적(재리뷰 1 높음)
- TP3106-R1-01: 같은 코드 그룹 변경을 다시 담으면 신청 본문이 이전 코드값을 보내거나 빠뜨린다(basket.ts:151).
- TP3106-R1-02: 사용자 바뀜 때 공통 셸이 첫 화면으로 옮기고 BH-126 [새로고침] 안내가 없다(ExcelImportPage.tsx:566).
- TP3106-R1-03: 일괄 보정 부분 저장 뒤 409면 부분 저장 안내를 삼킨다(ReviewStep.tsx:339).

## 볼 것
- R1-01 ~ 03이 고쳐졌는가(각각 고쳐짐 / 남음). 시험이 실제 실패를 잡는가.
- **공용 세션 모듈 회귀**: R1-02가 apps/web/src/session/actor.ts에 holdActorChange를 더했다. 엑셀 일괄 밖 화면의 사용자 바뀜 처리(첫 화면 이동 · 안내)가 그대로인지, 보류가 화면을 떠난 뒤 남지 않는지 본다.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.
- 조정자 판단(지적하지 않음): F-1066 · F-1072 · F-1073. typecheck 임시 설정은 F-397.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-R2-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
