역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-104-review.md(재리뷰 3과 조정자 판정), 수정 4 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-104-fix4.md, packages/rules의 mapHeaders
작업: T-P3-104 재리뷰 4 — git diff 2082ef38..4f5fd958(수정 4만). worktree t-p3-104.
모델 · effort: gpt-6.2-sol · high (리뷰)

## 볼 것
- TP3104-R3-01(= R2-01)이 고쳐졌는지(고쳐짐 / 남음): mappingOverrides가 서버 확정 매핑을 열 기준으로 되살려, 같은 키 후보 열이 둘인 파일에서 뒤 열 수동 연결이 다른 열 수정 뒤에도 미리보기 · 두 번째 PUT에 남는지. 지금 고른 키를 쥔 다른 확정 열을 푸는 규칙이 mapHeaders와 같은 결과인지.
- 가짜 서버가 rules mapHeaders를 그대로 불러 시험이 느슨하지 않은지.
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- 조정자 판단(지적하지 않음): vitest 실패 3건(예시 파일 028 · 자동 연결 표 032 · StrictMode 032)은 main 체크아웃 api-client dist(F-435 FormData 빠짐) 환경 문제 — 101 · 103 병합 뒤 다시 확인.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3104-R4-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적 ‘고쳐짐 / 남음’. 8줄 이내. outcome: 치명 · 높음 0이면 succeeded.
