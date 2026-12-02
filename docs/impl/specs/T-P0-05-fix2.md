역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-05.md, 수정 1 지시서 docs/impl/specs/T-P0-05-fix1.md, 루트 SECURITY.md §3.6 · §4
작업: T-P0-05 수정 2 — 요약 비밀 값 출처 넓히기([01] 보안) · 게시 뒤 정리 실패를 게시 실패로 다루지 않기([04])
난이도: L2
모델 · effort: claude-fable-5-2 · high (수정 2 = Fable high)   회차: 수정 2
기준 문서: docs/impl/03-test-plan.md §6-1 · 수정 1 지시서의 [01] ‘고칠 경계’(보안 판정)
범위(쓰기 허용 경로): scripts/test-record-lib.mjs · scripts/test-record.mjs · scripts/test-report.mjs · scripts/test/test-record.test.ts · docs/impl/test-runs/(이 회차 G1 요약 · --index 목록)
의존 · 이어받기: 같은 worktree t-p0-05 · 브랜치 Jake0415/t-p0-05 · 직전 검토 SHA af7ab30. main을 합치지 않는다. scripts/trace-test.mjs는 건드리지 않는다(다음 T-P0-03 수정 2가 쓴다).
권한 영향: 없음
추적 ID: 없음 — 도구 작업

앞 회차(재리뷰 1 — 막는 지적, 조정자 판정):
- [01] 높음 · 보안 · 미해결 — scripts/test-record.mjs:44 · test-record-lib.mjs:259. `.env` 해석은 Node와 같아졌지만, **프로세스 환경 변수로만 준 비밀번호**(CI · 셸에서 `TEST_PASSWORD`를 넘긴 경우)와 이름 규칙에서 빠지는 비밀 값은 가리지 않는다. 일부 저장소 밖 절대 경로와 **파일 이름에 든 비밀 값**도 남을 수 있다.
  **조정자 판정(범위 한정)**: 가림 대상 = ① `.env` 값과 ② `process.env` 값 중 이름이 비밀 규칙(대소문자 무시 `PASSWORD` · `PASSWD` · `SECRET` · `TOKEN` · `API_KEY` · `PRIVATE_KEY` · `COOKIE` · `SESSION`을 포함)인 변수의 값 ③ `DATABASE_URL` 등 URL 형식 값의 비밀번호 부분. 이 규칙을 한 함수로 두고 **제목 · 메시지 · 문제 · 파일 필드 모두**(파일 이름 포함)에 적용. 저장소 밖 절대 경로는 수정 1의 scrubPaths가 놓친 형태(리뷰어 지적 — 실제 예를 시험으로 만들어 확인)를 막는다. 짧은 값(4자 미만)으로 글 전체가 지워지지 않게 하는 기존 보호는 유지. JSON · MD 두 형식 회귀 시험.
- [04] 높음 · 미해결 — test-record-lib.mjs:446. 두 산출물(보고서 폴더 · history.jsonl)을 옮긴 뒤 파일 크기 조회나 임시 폴더 정리가 실패하면 게시물이 남은 채 명령이 실패하고 같은 실행을 다시 처리할 수 없다. **고칠 것**: 게시에 필요한 조회(크기 · 외부 주소 검사 등)는 게시 전에 끝내고, 게시 완료 뒤 정리 오류는 경고로만 알리고 성공(종료 코드 0)으로 끝낸다(게시 실패와 구분). 최종 이동(rename) 실패 때 되돌리기 분기도 시험(이식성 있게 흉내 낼 수 없으면 이동 함수를 주입해 시험).
- 기각 · 후속: [07] 높음(동시 게시 시 이력 행 유실) — **조정자 기각(높음으로서)**: 시험 계획 §6-1상 test:report는 조정자가 main에서 G6 뒤 한 번 실행하는 명령이라 동시 게시는 운영 절차에 없다 → 낮음 F-073(잠금 파일). [08] 중간(알려진 홈 밖 Windows 사용자 홈 뒤 문구까지 가림) → F-074. [05] F-065 · [06] F-066 · [02] T-P1-11(F-069)도 그대로.

완료 기준:
- 회귀 시험 RED → GREEN · `npm test` 통과 n · 실패 0 · 건너뜀 0 · test-record-lib.mjs 줄 커버리지 80% 이상
- 직접 확인(발췌를 보고에, 임시 변경은 되돌림): ① `.env`에 없고 프로세스 환경에만 준 `TEST_PASSWORD` · 이름에 `TOKEN`이 든 변수 값을 실패 제목 · 메시지 · 파일 이름에 넣은 실행 → 요약 두 파일에 값 없음 ② 게시 완료 뒤 정리 실패를 흉내 → 종료 코드 0 + 경고, 보고서 · 이력 한 행 남음
- 이 회차 G1 요약: `npm run trace:test` → `npm run test:record -- --task T-P0-05 --gate G1 --round 2 --model "claude-fable-5-2 · high"` → `npm run test:record -- --index` → 커밋 · 경로를 보고에
- `npm run build` exit 0 · `npm run trace:check -- --phase P1 --gate start` 통과
검증 명령: npm run build · npm test · npx vitest run --coverage … · npm run trace:test · npm run test:record … · npm run test:report(직접 확인 ②) · npm run trace:check -- --phase P1 --gate start. lint = 없음.
금지: 범위 밖 파일(trace-test.mjs 포함) · 외부 전송 · 비밀 값 커밋(.env 커밋 금지) · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + ‘TDD 증거’ + 지적별 `해결 — 어떻게 한 줄`.
Placement: this machine (local), the user named it.
