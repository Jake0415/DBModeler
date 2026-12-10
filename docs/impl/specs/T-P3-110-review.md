역할: reviewer
먼저 읽기: 지시서 docs/impl/specs/T-P3-110.md, 완료 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-110-report.md, 결정 docs/impl/decisions/D-104-p3-106-accept.md
작업: T-P3-110 엑셀 일괄 화면 후속 리뷰 — `git show abb346bc`(커밋 하나). worktree t-p3-110.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- F-1090: 첫 /auth/me로 excel.viewall 회수를 안 순간부터 다른 사람의 업로드가 어떤 길로도(단계 이동 · 다시 불러오기 · 이어서 작업 · 주소) 보이지 않는지. 사람이 바뀐 경우의 기존 막음이 느슨해지지 않았는지.
- F-1091(actor.ts · ActorMismatchWatch): 실제로 사람이 바뀌었는데 이동 · 초기화를 놓치는 길이 생기지 않았는지(공용 판정이라 모든 화면에 영향). 헤더 없는 409를 캐시 계정으로 판정할 때 캐시가 비었거나 다시 읽는 중인 경우.
- F-1084 · F-1086 · F-1074: 저장 순서 · 사유 유실(칸을 떠나기 전에 화면을 닫거나 단계를 옮길 때)이 생기지 않았는지.
- 시험이 실제 실패를 잡는지, 기존 단언이 낮아지지 않았는지.
- 조정자 판단(지적하지 않음): 6단계 [모두 보기] · [접기]는 채택(목업은 모든 행을 한 번에 적음).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3110-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내.
