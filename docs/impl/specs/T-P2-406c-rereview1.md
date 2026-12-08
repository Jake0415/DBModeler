역할: reviewer
먼저 읽기: docs/impl/roles/reviewer.md, docs/impl/specs/T-P2-406c-fix1.md(이전 리뷰 원문 포함)
작업: T-P2-406c 재리뷰 1 — 범위 `83c520b...6eec666`(worktree t-p2-406c, 브랜치 Jake0415/t-p2-406c). 수정 1이 TP2406c-01(치명 — 속성 삭제 뒤 남는 FK 짝) · 02 ~ 09(높음)를 고쳤는지만 본다.
모델 · effort: gpt-6.2-sol · medium
## 재리뷰 범위(속도 규칙 1)
- 이전 지적 01 ~ 09가 고쳐졌는지 + 고친 부분(relations/prune.ts 새 · relOps · relEdits · DupDialog · register · relStore · keys · physView · RelationPanel · system/SystemView · sysLayout 새 · RelTool · registry Hold · usePhysOf · ModelPage guard · ModelHead · EntityNode · ext/builtin + 시험 2개)만.
- 새 지적은 ‘치명’ 또는 이번 수정이 만든 회귀(높음)만 막는 실패. 그 밖은 ‘참고’.
- 조정자 결정(지적하지 않음): 406 파일 5개에 확장 자리(Hold · usePhysOf) 연결을 더한 범위는 채택. 미니맵 끌기 · 새 토스트 문구는 F-517. 시스템 전체 확대 단계 기대값 변경(목업 ×1.2)은 채택.
금지: 파일 수정 · 커밋 · npm install · 시험 실행. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n, 이어서 지적 ID마다 고침/안 고침 · 근거, 새 지적(접두 TP2406c-R1-). 30줄 이내.
