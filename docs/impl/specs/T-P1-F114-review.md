역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P1-F114 리뷰 — 허용 목록 메서드 · 경로 대조(F-114, C10) · webhooks · callbacks 거부(F-112, C13)
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P1-F114.md · docs/arch/05-api-contract.md §1-1-1 · §3 C10 · C13 · docs/impl/followups.md F-112 · F-114
검토 대상: worktree t-p1-f114(브랜치 Jake0415/t-p1-f114) · 범위 22ee283..276f1f7
바뀐 파일: packages/api-client/src/contract-check.ts · contract/open-operations.json · test/fixtures/sample.open-operations.json · test/contract-check.test.ts · test/cli.test.ts · docs/arch/05-api-contract.md · docs/impl/test-runs/20261202-2008_T-P1-F114_처음.*
명령: `git diff 22ee283..276f1f7`
추적 ID: 없음

중점:
1. 대조가 빈틈 없는가 — operationId · method · path · 표시 넷 중 하나만 바꿔도 실패하는가(경로 끝 `/` · 대소문자 · 경로 매개변수 이름만 다른 경우 `{id}` vs `{userId}` · Path Item $ref로 옮긴 경우).
2. 모양 검사: method · path가 빠지거나 틀린 항목을 ‘쓰지 않음’으로 두는 것이 거짓 통과가 되지 않는가(항목을 버린 뒤 그 operation이 ‘목록 밖 표시’로 실패하는지 — 조용히 통과하면 안 됨).
3. C13: webhooks(빈 객체 포함) · operation callbacks($ref 포함) 거부. 참조되지 않는 components.callbacks는 위반 아님(조정자 받아들임 — operation 통로 아님).
4. 05 문서 규칙 · 예시가 코드와 맞는가 · 생성 결정성 영향 없음 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/api-client`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(ID 접두 TPF114-). outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
