역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6B14.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6B14-review.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B14 행) — main 체크아웃에 있다.
작업: T-P2-G6B14 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b14, 마지막 badc74a)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 10건 모두 채택(리뷰 제안대로, 목업 standardize.html · import-excel.html이 기준)
- 01 import-excel-078: 장부 결정대로 목업 기본 경로(IH.open 항목 단위 취소)를 기대로 한다 — 이번에 가져온 항목을 다른 연결로 고친 뒤 취소 창의 ‘가져온 뒤 고친 항목 1’과 그 항목의 기본 유지 상태를 단언. 대체 경로 문구(‘되돌릴 수 없습니다’ · 버튼 비활성)는 기대로 쓰지 않는다.
- 02 import-excel-011: 첫 읽기를 늦춰 두 번째 결과가 보인 뒤 끝나게 하고, 파일 올리기 영역의 읽는 중 상태 · 두 번째 결과 유지를 단언(page.route 지연 허용 — 응답을 꾸며 내지 말고 지연만).
- 03 import-excel-070: 개수는 같고 대상 또는 부모 연결만 바뀌는 경합으로, 첫 클릭 전후 저장 상태가 같고 다시 누른 뒤에만 추가되는지 단언.
- 04 import-excel-085: 띠 숨김 · `#xi-h3` 초점을 조건 없이 단언.
- 05 import-excel-099: 지원되는 가져오기 진입 동작을 실제로 시도해 막는 이유 · 모델 상태 유지 · 취소 경로를 확인. 영역이 없으면 건너뛰는 분기를 없앤다(없으면 실패).
- 06 import-excel-056: ‘만들 관계’ 1 → 0 고정 · 경고 다시 계산 · 관계 탭 초점.
- 07 standardize-015: 처리 방법을 바꾼 뒤 실제 적용해 최종 선택에 맞는 모델 상태 또는 결재 문서를 단언.
- 08 standardize-026: 비대상 지정 · 실제 적용에서도 숨긴 행이 빠지는지 단언.
- 09 standardize-044: 두 번째 적용 전후 결재 문서 목록 · 작업본이 같음을 단언.
- 10 standardize-004: 클릭 전 진행 표시 없음 → 클릭 뒤 aria-busy/loading 나타남 → 해제(정적 data-busy 허용 제거).
- 중간 11 ~ 14는 followups F-678로 보냈다 — 손대지 않는다.
- 구현 결함에 막히는 단언은 실패로 둔다 — force 클릭 · 우회 금지(aria-disabled 단언 뒤 누르는 것만 허용).
## 검사
- `npm run typecheck` · 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분) 뒤 `npx playwright test e2e/behaviors/std-import-g6b14-a.spec.ts --workers=1`, 이어서 `-b` 파일. 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · worker · 브라우저를 끈다.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TPG6B14-01 ~ 10’.
보고: 지적마다 고침 / 안 고침 · 행별 결과 표(바뀐 것만) · 커밋 SHA → worker_done.
