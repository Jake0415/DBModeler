역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-039.md, followups F-1068, 목업 docs/ux/mockups/dictionary.html(283 ~ 300) + assets/app.js(BH-dictionary-036 · 051)
작업: T-P3-039 리뷰 1 — git diff 84693652..b70c7048. worktree t-p3-039. apps/web · e2e.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 칩 건수(필터 전 전체, 원본 폐기 포함)와 목록 건수(원본 폐기 제외)가 목업과 같은가. orgEmpty 의미가 그대로인가.
- e2e BH-dictionary-036 기대를 13,171로 바꾼 것이 목업 286과 맞는가.
- 작업자 질문: 같은 파일 BH-dictionary-051(283줄)이 상태 건수를 원본 폐기 포함으로 기대한다. 이번 수정 뒤 맞는지, 틀리면 어느 쪽(앱 · 시험)이 틀린지 판정한다.
- 시험이 실제 실패를 잡는가.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기와 git diff만 한다. orca 명령은 쓰지 않는다.

보고:
- 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’.
- 지적마다 접두 TP3039-를 붙이고 파일:줄 · 문제 · 근거 · 제안을 적는다. 8줄 이내.
- outcome: 치명 · 높음이 0이면 succeeded.
