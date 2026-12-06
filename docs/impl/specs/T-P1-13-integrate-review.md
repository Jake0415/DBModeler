역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-13 통합 고침 리뷰 — 시험 DB 지문 tdatmp pw_temp_until 제외 · 전역 workers 1 유지
난이도: L1
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 통합(D-014)
기준 문서: docs/impl/specs/T-P1-13-integrate.md · docs/impl/decisions/D-014*.md · docs/impl/03-test-plan.md §4
검토 대상: worktree t-p1-13(브랜치 Jake0415/t-p1-13) · 고침 범위 `git diff 587942b..7e424b1`(e2e/fixtures/scenario-db.ts · e2e/fixtures/scenario-db-fingerprint.spec.ts(새) · playwright.config.ts). 그 뒤 acaff75(main 병합, 충돌 없음) · b8862cc(시험 기록)
명령: `git diff 587942b..7e424b1 --stat` 뒤 필요한 파일만

구현자 요약: FINGERPRINT_SQL에서 tdatmp 행만 `row_to_json(u)::jsonb - 'pw_temp_until'`, 다른 행 · 열은 그대로. seedFingerprint(c)로 꺼냄. 새 시험은 트랜잭션 안 변경 뒤 항상 ROLLBACK — tdatmp 기한 변경 → 같음 · 다른 계정 기한 변경 → 다름 · tdatmp status/pw_temp/fails 변경 → 다름. RED 1 실패 · GREEN 3 통과. ci:e2e 2회(main 병합 뒤): 통과 148 · 실패 0 · 전역 오류 0 · S-13 13/13 · MS-error-7 통과.
조정자 답(지적하지 않음): test:record가 허용 MS fixme를 건너뜀으로 세는 것 · changedDuringRun 표시는 F-233 · F-251 후속. 전역 workers 1은 조정자 판정(분리 판 MS-error-4 경합).

중점: 지문 제외가 tdatmp 한 행 · 한 열로 좁은지(다른 계정의 pw_temp_until 변화나 tdatmp의 다른 열 변화는 여전히 잡는지), 13s의 새로 고침이 실제로 그 열만 바꾸는지, 시험이 ROLLBACK을 보장하는지(실패 경로 포함), 지문 함수 추출이 기존 호출처 동작을 바꾸지 않는지.

금지: 파일 수정 · 커밋 · npm install · 서버 실행 · e2e · trace:test 실행. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(새 ID TP113I-01부터). outcome: 막는 실패 0이면 succeeded.
