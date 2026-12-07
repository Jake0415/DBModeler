역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-203b.md(끝의 D-039 추가 포함), 결정 docs/impl/decisions/D-039-t-p2-204-adopt-after-shape.md, docs/arch/01-backend-architecture-v1.md §5.1 · §13.4
작업: T-P2-203b 리뷰 — 범위 `0abc4ea...5b06df5`(worktree t-p2-203b, 브랜치 Jake0415/t-p2-203b)
모델 · effort: gpt-6.2-sol · medium
## 중점
- 반영 직전 재검사: APPR_ITEM_CHECK 포트를 recheckApply와 같은 트랜잭션 · 같은 잠금 뒤에, 최종 값(computeFinals) · 지금 정책(act()가 읽은 ctx) · 최종 승인자로 부르는지. 막으면 아무것도 쓰지 않는지(recheck_fail). 반려 항목 제외.
- **판정 요청(조정자)**: 기존 203 통합 기대값 변경 중 아래가 규칙 · 목업과 맞는지 근거(목업 dictionary.html · assets/app.js의 검사 함수, packages/rules checkItem)로 판정하라.
  - [R1-02] 같은 이름 도메인 둘 중 하나 **사용 중지(retire)** 신청이 ‘같은 이름이 사전에 있음’으로 409 — 중복 정리 신청을 막는 것이 맞는가? 사용 중지 · 삭제 항목에 이름 · 약어 중복 규칙을 적용해야 하는가?
  - 이름 · 약어를 바꾸지 않는 변경(설명만 등)도 사전 원본 이름 · 약어를 지금 기준으로 검사해 막는 동작.
  - [R1-01] 신규 vs 이름 변경 동시 승인이 둘 다 409(0행 반영).
  - 틀리면 높음으로 지적하고 고칠 곳(apps/api 입력 구성인지 packages/rules인지)을 제안.
- F-383(scope만 common으로 바꿀 때 target_system null) · D-039(신청 시 pickAfter → 400 VALIDATION_FORMAT, field items[i].after.<칸>, 문서 · 예약 안 생김).
- 범위: apps/api만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2203b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
