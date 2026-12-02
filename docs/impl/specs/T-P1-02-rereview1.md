역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-02 재리뷰 1 — 수정 1(참조 연쇄 · 오류 예시 code · 공개/세션 허용 목록) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-02-fix1.md · docs/arch/05-api-contract.md · docs/arch/01-backend-architecture-v1.md §6 · docs/impl/03-test-plan.md §1 T5
검토 대상: worktree t-p1-02(브랜치 Jake0415/t-p1-02) · 범위 35f6843..0c1a4e1(직전 검토 SHA 35f6843)
바뀐 파일: packages/api-client/src/contract-check.ts · src/cli/shared.ts · check.ts · generate.ts · contract/open-operations.json(새) · test/fixtures/sample.open-operations.json(새) · test/contract-check.test.ts · test/cli.test.ts · docs/arch/05-api-contract.md · docs/impl/test-runs/20261202-1921_T-P1-02_수정1.*
명령: `git diff 35f6843..0c1a4e1`
추적 ID: 없음

앞 회차 지적: [TP102-01] $ref 연쇄 · 순환 · Path Item 미추적 · [TP102-02] 4XX/5XX 예시 상태 계열 · code 없음 통과 · [TP102-03] @public/@session 남용(허용 목록 없음). 구현자: resolve(순환 · 없는 대상 · 문서 밖 실패) + 문서 전체 $ref 감사 · 오류 예시마다 code 필수 · 계열 대조 · 허용 목록 파일(authLogin @public 하나) — 목록 밖 표시 · 목록과 표시 다름 · 목록 항목인데 문서에 없음 = 실패. F-112(webhooks 미검사) · F-113(02b x-perm 대조)는 조정자 후속 — 다시 올리지 않음.

볼 것: ① 지적 3건 해결 여부(거짓 통과 경로가 남았는지 — 예: 응답 content 여러 개 · examples 안 $ref · allOf/oneOf 안 code · 목록 파일 모양이 틀렸을 때 조용히 통과) ② 허용 목록 파일이 권한 우회 통로가 되지 않는가(목록에 넣기만 하면 공개 — 바꾸면 ‘권한 영향 있음’ 보고 규칙이 05 문서에 있고 검사가 그것을 강제하는가) ③ 생성 결정성(T5) · 고친 부분의 새 문제 ④ 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 변경 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/api-client`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP102-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
