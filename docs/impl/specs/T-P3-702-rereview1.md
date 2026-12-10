역할: reviewer
먼저 읽기: 수정 지시 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/702fix1.txt, 수정 보고 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-702-fix1-report.md
작업: T-P3-702 재리뷰 1 — worktree t-p3-702. ① 수정: `git show a9eebb26` 전체 ② 병합에서 손으로 고친 것: `git show 4ff604f0`(합친 충돌 자리 — apps/worker/src/jobs/index.ts, job.done을 더한 apps/worker/src/jobs/dict-batch.ts와 그 시험). 생성물(openapi.json · api-client generated)은 보지 않는다.
모델 · effort: gpt-6.2-sol · medium (재리뷰)

## 볼 것
- 이전 지적 TP3702-01(치명) · 02(높음) · 03이 고쳐졌는지, 고친 부분이 새 회귀를 만들지 않았는지. 특히 세션 재확인과 쓰기 사이에 다시 기다리는 자리가 없는지, resync로 알림이 사라지지 않는지(버린 신호가 반드시 resync로 이어지는지).
- 병합: 사전 엑셀 보류 해제 · 판정 깨우기 · 결재 알림 셋이 모두 불리는지, 하나가 실패했을 때 outbox 재시도가 조용히 성공 처리되지 않는지. job.done이 상태 트랜잭션과 함께 커밋 · 되돌려지는지, 받는 사람이 묶음 주인뿐인지.
- 새 지적은 ‘치명’이거나 이번 수정이 만든 회귀(높음)일 때만 막는 것으로 적는다. 그 밖은 followup으로 한 줄. 04 · 05 · 06은 followups다(다시 지적하지 않음).

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 이전 지적 3건마다 ‘고쳐짐/안 고쳐짐’. 새 지적 접두 TP3702-R1-. 10줄 이내.
