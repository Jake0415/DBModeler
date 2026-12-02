역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-03 리뷰 — packages/domain 오류 코드 · 문구 키
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-03.md · docs/ux/01-design-guide.md §11(11.1 기준어 · 11.2 문장 형식 · 11.3 표기) · docs/arch/01-backend-architecture-v1.md §6(오류 응답 · HTTP 상태 — 185 ~ 195줄 근처) · §13.6 · 목업(`docs/ux/mockups/login.html` · `error.html` · `assets/app.js`의 해당 문구)
검토 대상: worktree t-p1-03(브랜치 Jake0415/t-p1-03) · 범위 3a560bf..a887224
바뀐 파일: packages/domain/src/errors.ts(새) · packages/domain/src/messages.ts(새) · packages/domain/src/index.ts · packages/domain/test/errors.test.ts(새) · docs/impl/test-runs/20261202-1632_T-P1-03_처음.json · .md
명령: `git diff 3a560bf..a887224 -- packages/domain docs/impl/test-runs`
추적 ID: 없음 — 배정 행 0

중점:
1. **목업 = 사양**: 구현자가 목업 토스트 문구 5개(자기 역할 변경 · 결재 중 잠김 · 상태 바뀜 · 권한 바뀜 · 감사 로그 실패)를 §11.2 세 문장 형식으로 바꿔 썼다. 목업에 같은 상황 문구가 있는데 다르게 쓴 곳마다 — 목업과 화면에 다른 글이 나오게 되는지(FE가 이 문구를 그대로 보여 주면 목업과 어긋남), 아니면 서버 응답 문구라 목업 토스트와 겹치지 않는지 판단해 적는다. 로그인 문구 5개는 목업 그대로(종류 notice).
2. HTTP 상태: `LOCK_HELD` = 423, 로그인 잠김 · 중지 · 기한 지남 = 401, `SESSION_PASSWORD_CHANGE_REQUIRED` = 403 — 설계 §6 · §13.6과 맞는가(설계에 없는 상태 코드를 새로 쓰는 것이 문제인지).
3. 문구 형식 검사(`checkMessageForm`)가 실제로 형식을 어긴 문구를 거부하는가 — 허용 범위가 넓어 무엇이든 통과하지 않는가(‘못했습니다’ 허용 · notice 종류 예외가 빈틈인지).
4. `formatMessage`: 빠진 값 = 예외 · 조사 고르기(받침 판정)가 틀리는 입력(영문 · 숫자 · 빈 값) · 값 안의 `{…}` 재치환 없음 · 사용자 입력 값을 문구에 넣을 때 위험(HTML 이스케이프는 화면 몫인지).
5. 코드 목록이 설계 · 기존 apps/api 코드와 어긋나 BE가 옮길 때 빠지는 코드가 있는가(구현자: apps/api 소문자 코드 6개 → BE 몫).
6. 시험이 허용 · 거부 · 경계를 실제로 단언하는가 · 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음.
- 환경: 구현자가 보고한 `npm run build` 실패(apps/api TS2307)는 main 공유 node_modules가 다른 작업의 설치로 비워졌던 환경 문제 — 조정자가 main에서 복구한 뒤 이 worktree에서 build exit 0 확인. 다시 보지 않는다.

금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/domain/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TP103-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
결과 대기(조정자): check --wait 30분, 완료 메일이 없으면 worker-read로 확정.
Placement: this machine (local), the user named it.
