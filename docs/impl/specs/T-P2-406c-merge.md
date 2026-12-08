역할: fe
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, docs/impl/specs/T-P2-406c.md, docs/impl/specs/T-P2-406g.md(같은 파일을 고친 앞선 병합)
작업: T-P2-406c 병합 충돌 풀기 — worktree t-p2-406c(브랜치 Jake0415/t-p2-406c, 마지막 ab1d90a, 재리뷰 4 통과). `git merge main`으로 main(406g 병합 280df13 · 403b 병합 포함)을 받아 충돌을 푼다.
모델 · effort: claude-opus-5-5 · high
## 충돌
- apps/web/src/pages/model/ModelPage.tsx · apps/web/src/pages/model/ext/index.ts — 406g(표 보기 · 사전 탭 · 다이어그램 보기 · 트리 연동 · 트리 명령)와 406c(관계 · FK · 게이트 A · 쓰기 멈춤 중 입력 대기열 · 조회 상태 look)가 같은 곳을 고쳤다.
## 할 일
- 두 쪽 동작을 모두 살린다. 어느 한쪽 기능을 지우거나 시험을 고쳐 맞추지 않는다. 충돌 해결 밖으로 고치지 않는다.
- 판단이 서지 않는 충돌(두 동작이 정말 부딪힘)은 고치지 말고 근거와 함께 보고한다.
## 검사
- npm run typecheck · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/web (실패하면 단독 재실행으로 불안정 시험 F-447 dict-page · dict-history-page와 구분)
- 병합 커밋 메시지: ‘🔀 merge main → t-p2-406c — 406g 충돌 풀기 · opus high’. 셸 명령은 cd · heredoc 없이 한 줄로.
보고: 충돌마다 어떻게 풀었는지 · 명령별 통과/실패/건너뜀.
