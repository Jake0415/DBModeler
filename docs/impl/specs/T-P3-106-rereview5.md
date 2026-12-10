역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-106-fix5.md(재리뷰 4 지적 요약 포함), docs/impl/specs/T-P3-003.md(13), 결정 D-056, docs/ux/15-rbac.md(41)
작업: T-P3-106 재리뷰 5 — git diff ca98ff71..3d4b586d(수정 5만). worktree t-p3-106. apps/web.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 이전 지적(재리뷰 4)
- TP3106-R4-01 높음: /auth/me를 기다리기 전에 요청 계정 배열을 복사해, 확인 도중 도착한 409의 계정이 판정에서 빠진다(actor.ts:159).
- TP3106-R4-02 높음: 신청 전 확인에서 id가 같으면 역할 · 범위 변경을 버려 excel.viewall 회수가 반영되지 않는다(ExcelImportPage.tsx:642).

## 볼 것
- 지적마다 고쳐짐 / 남음. 시험이 실제 실패를 잡는가(겹친 409 · 같은 id 역할 회수).
- 공용 session · actor 처리(다른 화면)의 동작이 바뀌지 않았는가.
- 새 지적은 이번 수정이 만든 회귀(치명 · 높음)만 한다. 그 밖은 ‘followup 후보’로 한 줄씩 적는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3106-R5-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다.
- 이전 지적마다 고쳐짐 / 남음을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
