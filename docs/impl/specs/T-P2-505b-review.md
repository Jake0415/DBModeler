역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-505b.md, 시나리오 보고 docs/impl/reviews/T-P2-505-worker-report.md(버그 1 · 3 · 4)
작업: T-P2-505b 리뷰 — 범위 `7bc49fb...9245438`(worktree t-p2-505b, 브랜치 Jake0415/t-p2-505b). BE L2: S-16 표준 맞추기 결함 3건(importId = model_imports id · 미등록 행 빈 제안 · 적용 직후 머리 stale).
모델 · effort: gpt-6.2-sol · medium
## 중점
- importId: intake.batches id로 찾고 영역 · 버전 · 종류가 맞을 때만 요약. 다른 영역 id로 다른 영역 정보가 새지 않는지(존재 숨김), 없는 id · 옛 change_batches id → null.
- 미등록 행: 한글 · 원문 단어가 물리명 제안으로 나가지 않는지(목업 standardize.html 181줄). 적용 경로(rules afterOf)에서 빈 제안이 잘못 쓰이지 않는지.
- 적용 직후 stale: 머리 잠금(FOR UPDATE) · src_seq 비교 · markJudgeHead가 같은 트랜잭션인지, 502(판정 구축)가 이미 지은 새 머리를 되돌리지 않는지, 결과 불명 뒤 커밋 확인 경로.
- 권한: 가드 + 서비스 재검사 그대로인지(바뀐 곳 한정).
- 시험 강도: 통합 시험이 실제 DB 상태를 단언하는지, 기대값을 바꾼 2건(이름 판정 · TP2503b-06)이 목업 근거와 맞는지.
- 조정자 결정(지적하지 않음): 계약 문구(StdAlignImport · importId 설명) 갱신과 경고 수 칸은 계약 담당 후속 몫. 일반 편집 저장의 src_seq 앞섬은 502 몫.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2505b-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
