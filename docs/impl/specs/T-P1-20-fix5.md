역할: 계약 담당(scripts — 시험 기록 도구)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, .claude/skills/tdd-workflow
작업: T-P1-20 수정 5(마지막) — G1 실패(보류 75 → 27) 해소 / D-022 ‘덧붙임 2’대로 묶음 이름 배정 인정
난이도: L1
모델 · effort: claude-opus-5-5 · high   회차: 수정 5
worktree: t-p1-20(브랜치 Jake0415/t-p1-20, 이어서) — 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`
기준 문서: **docs/impl/decisions/D-022-test-record-deferred-fixme.md ‘덧붙임 2’(이번 기준)** · 덧붙임 1 · docs/impl/03-test-plan.md §2 G1 · scripts/trace-check.mjs:136 ~ 138(묶음 해석 — 같은 규칙)
앞 보고: D:/project/r20fix4-report.md(줄어든 47행 목록)

## 고칠 것
- scripts/test-record-lib.mjs assignBasisOf: 원본 항목의 tasks 각 항목이 ⓐ 01-task-list 작업 ID 또는 ⓑ `Pk:<비어 있지 않은 이름>`이고 k가 그 항목 phase와 같을 때 유효. 1개 이상 · 무효 섞이면 보류 안 함. phase > 현재 단계 조건 · 행 항목 우선(없으면 화면 항목 하나) · 생성기 값 무시는 그대로.
- trace-lib · trace-extract · trace-check는 손대지 않는다(main과 같음 유지).

## 시험(RED 먼저)
1. 묶음 이름만(phase P3 · tasks ['P3:…']) → 보류. 2. k가 phase와 다름(phase P3 · 'P4:…') → 보류 안 함. 3. 'P3:' 이름 빈 것 → 보류 안 함. 4. 작업 ID와 묶음 섞임(모두 유효) → 보류. 5. 유효 + 무효 섞임 → 보류 안 함. 6. 기존 GREEN 55 유지 · main 비교 시험 유지.

## 범위 · 금지 · 메모리
- 보류 조건을 덧붙임 2보다 넓히지 않는다. TP120-03 · 05 · F-255 손대지 않음.
- **메모리:** T-P1-15a가 지금 망 분리 확인(약 35 ~ 40분)을 돌린다. 구현 · 단위 시험(scripts만, VITEST_MAX_FORKS=2)은 바로 해도 되지만, **trace:test는 빈 메모리 6GB 이상이 될 때까지(또는 40분) 기다린 뒤** 돌린다. 메모리 부족으로 멈추면 한 번만 다시.
- 자체 검사(tsc · lint · vitest) → trace:test → test:record(수정5). 보류가 75가 아니면 차이 행과 이유를 보고.
- 보고: worker_done에 고친 내용 · RED → GREEN · G1 기록 경로 · 판정 · 보류 수.
