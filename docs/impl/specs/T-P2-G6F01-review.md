역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F01.md, 결정 docs/impl/decisions/D-071-p2-g6-fix-waves.md, 목업 docs/ux/mockups/model.html + assets/app.js(목업 = 사양)
작업: T-P2-G6F01 리뷰 — 범위 `54862e0...0ae0c7f`(worktree t-p2-g6f01, 브랜치 Jake0415/t-p2-g6f01). FE L3: 모델 캔버스 · 관계(노드 · 관계선 · 배타 묶음 · 통합 보기 펼침 · 메모 · 범례 · 미니맵 · 미리보기 점선 · 조작부 고정). 합격 E2E 33건 중 22 통과.
모델 · effort: gpt-6.2-sol · medium
## 중점
- 목업 일치(줄 근거): 배타 관계 묶기 · 해제(호 · 글자 · 묶음 규칙), FK 글자, 통합 보기 좌표(통합에서 만든 엔터티 · 메모 = 논리 좌표, 처음 옮김 안내), 범례 3줄, 미리보기 점선, 조회 전용 표시.
- 권한: 조회 전용(model.edit 없음)에서 끌기 · 묶기 · 메모 · 이름 바꾸기 쓰기 경로가 막히는지, 숨김 · 흐리게 + 이유가 PERMS 이름 그대로인지.
- 자료 안전(공동 편집): 좌표 · xg(배타 묶음) 쓰기가 model-doc 문서를 덮어쓰거나 다른 사용자의 변경을 잃는 길, 통합 좌표 ↔ 논리 좌표 변환의 왕복 오차, ‘크기를 잰 뒤에만 선을 그림’이 선을 영영 안 그리는 길(잰 값이 0).
- 범위 확장 줄(조정자 승인 — 줄이 승인 범위를 넘는지만): toolbar/RelTool.tsx(메뉴 항목) · panel/RelationPanel.tsx(xg 블록 · 조회 전용 FK 짝) · ModelPage.tsx(끌기 · 메모 · 새 엔터티 자리 · 참조 이름 바꾸기 문구 741 ~ 742 · 872 ~ 874 포함) · docView.ts(관계 읽기에 xg 2줄). G6F02의 연결 줄(confirmHostOf · onFocus · onOpenPanel · onOpenRelation · #b-review)을 건드렸으면 지적.
- 시험 강도: 새 단위 시험 · 새 E2E(e2e/behaviors/model-g6f01.spec.ts)가 통과만 하는 시험이 아닌지 · 옛 기대를 바꾼 3곳(model-grid-page BH-model-116 · model-page BH-model-233 · model-rel-page)이 목업 근거가 있는지.
- 조정자가 이미 아는 것(지적하지 않음): 재귀 관계선 클릭(300 뒤 · 210 재귀)은 원인 미확인 실패 — **원인이 보이면 줄을 짚어 달라(참고)** · 메모 머리 쓴 사람(F-681) · 보기 순서 칸 없음 · 155 이름 분해(사전 조회 없음) · 235 미준수 수(G6F02 판정 연결 뒤) · 137 최근 연 엔터티(G6F09) · 102 · 157 ~ 159 · 188 · 237은 시험 쪽을 고침 · 통합 펼침 배율 고정값.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TPG6F01-). 보고는 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
