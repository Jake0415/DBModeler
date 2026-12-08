역할: collab
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선 — trace:test · test:record 하지 않음.
먼저 읽기: docs/impl/specs/T-P2-406kc-fix1.md, 재리뷰 원문 docs/impl/reviews/T-P2-406kc-rereview1.md(main 체크아웃 D:/project/DBModeler 경로에서 읽음)
작업: T-P2-406kc 수정 2 — worktree t-p2-406kc(마지막 65ef353)에서 이어서. 재리뷰 1의 높음 3건(TP2406kc-05 안 고침 · R1-01 · R1-02 — 수정 1이 만든 회귀)을 고친다.
모델 · effort: claude-opus-5-5 · medium (수정 2)
## 조정자 판정 — 3건 채택
- **05** defaultPick 고정점을 **강제 선택이 이어지는 사슬 전체**로 확장한다: 엔터티 되살림 → 관계(bound) → 동료가 지운 FK 속성처럼 여러 단계로 동료 변경 행을 끌어오면, 그 사슬의 가장 위 선택을 해제한다. 관계가 다른 쪽 엔터티의 동료 변경 때문에 처음부터 on에 없던 경우(`on.delete(r.bound)`가 아무것도 지우지 못하는 경우)도 포함. 결과 keys에 동료 변경 행이 없음을 단언하는 단위 시험(2단계 사슬).
- **R1-01** 참조 사본 지문 비교(validate.ts 214 근처 ref-modified)에서 **같은 grp의 삭제 표시**만 허용한다. 속성이 있는 참조 사본이 시점 뒤 추가된 상태에서 전체 되돌리기 성공 시험. 다른 변경(이름 · 값)은 여전히 ref-modified.
- **R1-02** 계획 전 재응답 조회(run.ts 133)에도 묶음의 남은 기한과 종료 신호를 적용한다(tx.ts 75의 문장별 기한과 같은 방식). 기한 초과 = 503(403b 공통 설계 §4). import_excel · restore 회귀 함께.
- 고친 곳 밖으로 넓히지 않는다. 실패하는 시험 먼저(RED) → 고침(GREEN).
## 검사(수정 회차)
- npm run typecheck · npm run lint
- `VITEST_MAX_FORKS=2 npx vitest run apps/collab packages/model-doc`
- 통합: checkpoint.restore.test.ts · batch.import.test.ts 파일만
- 커밋 메시지에 ‘수정 2 · opus medium · TP2406kc-05 · R1-01 · R1-02’.
보고: 지적마다 고침 / 안 고침(근거) · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · RED→GREEN 증거 → worker_done.
