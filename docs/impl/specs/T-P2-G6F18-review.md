역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 D:/project/DBModeler/docs/impl/specs/T-P2-G6F18.md(## 할 일 1 ~ 6 — 7 · 8은 조정자가 나중에 더함: 7 = model-versions 조각의 제출 409 CONFLICT_DUPLICATE 설명 · 다음 버전 시작 설명을 D-070 1에 맞춤, 8 = Area.reviewDocId(진행 중 확정 신청 문서, 볼 수 있을 때만)), 설계 docs/arch/01-backend-architecture-v1.md §13.2
작업: T-P2-G6F18 리뷰 — worktree t-p2-g6f18. **커밋 `3439f75f` 하나**(`git diff ab09bfd9..3439f75f` — packages/domain(approval-model.ts · intake.ts) · packages/db(0019_snapshot_schema_name.sql · schema-snapshots.ts) · packages/api-client(조각 · 생성물) · apps/api/src/*-contract.ts · apps/api/openapi/openapi.json + 시험). 생성물(packages/api-client/src/generated · openapi.json)은 **조각에서 명령으로 만든 결과인지만** 본다.
모델 · effort: gpt-6.2-sol · medium (처음)
## 규칙
- 지적은 심각도(치명 · 높음 · 중간 · 낮음) + 근거 줄. 막는 실패 = 치명 · 높음. 중간 · 낮음은 8건 이내로.
## 중점
- **옛 기록 · 옛 응답 호환**: 새 칸이 모두 선택 칸인지, 옛 제출 사본 메타(check에 묶음 칸 없음) · 옛 사본 행(schema_name null) · 옛 요청(area 없음)이 그대로 통과하는지. 1번 파서가 ‘묶음 합 ≠ block · warn’이면 기록 없음으로 처리하는 것이 **옛 check(block · warn · rulesVer)까지 버리는 길**이 되지 않는지.
- **0019**: 지우는 것 없음 · 기존 행 보존 · 제약(snapshots_schema_name_ck)이 기존 행(null)과 앞으로의 값(시스템 스키마 이름 규칙)을 막지 않는지, 되돌리기 SQL.
- **열람 노출(4 · 5 · 7 · 8)**: 조각 설명이 ‘볼 수 있을 때만’ 칸을 낸다고 못박는지(docId · reviewDocId), noEditor가 area.create 호출자에게만 나가는지, ApprovalCreate.area 오류가 없는 · 범위 밖 · 사용 중지 영역을 구분해 영역 존재를 드러내지 않는지. 4번 판정 확인(rules 시험 appr-dict-area.test.ts)이 실제로 area 있는 사전 문서에서 열람 답이 같음을 단언하는지.
- **목업 근거**: 3번 stdEst 칸 뜻 · 최대 5 · LOW 50이 목업 import-excel.html 485 ~ 493과 맞는지, 5번에서 noEditor를 고른 이유가 목업 system.html 141과 맞는지.
- **범위**: 할 일 밖의 조각 변경 · 기존 필수 칸 변경 · 오류 코드 추가가 없는지. 고친 기존 시험 2건(snapshots.test.ts · model-work-fragment.test.ts)이 칸 목록 추가뿐인지.
- 조정자가 아는 것(지적하지 않음): 값 채우기(BE) · 화면(FE)은 병합 뒤 · F-728의 BH-system-027(후보 목록)은 이 칸으로 풀리지 않음 · 8번 · 0019 통합 · rules 시험은 RED를 따로 남기지 않음.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 보고는 50줄 이내(접두 TPG6F18-). outcome: 막는 실패 0이면 succeeded, 아니면 failed.
