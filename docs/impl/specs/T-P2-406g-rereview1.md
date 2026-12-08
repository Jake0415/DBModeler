역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406g-fix1.md(이전 리뷰 원문 포함)
작업: T-P2-406g 재리뷰 1 — 범위 `24d8180...0cfe393`(worktree t-p2-406g, 브랜치 Jake0415/t-p2-406g). 수정 1이 TP2406g-01 ~ 05(높음)를 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(속도 규칙 1)
- 이전 지적 01 ~ 05가 고쳐졌는지 + 고친 부분(ModelPage.tsx · treeCmd.ts · treeCmdBus.ts · ModelObjTree.tsx · ModelTree.tsx · views/useModelG.tsx · ViewPop.tsx · gApi.ts + 시험 2개)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’.
- 조정자 결정(지적하지 않음): 04 폐기 용어 · 도메인 조회 실패 새 안내 문구는 채택(UX 확인 F-516). 떠난 뒤 남은 트리 행의 흐리게 이유가 떠나기 전 값인 것은 실행 때 guard 재판정이라 허용. 중간 06 · 07은 F-503 · 504.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 지적 ID마다 고침/안 고침 · 근거, 새 지적(접두 TP2406g-R1-). 30줄 이내.
