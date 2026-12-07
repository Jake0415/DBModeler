역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 수정 2 지시서 docs/impl/specs/T-P2-010-fix2.md
작업: T-P2-010 재리뷰 2 — 범위 `ab8f968..2505702`(worktree t-p2-010, INSTALL.md §7 · compose-prod.test.ts)
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(CLAUDE.md 속도 규칙 1 · 도구 작업 마지막 회차)
- 이전 지적 TP2010-R01(방법 ① 원본 볼륨은 새 볼륨 복원 확인 뒤에만 정리) · R02(되돌리기 전환 전/후 구분) · R03(compose -p · --env-file · -f, 쓰기 중단 확인 뒤 덤프)가 고쳐졌는지 + 이번에 고친 부분만.
- 새 지적은 ‘치명’(데이터 손실로 이어지는 절차)이거나 이번 수정이 만든 회귀(높음)만 막는 실패, 그 밖은 ‘후속 후보’. 실제 실행 검증 없음은 지적하지 않는다(운영 리허설 P6 F-259).
금지: 파일 수정 · 커밋 · npm install · docker 명령 · trace:test · test:record. 읽기 · git diff · git show만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2010-S). outcome: 막는 실패 0이면 succeeded. 보고 전송(worker_done).
