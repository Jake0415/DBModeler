역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-03 재리뷰 2 — 수정 2(서버 상태 충돌 문구를 §11.2 실패 형식으로) 확인
난이도: L1
모델 · effort: gpt-6.2-sol · low (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-03-fix2.md · docs/ux/01-design-guide.md §11.2 · docs/arch/01-backend-architecture-v1.md §6 · §13.4 · 목업 docs/ux/mockups/assets/app.js 3770줄(다른 탭 storage 알림)
검토 대상: worktree t-p1-03(브랜치 Jake0415/t-p1-03) · 범위 05ee99b..e127f4f(직전 검토 SHA 05ee99b)
바뀐 파일: packages/domain/src/messages.ts · packages/domain/src/errors.ts · packages/domain/test/errors.test.ts · packages/domain/test/messages-mockup.test.ts · docs/impl/test-runs/20261202-1648_T-P1-03_수정2.json · .md
명령: `git diff 05ee99b..e127f4f`
추적 ID: 없음

앞 회차 지적: [TP103-01] 높음 — `error.conflict.state`(서버 409 · 다른 사용자가 먼저 바꿈)에 목업 3770줄 다른 탭 알림 글을 그대로 써서 사실과 다른 글이 나감. 구현자: failure 세 문장 ‘{action}하지 않았습니다. 그사이 상태가 바뀌었습니다. 최신 상태로 다시 불러온 뒤 다시 하세요’ · action 필수(빠지면 MessageParamError) · 근거를 설계 §6 · §13.4로 · 다른 탭 알림 키는 만들지 않음(화면 FE 몫). [TP103-06] → F-088 · [TP103-07] → F-089(다시 보지 않음).

볼 것: ① TP103-01 해결 여부(세 문장 형식 검사 통과 · 끝 문장 ‘하세요’ · 조사 · action 예 ‘승인’ · ‘확정 신청을 회수’가 자연스러운가) ② action 필수로 바뀐 계약이 다른 문구 키 · 시험과 부딪히지 않는가(목업 전문 일치 목록에서 이 키만 뺐는지 — 다른 4개 목업 문구는 그대로인지) ③ 고친 부분의 새 문제 ④ 커밋된 G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/domain/test`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP103-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
