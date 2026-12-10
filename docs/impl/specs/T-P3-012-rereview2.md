역할: reviewer
먼저 읽기: 리뷰 D:/project/DBModeler/docs/impl/reviews/T-P3-012-review.md(맨 끝 ‘재리뷰 1’ 절), 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P3-012-fix2.md, docs/arch/01-backend-architecture-v1.md §13.1(안정 id)
작업: T-P3-012 재리뷰 2 — `git diff 29fcac19..b5d53cdc`(수정 2만). worktree t-p3-012.
모델 · effort: gpt-6.2-sol · medium (재리뷰 2)
## 범위(속도 규칙 1 — 이 범위만)
- TP3012-R1-01(치명): validate.ts refreshPairsAllowed가 ref-refresh.ts matchRefAttrs와 **같은 함수**로 유지 · 추가 · 삭제를 계산하고, 속성 id ↔ 원본 열 대응이 바뀌면(맞바꿈 · 재사용) ref-modified로 거절하는지.
- TP3012-R1-02(높음): fk-make.ts relationChanged — 기존 관계에 basis 없으면 쓰기 없이 stale, 있으면 종류 · 양 끝 · 부모 PK 대조.
- TP3012-R1-03(높음): snapshot.ts — 칸 없는 옛 스냅샷(id 순 아님) 왕복 해시 유지. 새 meta 표시(seqAuto · ordAuto)가 문서 해시 · 협업 동기화 · 다른 클라이언트에 새어 나가지 않는지, 새 스냅샷에서 seq · ord가 명시적으로 쓰였을 때는 그대로 직렬화되는지.
- 이번 수정이 만든 회귀만 새 지적으로(치명 · 높음). 그 밖은 ‘followup 후보’로 한 줄씩.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright 실행. 읽기 · git diff · 바꾼 시험 파일 vitest 실행만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 ‘치명 n · 높음 n · 중간 n · 낮음 n’. 지적마다 접두 TP3012-R2-, 파일:줄 · 문제 · 근거 · 제안. 이전 지적별 ‘고쳐짐 / 남음’. 15줄 이내. outcome: 치명 · 높음 0이면 succeeded.
