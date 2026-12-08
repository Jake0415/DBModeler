역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-707g.md, docs/ux/26-erd-excel-import.md §8-1(186줄), 목업 docs/ux/mockups/import-excel.html 720 ~ 740줄 + assets/app.js 2400줄 부근(goes · pick)
작업: T-P2-707g 리뷰 — 범위 `c6ec052...225f820`(worktree t-p2-707g, 브랜치 Jake0415/t-p2-707g). BE L2: 가져오기 취소 요약 숫자(F-648) — undoRemoveSet entities · relations 셈, dryRun · 실행 · IMPORT_PLAN_CHANGED · 감사 재생 응답.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 셈 단위가 목업 · 26 §8-1과 같은지(지울 것 = 엔터티 수, 함께 지워지는 관계 = 지우는 엔터티에 닿은 관계 — 누가 만들었든). 미리 보기와 실행이 같은 계산 하나를 쓰는지 · IMPORT_PLAN_CHANGED 비교(moved)가 셈 변경으로 깨지지 않는지.
- 실제 삭제 집합(collab에 보내는 removeIds)이 바뀌지 않았는지 — 숫자만 바뀌어야 한다. 남는 엔터티와 이어진 관계가 실제로 함께 지워지는지와 셈이 일치하는지.
- 결과 불명 재생(감사 after.result)과 이전 형식 기록의 호환.
- 시험 강도: 바뀐 단언이 의미를 잃지 않았는지.
- 조정자 결정(지적하지 않음): ImportUndo.tsx 요약의 ‘가져온 뒤 고친 항목 n’ 누락은 T-P2-FC1 몫. 계약 칸 이름 · 모양 그대로.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP707g-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
