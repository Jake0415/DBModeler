역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 지시서 docs/impl/specs/T-P2-303-fix1.md
작업: T-P2-303 재리뷰 1 — 커밋 ca6b0e6(worktree t-p2-303). 변경 보기: `git diff ca6b0e6~1 ca6b0e6`(앞의 origin/main 병합 커밋 ad04838은 보지 않는다)
모델 · effort: gpt-6.2-sol · medium
## 범위(속도 규칙 1)
- 이전 막는 지적 5건(TP2303-01 · 02 · 03 · 04 · 06)과 F-416 · TP2303-09가 고쳐졌는지만: 업로드 ~ 미리보기 응답의 차례 번호 검사 · 읽는 중 대상 잠금 · 미리보기는 묶음 id · rev가 같을 때만, 계획 조회 실패면 안내 + [다시 시도] + [가져오기] 막음 · 버리기 결과 확인(409면 최신 rev로 재시도, 실패면 앞 묶음 유지) · 쓰기 403 FORBIDDEN_SCOPE → /error · 가짜 서버가 planSeq · rev · undo seq 검사 + 409 세 갈래 시험 · ACT_KIND 네 act = model + E2E가 네 동작 각각 확인.
- 새 지적은 치명이거나 이번 수정이 만든 회귀(높음 — 정상 파일 고르기가 막히는지, 잠금이 풀리지 않는지, 버리기 재시도가 반복되는지, 정상 미리보기가 낡음으로 보이는지 등)일 때만 막는 실패로 적고, 그 밖은 참고로 적는다.
- 05(F-443) · 07(F-444) · 08(F-445)은 넘겼으니 보지 않는다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2303-R1-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
