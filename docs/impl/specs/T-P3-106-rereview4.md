역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-106-fix4.md(재리뷰 3 지적 요약 포함), docs/impl/specs/T-P3-003.md(13), 결정 D-056, docs/ux/15-rbac.md(41)
작업: T-P3-106 재리뷰 4 — git diff 6a894d1f..ca98ff71(수정 4만). worktree t-p3-106. apps/web.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 3)
- TP3106-R3-01 치명: me.id가 바뀐 첫 렌더에 이전 묶음 · 검토 행이 그려지고 useEffect 뒤에야 숨는다(ExcelImportPage.tsx:654).
- TP3106-R3-02 높음: 엑셀 신청 전 계정 확인이 공용 캐시를 먼저 갱신해, 늦게 온 다른 화면 409가 ‘같은 계정’으로 처리된다. 떠난 뒤 도착한 확인 응답도 캐시를 덮는다(ExcelImportPage.tsx:609 · actor.ts:144).
- TP3106-R3-03 높음: 잠금 화면이 검토 컴포넌트를 내릴 때 정리 함수가 대기 중 사유를 POST /fixes로 보낸다(ReviewStep.tsx:507).

## 볼 것
- 지적마다 고쳐짐 / 남음. 시험이 실제 실패를 잡는가(R3-01은 effect 전 첫 커밋을 검사하는가).
- 공용 session · actor 처리(다른 화면)의 동작이 바뀌지 않았는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-R4-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
