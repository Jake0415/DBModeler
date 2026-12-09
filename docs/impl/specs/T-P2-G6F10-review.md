역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F10.md(## 할 일 1 · 2 · ## 권한), 결정 D:/project/DBModeler/docs/impl/decisions/D-070-p2-g6b01-model-spec.md(1번 — 다음 버전은 명시적으로 시작)
작업: T-P2-G6F10 리뷰(1 · 2번 범위) — worktree t-p2-g6f10. **커밋 `fc4e742d` 하나**(`git diff b7376969..fc4e742d` — apps/api/src/approvals/model-effects.ts · model-versions/model-versions.service.ts · model-versions.sql.ts + 통합 시험 3파일). 3 · 4번은 계약 묶음(G6F18) 뒤라 이번 범위가 아니다.
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **1번(자동 생성 제거)**: 최종 승인(확정)이 다음 작업 버전 행을 만들지 않는지, 그런데도 확정 뒤 영역 · 목록 · 작업 상태(work) · collab 문서 열기 · 출력(DDL)이 ‘확정본만 있는 영역’에서 깨지지 않는지(다음 버전이 늘 있다고 가정하던 질의 · 서비스 — 영역 목록의 version · work 계산, collab baseSnapshot, 모델 화면이 여는 버전). 명시 시작 API(/versions/{ver}/next)의 동시 요청이 영역 잠금으로 한 행만 만드는지(201 · 200 created false), 확정 전 버전이면 409.
- **2번(CONFLICT_DUPLICATE)**: 같은 버전에 진행 중 신청이 있을 때만 이 코드인지, detail의 `docId`가 **호출자가 볼 수 없는 문서**의 번호를 드러내는 길(신청자가 다른 사람이고 호출자에게 그 문서 열람 권한이 없을 때 — 있으면 높음), 낡은 expectedRev와의 판정 순서, 코드 · detail 모양이 조각(x-errors)과 맞는지.
- **시험**: 고친 기존 통합 3건이 ‘자동 생성에 기대던 것을 명시 시작으로 바꾼 것’뿐인지(기대를 약하게 만든 곳 — 단언 삭제 · skip), 새 시험이 결과(행 없음 · 코드 · detail)를 단언하는지.
- 조정자가 아는 것(지적하지 않음): 3 · 4번 미구현(계약 뒤) · BH-model-502(P3) · 보강 시험 model-g6b07-b 781(F-730) · 합격 E2E 미실행.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 40줄 이내(접두 TPG6F10-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
