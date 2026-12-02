역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md, 루트 SECURITY.md §3.6 · §4
작업: T-P0-05 재리뷰 2 — 수정 2([01] 보안 · [04]) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 2 지시서 docs/impl/specs/T-P0-05-fix2.md(조정자 판정 — [01] 범위 한정 · [07] 기각) · 수정 1 지시서 · docs/impl/03-test-plan.md §6-1
검토 대상: worktree t-p0-05(브랜치 Jake0415/t-p0-05) · 범위 af7ab30..c2df613(직전 검토 SHA af7ab30)
바뀐 파일: scripts/test-record-lib.mjs · scripts/test-record.mjs · scripts/test-report.mjs · scripts/test/test-record.test.ts · docs/impl/test-runs/20261202-1541_T-P0-05_수정2.json · .md · docs/impl/test-runs/README.md
명령: `git diff af7ab30..c2df613 -- scripts docs/impl/test-runs`
추적 ID: 없음 — 도구 작업

앞 회차 지적:
- [01] 높음 · 보안 — 조정자 판정 범위: 가릴 값 = .env 값 + process.env 중 이름에 PASSWORD · PASSWD · SECRET · TOKEN · API_KEY · PRIVATE_KEY · COOKIE · SESSION(대소문자 무시)이 든 변수 값 + URL 형식 값의 비밀번호(4자 미만 제외), 제목 · 메시지 · 문제 · 파일(이름 포함) 모든 필드. 구현자: secretValues 한 함수 · buildSummary 전 필드 적용 · 가릴 값이 든 [ID] 제외 · scrubPaths · repoFile이 놓친 경로 17가지 형태 시험.
- [04] 높음 — 게시 뒤 정리 실패를 게시 실패로 다루지 않기. 구현자: 조회를 옮기기 전에 끝내고 게시 뒤 정리 실패 = warnings · 종료 코드 0, 이력 이동 실패 때 보고서 되돌리기(이동 → 삭제 → leftover 안내), fsOps 주입 시험.
- 기각 · 후속(다시 올리지 않는다): [07] 동시 게시(F-073) · [08](F-074) · [05](F-065) · [06](F-066) · [02](F-069, T-P1-11). 구현자 판단 넘김: `SESSIONNAME` 값(Console)까지 가려지는 읽기 손실 → 조정자 낮음 후속 F-075.

볼 것: ① [01] · [04] 해결 여부 — [01]은 판정 범위 안에서만(범위를 넓히는 새 요구는 ‘후속’으로) ② 고친 부분의 새 문제 — 넓어진 경로 가림이 실패 근거를 읽지 못하게 만드는지(과도한 가림), [ID] 제외가 추적 판정에 쓰이는 정보를 잃게 하는지, 되돌리기 분기의 데이터 손실(보고서 · 이력 삭제) ③ 커밋된 요약(20261202-1541_*)에 비밀 값 · 사용자 이름 · 홈 경로 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시. 보안 지적은 `보안` 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · test:report 실행. 읽기 · git diff · git show · `npx vitest run scripts/test/test-record.test.ts`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
