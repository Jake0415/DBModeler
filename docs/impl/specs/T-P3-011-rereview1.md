역할: reviewer
먼저 읽기: 수정 지시 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-011-fix1.md
작업: T-P3-011 재리뷰 1 — `git diff 61dddb61..9036b50c`(수정 1만). worktree t-p3-011.
모델 · effort: gpt-6.2-sol · medium (재리뷰)

## 볼 것
- TP3011-01(같은 키 재응답 · 다른 본문 409의 근거) · 02(묶음 비교 키에 소속 엔터티) · 05(검색 열람 필터 순서)가 고쳐졌는지, 고친 부분이 새 회귀를 만들지 않았는지만 본다. 특히 지문 · 키가 서로 다른 본문을 같다고 보는 자리, 관계 등 다른 종류의 항목 키가 겹치는 자리, 조각 · domain · rules의 이름(itemKeys)이 맞는지.
- TP3011-03은 조정자가 기각했다(목업 app.js 1897 ~ 1898줄 stdJudge가 신청 먼저 — 목업이 사양). 04는 02와 함께 고쳤다. 다시 지적하지 않는다.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 것으로 적는다. 그 밖은 followup으로 한 줄.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 이전 지적 3건마다 ‘고쳐짐/안 고쳐짐’. 새 지적 접두 TP3011-R1-. 10줄 이내.
