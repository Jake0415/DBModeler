역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P1-F083.md
작업: T-P1-F083 수정 1 — test:record가 통합 실행 사실 없음 · 0건 · 건너뜀에서 통과 요약을 만들지 않게, 실패 요약이면 종료 1
난이도: L1
모델 · effort: claude-opus-5-5 · high (수정 1 = effort 한 단계 위)   회차: 수정 1
기준 문서: docs/impl/03-test-plan.md §0-2(건너뜀 · 실행 안 함 = 통과 아님) · §6-1
범위(쓰기 허용 경로): scripts/test-record.mjs · scripts/test-record-lib.mjs · scripts/trace-runner.mjs · scripts/test/** · docs/impl/test-runs/(이 회차 G1 요약)
의존 · 이어받기: 같은 worktree t-p1-f083 · 브랜치 Jake0415/t-p1-f083 · 직전 검토 SHA dbbfcc5. npm install · package.json · lock 금지.
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(리뷰 — 막는 지적, 채택):
- [TPF083-01] 높음 · scripts/test-record.mjs:38 · 60 — trace:test가 통합 실행 사실 파일 누락으로 종료 1이어도, test:record는 러너 종료 코드와 결과 JSON만 읽어 통과 요약을 만들 수 있다. 통합 결과 0건도 막지 않는다(scripts/test/test-record.test.ts:329가 빈 통합 결과를 통과로 단언). 실패 요약을 저장해도 명령은 종료 0. 고칠 것: test:record가 **필수 러너(vitest · integration)마다** 이번 실행의 실행 사실 파일 있음 · 시험 1건 이상 · 건너뜀 · todo · 실행 안 함 0을 스스로 확인(trace-runner의 판정 함수를 다시 써서 trace:test · trace:check와 같은 규칙) → 하나라도 어기면 판정 ‘실패’ 요약(이유 줄 포함)을 저장한 뒤 **종료 1**. 통과 요약일 때만 종료 0. 빈 통합 결과를 통과로 단언하는 기존 시험은 실패 기대로 바꾼다. 회귀 시험: 통합 실행 사실 없음 · 통합 0건 · 건너뜀 1 · todo 1 · 단위 0건 · 정상(통과 · 종료 0).
- 고치지 않음: [TPF083-02] 중간(같은 밀리초 실행 폴더 공유) → F-162. [TPF083-03] 기각(조정자가 준 검토 범위 기준점 잘못 — progress.md는 이 브랜치가 바꾸지 않음).

완료 기준:
- 회귀 시험 RED → GREEN · `npx vitest run scripts/test` 통과 n · 실패 0 · 건너뜀 0 · 바뀐 파일 줄 커버리지 80%
- 직접 확인(발췌를 보고에, 임시 변경은 되돌림): ① 최근 실행 폴더의 vitest-integration-tasks.json을 임시로 옮긴 뒤 test:record → 실패 요약 + 종료 1(만든 요약 파일은 지우고 커밋하지 않음) ② 깨끗한 실행에서 종료 0
- `npm run lint` 0 · `npm run build` 0 · `npm run ci` 0
- G1 요약: 깨끗한 트리 `npm run trace:test` → `npm run test:record -- --task T-P1-F083 --gate G1 --round 1 --model "claude-opus-5-5 · high"` → 요약 두 파일 커밋 · 경로를 보고에
금지: 범위 밖 파일 · npm install · package.json · lock · apps/* · packages/* · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
