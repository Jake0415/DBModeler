역할: reviewer
먼저 읽기: 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-038.md, docs/impl/followups.md의 F-970 · F-971 · F-972 행, 결정 D-091(덧붙임 13), docs/impl/03-test-plan.md(미룬 항목 확인), 목업 docs/ux/mockups/dictionary.html + assets/app.js(사전 부분)
작업: T-P3-038 리뷰 — git diff main...ee668b31(이 작업 한 커밋). worktree t-p3-038. e2e · scripts/states-gen.mjs · scripts/test/states-gen.test.ts.
모델 · effort: gpt-6.2-sol · medium (리뷰)

## 볼 것
- 바꾼 단언이 목업 · 동작 목록과 맞는지(시험을 앱에 맞춰 느슨하게 만든 곳이 없는지 — 건수 · 순서 · 문구 단언을 지우거나 약하게 한 곳).
- 푼 fixme(BH-dictionary-213 · 219 · 031 · 032 · 040 · 041 · 042 · 045 · 216 · MS-dictionary-1)가 실제 동작을 단언하는지, 시험 자료를 DB 직접 insert 없이 만드는지.
- 남긴 fixme(DEFECT 039 · 043)의 이유 · 재현이 맞는지.
- states-gen mergedTasks · phaseTasksMerged 규칙이 맞는지(병합 안 된 작업의 상태를 돌리지 않는지), 생성물 차이가 MS-dictionary-1 두 줄뿐인지.
- 조정자 판단(지적하지 않음): scripts/test/states-gen.test.ts를 함께 고친 것은 채택. S-18 판정(775) 실패 1건은 모델 · 표준 맞추기 흐름 차이로 followup. model-g6b03 189 · req-g6b16-c PN-38은 환경 불안정.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3038-, 파일:줄 · 문제 · 근거 · 제안. 10줄 이내. outcome: 치명 · 높음 0이면 succeeded.
