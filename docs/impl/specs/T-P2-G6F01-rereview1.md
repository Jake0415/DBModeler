역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6F01-review.md, 수정 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F01-fix1.md
작업: T-P2-G6F01 재리뷰 1 — 범위 `0ae0c7f...d3fbe6f`(worktree t-p2-g6f01). 수정 1이 TPG6F01-01 ~ 04(높음)를 고쳤는지 + 고친 부분만 본다.
모델 · effort: gpt-6.2-sol · medium
## 규칙(속도 규칙 1)
- 이전 지적 4건이 고쳐졌는지 건마다 ‘고쳐짐 / 안 고쳐짐(근거 줄)’.
- 새 지적은 **치명**이거나 **이번 수정이 만든 회귀(높음)**일 때만 막는 실패로 적는다. 그 밖의 새 지적은 ‘참고’로 따로 모은다.
- 05 ~ 09와 01의 동시 편집 충돌 알림은 followups(F-686)로 보냈으니 다시 적지 않는다.
## 중점
- 01: groupXor(relEdits.ts 73 ~ 87)가 다시 묶을 때 옛 묶음의 나머지 관계에서도 xg를 **한 갱신**으로 빼는지, xorGroups(toFlow.ts 71 ~ 80 — 같은 xg가 둘 이상일 때만 배타)를 호 · 패널 [배타 해제](RelationPanel.tsx 233)가 같이 쓰는지. 셋 이상 묶음에서 하나만 빠질 때 남은 둘이 그대로 묶여 있는지.
- 02: useModelG.tsx 144 ~ 146 — 통합 보기에서 놓은 자리를 논리 좌표로 바꿔 저장하고 다시 그릴 때 한 번만 펼쳐지는지.
- 03: Canvas.tsx 217 ~ 231 — 처음 맞춤이 임시 노드를 세지 않는지, 문서가 늦게 온 보통 경우(임시 노드 없음)의 처음 맞춤은 그대로인지.
- 04: keepCenter(toFlow.ts 81 ~ 106 · Canvas.tsx 235 ~ 246). **구현자가 목업에 없는 조건을 더했다** — 다이어그램 시작(왼쪽 · 위 끝)이 전환 전에 화면 안에 보이던 축은 그 끝을 제자리에 두고, 이미 화면 밖이면 목업대로 화면 중앙 기준(이유: 목업 계산 그대로면 E2E BH-model-099 · 141에서 시작 쪽 엔터티가 화면 왼쪽 밖으로 밀림). 목업 `docs/ux/mockups/model.html` 2195 부근(논리 ↔ 통합 전환의 화면 유지 계산)과 견주어 ① 목업은 같은 상황(왼쪽 위에 모인 작은 모델)에서 엔터티가 화면 밖으로 밀리는지, 아니면 목업에는 밀리지 않게 하는 다른 장치(여백 · 처음 맞춤 · 좌표 하한)가 있어 구현이 그것을 빠뜨린 것인지 ② 더한 조건이 원래 지적 04(선택 없이 전환 때 화면 중앙이 움직임)를 다시 만들지 않는지 ③ 논리 → 통합 → 논리로 돌아오면 처음 화면으로 돌아오는지 — 판단 근거 줄과 함께 ‘목업과 같음 / 다름(무엇이)’으로 적는다.
- 재귀 관계선: RelationEdge.tsx 63 · styles/model.css의 path.hit `stroke-linejoin: round` — 클릭 영역이 다른 선 · 노드의 클릭을 가로채지 않는지, model.css 규칙이 `#world` 범위 안인지.
- e2e/behaviors/model-g6f01.spec.ts 210에 더한 단언이 결과를 확인하는 단언인지(시험을 느슨하게 만든 것이 아닌지).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n(회귀) · 참고 n 또는 통과. 보고는 40줄 이내(접두 TPG6F01-R1-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
