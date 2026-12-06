역할: 계약 담당(scripts — 시험 기록 도구)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, .claude/skills/tdd-workflow
작업: T-P1-20 수정 4 — 재리뷰 3 높음 2건(TP120-02 잔여 · TP120-06) / D-022 덧붙임 1의 정의대로
난이도: L1
모델 · effort: claude-opus-5-5 · high   회차: 수정 4
worktree: t-p1-20(브랜치 Jake0415/t-p1-20, 이어서) — 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1`
기준 문서: **docs/impl/decisions/D-022-test-record-deferred-fixme.md ‘덧붙임 1’(정의 — 이번 수정의 기준)** · docs/impl/specs/T-P1-20.md · docs/impl/03-test-plan.md §2 G1
리뷰 결과: D:/project/r20rr3.txt

## 고칠 것
- [TP120-06] 높음 · scripts/trace-lib.mjs:609 — 수정 3이 `tasks`가 숫자 · 객체일 때 main의 trace:extract가 오류로 멈추던 것을 빈 배열로 바꿔 성공시킨다. **trace-extract · trace-check의 동작을 main과 똑같이 되돌린다**(오류 입력은 오류 그대로, 경고만 추가하는 것도 하지 않음 — 결과 · 종료 코드 · 출력 파일 동일). 공유 판정 함수가 필요하면 생성기 경로를 바꾸지 않는 순수 함수로 두고 test-record만 쓴다.
- [TP120-02] 높음 · scripts/test-record-lib.mjs:532 — 행 배정 없이 화면에 `phase: "P2"`만 두면 생성기가 작업을 자동 추가해 보류된다. 덧붙임 1대로: 원본 assign.json의 **행 항목(없으면 화면 항목 하나)**에 phase(뒤 단계)와 tasks(01-task-list의 작업 ID 문자열 1개 이상)가 **둘 다 명시**돼 있을 때만 보류. 생성기가 채운 값 · requirements.json의 tasks는 근거로 쓰지 않는다(지문 일치 확인 용도로만). 행 · 화면 섞어 조합 금지.

## 시험(RED 먼저)
1. 화면 phase만 · tasks 없음 → 보류 안 함. 2. 행 phase만 · tasks 없음(화면에 tasks 있어도) → 보류 안 함. 3. tasks에 없는 작업 ID → 보류 안 함. 4. tasks 숫자 · 객체 → trace:extract는 main처럼 오류(종료 코드 · 메시지 비교), test-record는 건너뜀. 5. 같은 정상 입력에서 main과 수정본의 requirements.json이 바이트 단위로 같은지(회귀). 6. 기존 GREEN 유지.

## 범위 · 금지
- 보류 조건을 넓히지 않는다. TP120-03 · 05 · F-255는 손대지 않는다.
- 자체 검사(tsc · lint · vitest) → trace:test(VITEST_MAX_FORKS=2, 빈 메모리 5GB 이상 확인) → test:record(수정4). **보류 수가 75에서 줄면 줄어든 행 ID 목록과 이유를 보고**(assign.json 수정은 하지 않음 — 범위 밖).
- 보고: worker_done에 고친 내용 · RED → GREEN · G1 기록 경로 · 판정 · 보류 수 변화.
