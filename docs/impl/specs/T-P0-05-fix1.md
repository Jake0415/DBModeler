역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-05.md, 루트 SECURITY.md §3.6 · §4
작업: T-P0-05 수정 1 — 요약 비밀 값 · 경로 누출(보안 confirmed) · flaky 첫 실패 지움 · test:report 이력 실패를 성공으로
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 상향)   회차: 수정 1
기준 문서: docs/impl/03-test-plan.md §6-1 · §2 G6 ⑤ · §5 · 원래 지시서 할 일 4 · 5 · SECURITY.md
범위(쓰기 허용 경로): scripts/test-record-lib.mjs · scripts/test-record.mjs · scripts/test-report.mjs · scripts/test/test-record.test.ts (그 밖은 원래 지시서와 같음 — package.json · lock은 바꿀 필요가 없어야 한다)
의존 · 이어받기: 같은 worktree t-p0-05 · 브랜치 Jake0415/t-p0-05 · 직전 검토 SHA 638b014. main을 합치지 않는다.
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(막는 실패 — 리뷰 Sol medium + 보안 판정 Sol high):
- [01] 높음 · 보안 · **보안 판정 confirmed(확신도 높음)** · scripts/test-record-lib.mjs:190 — 커밋용 요약 JSON · MD에 비밀번호 · 개인정보가 남을 수 있다: `.env`의 `TEST_PASSWORD`를 읽을 때 인라인 주석까지 값으로 잡아 실제 비밀번호와 맞지 않을 수 있고(4자 미만 제외 규칙은 시드가 12자 이상을 강제하므로 그 자체는 위험 아님), 실패 메시지 첫 줄의 사용자 홈 경로 · 저장소 밖 실패 파일 경로를 지우지 않는다.
  고칠 경계(보안 판정 그대로): `.env` 읽기를 Node의 해석(dotenv 규칙 — 따옴표 · 인라인 주석 · 공백)과 일치시키고, `buildSummary`가 두 형식(JSON · MD)에 넘기는 실패 정보와 파일 경로를 커밋에 필요한 안전한 내용으로 제한한다 — 파일은 저장소 기준 상대 경로만(저장소 밖이면 이름만 또는 `<저장소 밖>`), 메시지의 홈 경로(`C:\Users\<이름>` · `/home/<이름>` · `%USERPROFILE%` 값) · 절대 경로는 가림. 두 형식 모두에서 누출이 없음을 단언하는 회귀 시험.
- [03] 높음 · scripts/test-record-lib.mjs:140 — Playwright에서 첫 시도 실패 · 재시도 성공(`flaky`)을 통과로만 세어 첫 실패와 그 시험 제목 · 추적 ID가 요약에 남지 않는다. 근거: 시험 계획 §2 G6 ⑤(failed · timedOut 등 0) · §5(불안정 시험은 다시 실행 · 환경 분류). 고칠 것: 요약에 불안정(flaky) 수와 실패했던 시도(시험 제목 · [ID] · 시도 번호 · 상태)를 남기고, **flaky가 하나라도 있으면 요약 판정을 ‘통과’로 하지 않는다**(예: ‘불안정 — 확인 필요’). 재시도 성공만으로 실패 기록이 사라지지 않음을 시험. `trace:check` 관문 판정은 건드리지 않는다.
- [04] 높음 · scripts/test-report.mjs:47 — Allure가 이력 추가 오류를 출력하고 정상 반환하면 `test:report`도 `history.jsonl`에 행을 못 더한 채 성공하고, 생성 · 외부 주소 검증 실패로 최종 보고서 폴더가 남으면 같은 실행을 다시 처리할 수 없다. 근거: 시험 계획 §6-1 이력 보고서 행 · 지시서 4. 고칠 것: 임시 경로에서 HTML 생성 · 외부 주소 검증 · 그 실행의 이력 한 행 추가를 확인한 뒤 최종 위치로 옮기고(게시), 하나라도 실패하면 최종 폴더 · 이력을 남기지 않아 같은 실행을 다시 처리할 수 있게. 실패 경로 시험.
- 이번에 고치지 않는 것: [05] 중간 → F-065 · [06] 중간 → F-066 · [02] 보안 needs_review(Playwright trace 버튼의 외부 뷰어 전송 — 지금 닿지 않음) → T-P1-11에서 동적 확인(조정자가 그 지시서에 넣음). 같은 함수에서 자연스럽게 풀리면 보고에 적는다.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · test-record-lib.mjs 줄 커버리지 80% 이상
- 직접 확인(발췌를 보고에): ① `.env`에 인라인 주석 · 따옴표가 있는 TEST_PASSWORD로 그 값이 든 실패 메시지 → 요약 두 파일에 값 · 홈 경로 없음 ② test:report 실패를 흉내 낸 뒤(예: 임시로 검증 실패 유도) 최종 폴더 · 이력 행이 남지 않고 다시 실행하면 성공. 임시 변경 · 실행 폴더는 지운다.
- 이 수정의 G1 요약: `npm run trace:test` → `npm run test:record -- --task T-P0-05 --gate G1 --round 1 --model "claude-opus-5-5 · xhigh"` → 요약 두 파일 커밋 · 경로를 보고에(회차 이름 규칙은 구현 그대로)
- `npm run build` exit 0 · `npm run trace:check -- --phase P1 --gate start` 통과
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:test · npm run test:record … · npm run test:report · npm run trace:check -- --phase P1 --gate start. lint = 없음.
금지: 범위 밖 파일 · 외부 전송 · 비밀 값 커밋(.env 커밋 금지) · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄` + 바뀐 요약 필드.
Placement: this machine (local), the user named it.
