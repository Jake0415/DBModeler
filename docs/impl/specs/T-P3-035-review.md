역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-035.md, 결정 D:/project/DBModeler/docs/impl/decisions/D-094-p3-coverage-fill.md(6 · 덧붙임 1 · 2), D-070
작업: T-P3-035 리뷰 — 브랜치 Jake0415/t-p3-035(끝 커밋 169ad535). 볼 범위: `git diff main...Jake0415/t-p3-035`. worktree t-p3-035. 도구 작업(수정 2회까지).
모델 · effort: gpt-6.2-sol · medium (처음)
## 중점
- **trace-lib 변경(F-871 · F-898)**: phaseTaskLists · taskIds가 p<n>-task-list의 ‘작업 ID’ 열을 정확히 읽는지(다른 표 · 주석 줄을 ID로 잡지 않는지), flowsScreenRows가 02-flows ‘## 1. 화면 목록’ 표의 정의 행만 잡는지, 지문(inputFiles)에 단계 목록이 들어갔는지. 시험이 실제 실패를 잡는지.
- **assign.json 배정 정확성**: D-094 덧붙임 1 · 2 표와 어긋나는 행이 없는지(표본 20행 이상 대조), ‘P3:’ 묶음 이름 → T-P3 ID 치환이 p3-task-list 작업 범위와 맞는지, 같은 키 중복 · 단계보다 늦은 작업 배정이 없는지. 손으로 바꾼 줄 밖의 차이가 없는지(1864+ / 1637- 의 원인 — 줄 끝 · 서식 변경이면 지적).
- **반영하지 않은 행**(model-246 · approvals-090 · 117 · 119 · 120 · 123 · 127 · PN-12 · approvals-172 · PH-R02 · system-053 · model-435)의 판단이 결정 문서와 맞는지.
- **requirements.json**: trace:extract 결과 그대로인지(손 편집 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff · `node scripts/trace-check.mjs` · `npm run trace:extract`를 임시 사본에서 실행하는 것은 허용(worktree 파일을 바꾸지 않음). orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3035-, 파일:줄 · 문제 · 근거 · 제안. 20줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
