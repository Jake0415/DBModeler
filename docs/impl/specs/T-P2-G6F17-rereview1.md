역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F17-review.md, 수정 1 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F17-fix1.md(조정자 판정 표 — 01만 고침, 02 · 03은 F-727로 넘김)
작업: T-P2-G6F17 재리뷰 1 — 수정 커밋 `19567f87`만 본다(`git show 19567f87` — apps/web/src/pages/model/ModelPage.tsx · canvas/EntityNode.tsx · canvas/NameAssist.tsx · dict/physPreview.tsx · test/model-name-preview.test.ts). worktree t-p2-g6f17.
모델 · effort: gpt-6.2-sol · medium (수정 1 회차)
## 규칙(속도 규칙 1)
- 이전 지적 TPG6F17-01이 고쳐졌는지 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다(5건 이내). 02 · 03(F-727)은 다시 적지 않는다.
## 중점
- **01**: 미리보기를 그리는 조건이 한 곳(ModelPage의 `PhysPreviewOn` 문맥 = 통합 보기(배치 A) && `canEdit`)에서 정해지는지, 노드마다 따로 계산하는 길이 남았는지. 입력 중에 잠금 · 권한 · 버전 상태가 바뀌어 `canEdit`이 false가 되면 그 순간 `.pv`가 사라지는지(엔터티 이름 · 속성 이름 둘 다). 문맥 밖(기본값)에서 그리지 않는지.
- **회귀**: 편집 가능한 동안의 미리보기 10건 기대값이 그대로인지(시험 파일 변경이 더하기뿐인지), 미리보기가 꺼졌을 때 사전 문맥 조회를 하지 않게 바뀐 것이 편집 가능할 때의 조회(한 번 읽고 기억)를 깨지 않는지, 문맥 값이 바뀔 때 노드 전체가 다시 그려지는 비용(노드가 많은 캔버스)이 생겼는지, 입력 칸 동작 · 분해 · 문맥 캐시 · 끌기(F-714)를 건드리지 않았는지.
- **시험**: 새 2건이 실제 잠금(`control.lock('stale-tab')` 등)으로 `canEdit`이 바뀌는 길을 타고 `.pv`가 없어짐을 결과로 단언하는지(처음부터 편집 불가라 항상 통과하는 시험이 아닌지).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F17-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
