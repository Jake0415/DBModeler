역할: reviewer
먼저 읽기: 리뷰 기록 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-104-review.md(리뷰 1과 조정자 판정), 수정 1 지시서 C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/T-P3-104-fix1.md, 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-104.md, 목업 docs/ux/mockups/excel-import.html
작업: T-P3-104 재리뷰 1 — `git diff c5bbfea0..4c932a62`(수정 1만). worktree t-p3-104. apps/web excel-import + 시험.
모델 · effort: gpt-6.2-sol · medium (리뷰)
## 볼 것
- TP3104-01 ~ 08이 고쳐졌는지(각각 고쳐짐 / 남음). 특히 02(PUT은 ready · failed에서만, 읽는 중 폴링 뒤 전송, HEADER_MISSING은 파일 유지, 필수 열 빠짐 경고 + 흐리게), 03(discard 응답 뒤 복귀, 409 · 403 이유), 04(늦은 응답 무시), 05(POST /api/v1/dict-exports {kind, scope:blank} — 계약과 같은지), 07(저장 묶음 방식 잠금).
- 시험이 실제 실패를 잡는지(새 시험 9건 — 단언 약화 · 태그).
- 이번 수정이 만든 회귀만 새 지적(치명 · 높음). 그 밖은 ‘followup 후보’ 한 줄씩.
- **조정자 판단(지적하지 않음)**: 09(403 안내)는 followups. 빈 양식 E2E는 103 병합 뒤(F-987). worktree typecheck가 main 옛 dist를 보는 환경 문제.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3104-R1-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 12줄 이내. outcome: 치명 · 높음 0이면 succeeded.
