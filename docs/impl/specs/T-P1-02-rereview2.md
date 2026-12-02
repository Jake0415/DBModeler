역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P1-02 재리뷰 2 — 수정 2(Path Item 연쇄 모든 자리 병기 검사 · 하위 스키마 경유 순환) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 2 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P1-02-fix2.md · docs/arch/05-api-contract.md §1 · §3 C11 · C12
검토 대상: worktree t-p1-02(브랜치 Jake0415/t-p1-02) · 범위 0c1a4e1..7b4519c(직전 검토 SHA 0c1a4e1)
바뀐 파일: packages/api-client/src/contract-check.ts · test/contract-check.test.ts · docs/arch/05-api-contract.md(§1 참조 행 · C11 · C12 · 변경 기록) · docs/impl/test-runs/20261202-1958_T-P1-02_수정2.*
명령: `git diff 0c1a4e1..7b4519c`
추적 ID: 없음

앞 회차 지적: [TP102-04] 연쇄 가운데 Path Item 병기 통과 · [TP102-05] 하위 스키마 경유 순환 놓침. 구현자: resolve가 지나온 걸음을 돌려주고 모든 자리 병기 검사(+ 미참조 components.pathItems) · scanRefs + findLoops(깊이 우선, 방문 중 경로, 재귀 호출 없음) · **재귀 스키마(트리 노드) 허용 안 함**으로 05 문서에 명시(조정자: 기존 ‘순환 금지’와 맞음 — 받아들임) · listOperations 순서가 시작 → 끝으로 바뀜(병기 없는 문서는 같음) · 기존 시험 1건 입력 변경(기대 그대로). F-114 · F-115는 후속 — 다시 올리지 않음.

볼 것: ① 04 · 05 해결 여부(남은 거짓 통과 — 예: 파라미터 · 요청 본문 · 헤더 · 응답 헤더 안 참조의 순환, `$ref` 형제 키, 자리 그래프가 모든 참조 자리를 덮는지) ② 거짓 실패(정상 문서를 순환으로 잘못 거부 — 공유 참조 · 같은 스키마를 두 곳에서 참조 · 다이아몬드) ③ 큰 문서에서 시간 · 메모리(자리마다 한 번 방문이 맞는지) ④ listOperations 순서 변경이 생성 결정성(T5)에 영향 없는지 ⑤ 고친 부분의 새 문제 · G1 요약에 비밀 값 · 사용자 이름 · 홈 경로 없음 · 범위 밖 파일 없음. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record 실행. 읽기 · git diff · git show · `npx vitest run packages/api-client`(쓰기 없이 될 때만)만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`(접두 TP102-). 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
