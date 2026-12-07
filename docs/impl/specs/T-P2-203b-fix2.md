역할: BE
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/be.md, 지시서 docs/impl/specs/T-P2-203b.md · T-P2-203b-fix1.md
작업: T-P2-203b 수정 2 — 재리뷰 1(Sol medium) 막는 지적 3건(높음 3, 모두 수정 1이 만든 회귀). worktree t-p2-203b(브랜치 Jake0415/t-p2-203b 위에 커밋). 먼저 `git fetch && git merge origin/main`.
모델 · effort: claude-opus-5-5 · medium
## 고칠 것
- [TP2203b-R1-01] 높음 · apps/api/src/dict/dict-check.ctx.ts:266 — 이미 동명이 있는 단어를 또 다른 동명으로 바꾸면, 충돌 상대 ID가 정규화 과정에서 같은 값으로 바뀌어 새 이름 충돌을 ‘원본에 있던 막음’으로 보고 놓침(신청 · 반영 양쪽). 목업 app.js 1329 ~ 1338 G5는 새 이름 충돌을 기존 위반 비교와 따로 검사한다. → 실제 이름(또는 약어)이 바뀌면 새 값의 중복은 원본 막음 비교와 무관하게 독립 검사.
- [TP2203b-R1-02] 높음 · dict-check.ctx.ts:127 — 원본 검사 입력에 활성 코드값이 빠져, 값이 있는 코드를 빈 목록으로 바꿔도 ‘원본에 있던 막음’으로 처리됨 → 최종 승인하면 기존 활성 코드값이 모두 사용 중지됨. → 원본은 활성 코드값을 넣고 검사, 빈 목록 변경은 신청 때 막히는지 시험(목업 app.js 1237 ~ 1241 · 1332 ~ 1338).
- [TP2203b-R1-03] 높음 · dict-check.ctx.ts:227 — 기존 system 코드에 빈 scope + targetSystem: null을 함께 보내면 신청 검사는 범위를 지운 값으로 접수, 반영 재검사(apply-recheck.ts 98 ~ 101)는 빈 범위에 원본을 적용해 최종 승인이 409. → 최종값(범위 · 대상 시스템) 계산을 신청 검사와 반영 재검사가 공유하는 한 함수로, 명시적으로 비운 칸을 반영 입력에서도 보존. 신청 201이면 최종 승인도 같은 판정이 나오는지 통합 시험.
## 검사(G1 — 실패했던 시험 + 고친 범위)
- 지적마다 RED → GREEN 시험(단위 또는 통합). `npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run apps/api/test/approvals apps/api/test/dict` · `npm run test:integration` — 명령마다 통과 · 실패 · 건너뜀 수.
- 보고: 고친 내용 · 커밋 · 결과 수. worker_done 전송.
