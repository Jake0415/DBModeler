역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-601b.md
작업: T-P2-601b 리뷰 — 범위 `00d53b9...a4d78ba`(worktree t-p2-601b, 브랜치 Jake0415/t-p2-601b). 계약 L1(제품 계약 — 수정 5회 규칙).
모델 · effort: gpt-6.2-sol · medium
## 중점
- F-449(modelVersionsGetSnapshot 설명): 확정본 = model.view + 조회 범위, 결재 중 · 반려 · 회수 사본 = 연결 문서 열람(못 보면 404), 문서 여럿이면 ‘호출자가 열람할 수 있는 가장 최근 문서’, 없으면 확정본 docId null. 설명이 서로 · 다른 operation(approvalsListSnapshotItems)과 모순 없는지, 정보 노출(못 보는 문서 id가 새지 않는지).
- ModelSnapshot.docId required + nullable 결정이 기존 apps 스키마 · 생성 파일과 어긋나지 않는지.
- F-450: packages/domain/src/model-snapshot.ts NOTIFY at 검증 — 연도 0000~0099 허용 · 없는 날짜(윤년 아닌 2/29 등) 거름 · 시간대 처리.
- outputs 조각: 새 선택 칸(DdlTable · ComplianceEntity · ComplianceViolationLink · DdlView.tables/lineEntity/syncPending/piiCount · DdlBasis.step · Compliance.entities · Export.byName)이 **required를 바꾸지 않았는지**(기존 클라이언트 · 703 화면 호환), 403 · 409 detail.step 설명과 예시 오류 코드가 packages 오류 코드 목록과 맞는지.
- F-432: 해시 pattern ^sha256:[0-9a-f]{64}$ 를 붙인 칸이 실제 서버 값 형식과 맞는지(이미 다른 형식을 내는 곳이 없는지).
- EXPORT_QUEUE_CHANNEL = 'outputs_export_queued' 상수 위치 · 이름(Postgres 채널 이름 규칙 63자 · 소문자).
- 시험이 실제 조각 내용을 확인하는지(빈 단언 아님).
- 이미 넘긴 것(지적하지 않음): 동작 구현(602 · 702 몫), 테이블 정의서 미리보기(P3), 생성 파일(openapi.json · types.gen.ts — 두 operation이 아직 내보낸 문서에 없음).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2601b-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
