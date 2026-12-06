역할: 계약 담당(scripts — 시험 기록 도구)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, .claude/skills/tdd-workflow
작업: T-P1-20 수정 3 — 재리뷰 2 높음 1건(TP120-02 잔여) / test:record 뒤 단계 배정 fixme 보류(D-022)
난이도: L1
모델 · effort: claude-opus-5-5 · high   회차: 수정 3
worktree: t-p1-20(브랜치 Jake0415/t-p1-20, 이어서) — 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`
기준 문서: docs/impl/specs/T-P1-20.md · docs/impl/decisions/D-022-test-record-deferred-fixme.md · docs/impl/03-test-plan.md §2 G1
리뷰 결과: D:/project/r20rr2.txt(TP120-03은 해결)

## 고칠 것 — [TP120-02] 높음 · scripts/test-record-lib.mjs:512 부근
- 문제: assign.json이 없으면 보류를 막지만, 항목 값이 무효(예: `rows.MS-approvals-1: 1` 같은 숫자 · 빈 문자열 · 알 수 없는 단계)이면 놓친다. 추적표 생성기(scripts/trace-extract.mjs:143)는 무효 행 값에서 화면 기본값(P2)으로 넘어가고 지문도 일치해, 그 fixme가 보류로 집계된다.
- 고칠 방향: 보류 후보마다 **원본 배정 항목(rows의 행 값, 행이 없으면 screens의 화면 값)이 유효한 뒤 단계 배정일 때만** 보류. 그 후보에 걸린 행 값 · 화면 값이 무효(형식 · 단계 문자열이 trace-check와 같은 해석으로 읽히지 않음)면 보류하지 않고 건너뜀(실패)으로 세며 deferredOff에 이유를 남긴다. 유효성 해석은 trace-extract · trace-check와 같은 함수를 공유한다(따로 만들지 않기).
- 시험(RED 먼저): ① 무효 행 값(숫자 1 · 빈 문자열 · 'P9' · 객체)이 있는 assign.json으로 **추적표를 실제로 다시 만들어** 지문이 일치하는 상태에서 그 fixme가 보류되지 않는 회귀 시험 ② 무효 화면 값 ③ 유효 행 값이 무효 화면 값보다 우선하는 경우(유효 행이면 보류 허용) ④ 기존 GREEN 20 유지.

## 범위 · 금지
- 보류 조건을 넓히지 않는다. TP120-05 · F-255는 범위 밖.
- 자체 검사(tsc · lint · vitest) → trace:test(메모리 부족 대비 VITEST_MAX_FORKS=2) → test:record(수정3) 기록. 보류 수가 75에서 바뀌면 이유를 보고에 적는다.
- 메모리: 빈 메모리 4 ~ 5GB. 다른 worktree(T-P1-15a)도 무거운 실행을 한다 — trace:test 전에 빈 메모리 5GB 이상인지 확인하고, 메모리 부족으로 멈추면 한 번만 다시 돌린다.
- 보고: worker_done에 고친 내용 · RED → GREEN · G1 기록 경로 · 판정.
