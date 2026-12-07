역할: FE
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 지시서 docs/impl/specs/T-P2-205b.md
작업: T-P2-205b 수정 1 — 리뷰(Sol medium) 막는 지적 1건(높음 1). worktree t-p2-205(브랜치 Jake0415/t-p2-205 위에 커밋). 먼저 `git fetch && git merge origin/main`.
모델 · effort: claude-opus-5-5 · medium
## 고칠 것
- [TP2205b-01] 높음 · e2e/behaviors/dict-history.spec.ts:91 — 신청번호 · 항목 ID 검색이 직전 결과와 같은 2건만 확인해, 150ms 지연 중 이전 행으로도 통과할 수 있고 처리자 검색은 검증하지 않음(BH-dict-history-010 · 목록 표준 L-2). → 검색마다 그 검색어의 응답(`waitForResponse` 등)이 화면에 반영된 뒤 일치하는 항목 ID · 신청번호를 확인하고, 처리자(이름) 검색 사례를 더한다. 검색어마다 결과가 서로 달라지는 자료로 구성해 이전 결과로는 통과하지 못하게 한다.
## 고치지 않을 것(followups)
- TP2205b-02 표지 접두(F-405 — 이름 규칙상 하이픈 불가로 바꾼 접두를 조정자가 채택) · 03 page 일반 형식 오류에도 상한 안내(F-406) · 04 약어명 필수 오류가 다른 칸 수정에 사라짐(F-407) · 05 상세 갔다 돌아올 때 스크롤 복원(F-408).
## 검사(G1 — 고친 범위만)
- `npx playwright test e2e/behaviors/dict-history.spec.ts` 통과 · 실패 · 건너뜀 수, `npm run typecheck` · `npm run lint`.
- 보고: 고친 내용 · 커밋 · 명령별 결과 수. worker_done 전송.
