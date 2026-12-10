역할: reviewer
먼저 읽기: 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-504.md · 같은 폴더 T-P3-505.md, 목업 docs/ux/mockups/outputs.html
작업: T-P3-504(산출물 E2E) + T-P3-505(결함 2건 수정) 리뷰 — `git diff origin/main...HEAD`(커밋 f724c21d · fd11ebea). worktree t-p3-504.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 준수검사 엔터티별 값(generators.ts complianceSheets): 요약과 같은 함수로 세는지, 예외 · 비대상 · 속성 없는 엔터티에서 맞는지, 큰 모델에서 느려지지 않는지(엔터티마다 전체를 다시 세는지).
- 공식 ERD 쪽 수(erd-render.ts · print-erd.css): 화면이 알린 수와 다르면 실패로 끝내는 것이 여러 쪽 정상 산출물을 잘못 막지 않는지.
- E2E: 실제 파일 내용을 단언하는지, 다른 시험이 남긴 자료에 흔들리지 않는지, DB 직접 insert 없음, 추적 태그가 실제 단언과 맞는지.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3504-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내.
