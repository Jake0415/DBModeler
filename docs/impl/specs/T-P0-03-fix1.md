역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-03.md
작업: T-P0-03 수정 1 — 동적 제목 it.fails 놓침 · 근거 없는 제외 판정의 함수 ↔ CLI 불일치
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 상향)   회차: 수정 1
기준 문서: 원래 지시서 할 일 1 · 2 · 4 · 5 · docs/impl/03-test-plan.md §0-2 · §0-7 · §2 G6 ⑥
범위(쓰기 허용 경로): scripts/trace-check.mjs · scripts/trace-lib.mjs · scripts/test/trace-check.test.ts
의존 · 이어받기: 같은 worktree t-p0-03 · 브랜치 Jake0415/t-p0-03 · 직전 검토 SHA e8b3e8e. main을 합치지 않는다(조정자가 병합 때).
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(막는 지적 — 리뷰 Sol medium, 채택):
- [TP003-01] 높음 · scripts/trace-check.mjs:66 — 제목을 변수로 넘긴 `it.fails(title, …)` · `test.fail(...)`은 정적 수집에서 빠지고, 예상대로 실패하면 vitest JSON에 passed로 남아 end 관문이 거짓 통과할 수 있다. 시험이 정적 선언을 직접 주입해 실제 수집 경로를 확인하지 않는다. 근거: 지시서 1 · 5, 시험 계획 §0-2.
  고칠 것: 판정을 놓치지 않게 — ① 실행 결과에서 예상 실패를 알 수 있으면 그걸 쓰고(vitest JSON · 리포터가 주는 정보 확인), ② 그렇지 않으면 **제목을 정적으로 알 수 없는 `.fails` / `.fail` 선언(it · test, 수식어 사슬 포함)이 하나라도 있으면 end 관문 실패**(파일 · 줄 · ‘제목 확인 불가’ 이유). 실제 수집 경로(시험 파일 글 → 수집 함수)를 타는 회귀 시험을 더한다 — 정적 선언 목록을 손으로 주입하는 시험만으로는 안 된다.
- [TP003-02] 높음 · scripts/trace-check.mjs:234 — 단위 시험은 ‘범위 밖(P6) exempt-no-decision은 P1 end에서 무시’를 단언하는데 CLI는 공통 `always` 목록으로 다시 넣어 P1 end를 막는다(함수 ↔ CLI 불일치). 근거: 지시서 2 · 4 · 5, 시험 계획 §2 G6 ⑥.
  **조정자 방향(판정)**: 근거(결정 ID) 없는 제외 `exempt-no-decision`은 start 관문과 같이 **어느 단계 행이든 start · end 모두 실패**로 둔다(시험 계획 §0-7 — 결정 ID 없는 제외는 목업 장치 말고는 허용 안 됨, 단계와 무관하게 고쳐야 할 데이터 오류). 범위 판정은 **승인 대기 `exempt-pending`에만** 쓴다(범위 P1 ~ Pn 안이면 실패 · 밖이면 무시 · 단계 없는 행은 P6). CLI를 기준으로 판정 함수와 단위 시험을 맞추고, 판정을 한 함수로 모아 CLI가 그 함수 결과만 쓰게 해(같은 규칙이 두 곳에 있지 않게) 뒤 단계 행을 넣은 P1 end · 그 단계 end 사례로 시험한다.
- 이번에 고치지 않는 것: [TP003-03] 중간(같은 파일의 다른 describe에 같은 제목 → 한 건으로 셈) → 후속 F-068. 같은 함수를 고치며 자연스럽게 풀리면 보고에 적는다.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · 판정 함수 파일 줄 커버리지 80% 이상
- 직접 확인(출력 발췌를 보고에, 임시 파일 · 실행 폴더는 지움): 임시 시험 `const t = '...'; it.fails(t, () => { throw new Error() })` → `npm run trace:test -- --allow-dirty` → `trace:check --phase P1 --gate end`가 그 이유로 실패
- `npm run trace:check -- --phase P1 --gate start` 통과(지금과 같음) · `--gate end --report` 보고 항목 확인(coverage.md 변경은 커밋하지 않음)
- `npm run build` exit 0(apps/api TS2307이면 `cmd /c mklink /J apps\api\node_modules D:\project\DBModeler\apps\api\node_modules` → 끝나기 전 `cmd /c rmdir apps\api\node_modules`)
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:check -- --phase P1 --gate start · … --gate end --report. lint = 없음. test:record = 없음(T-P0-05 전).
금지: 범위 밖 파일 · coverage.md · assign.json · requirements.json 커밋 · 목업 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 바뀐 판정 규칙 표(상태 × start/end × 범위 안/밖).
Placement: this machine (local), the user named it.
