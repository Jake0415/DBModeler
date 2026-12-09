역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-G6F15.md, 결정 docs/impl/decisions/D-072-p2-g6-approvals-contract-gaps.md, 목업 docs/ux/mockups/approvals.html(272 ~ 273 · 460 ~ 510 · 547 · 699 · 731 ~ 732 · 768 ~ 776 · 904 · 917) · dictionary.html(95 · 274 ~ 276 · 318 · 480 ~ 481 · 535)(목업 = 사양)
작업: T-P2-G6F15 리뷰 — 범위 `0ac79d3...1711d6b`(worktree t-p2-g6f15, 브랜치 Jake0415/t-p2-g6f15, 20파일). 계약 L3: 결재함 · 사전 계약 공백 12항목 — 선택 칸 · 이력 act 2개(마이그레이션 0018) · 의견 operation 1개. BE · FE 구현 없음(BE = G6F16 · FE = G6F03 · G6F05 연결 회차가 이어받음).
모델 · effort: gpt-6.2-sol · medium
## 중점
- 마이그레이션 0018: doc_history_act_ck만 다시 만드는지(기존 행 · 칸을 지우거나 바꾸지 않는지), 새 값 목록이 옛 값을 모두 포함하는지, 스냅숏 · _journal 순서, 주석의 되돌리기 SQL이 쌓인 행을 지우지 않는지, 통합 시험이 실제 DB로 확인하는지.
- 하위 호환: 새 칸이 모두 **선택 칸**인지(기존 응답 · 기존 FE · 기존 시험이 깨지지 않는지), 닫힌 객체(additionalProperties false)에 새 칸을 넣으면서 기존 BE 응답 검증이 막히는 곳이 없는지, types.gen · openapi.json이 조각에서 다시 생성한 결과와 같은지(손으로 고친 흔적).
- 권한 · 정보 노출(가장 중요): ① `impact.use` · DictSearchItem `use` — 호출자가 볼 수 있는 영역의 컬럼만 세도록 설명에 못 박았는지(§13.2) ② `pendingDoc` — 볼 수 없는 문서 번호가 새지 않게 null 규칙이 계약에 있는지 ③ `linePreview` — 사람 이름 · 계정이 없는 수(n)뿐인지, 권한 `dict.request` ④ 의견 operation의 x-perm([dict.view, model.view])과 ‘볼 수 없는 문서 = 404’ · 서비스 재검사 요구가 계약에 적혔는지, 결재 권한 없는 열람자가 남의 문서에 의견을 남길 수 있는 것이 목업(731 ~ 732 · 768 ~ 776)과 맞는지 줄 근거로 ⑤ `approveBlock` · `recheck`가 열람만 하는 계정에 내부 정보를 더 주지 않는지. PERMS · rbac-matrix 변경이 없는지.
- 의견 계약: 본문 1 ~ 200자 · 공백만 거절 · 201 · 400 · 401 · 403 · 404 · 409(끝난 문서 · 모델 문서)가 기존 조각 규칙(C1 ~ C13 · 오류 코드 표)과 맞는지, Idempotency-Key 없이 두 번 보내면 두 행이 되는 것이 목업과 어긋나지 않는지, act `comment`를 APPR_NOTE_ACTS로 나눈 것이 기존 이력 소비 코드(문구 표 · step 판정)에서 빠진 갈래를 만들지 않는지.
- BE가 채울 수 있는 모양인지: `recheck.items[].problems`가 domain CheckProblem과 같고 `recheck.model`이 modelCheck 결과로 채워지는지(빈 갈래 · 모순), `approveBlock`의 두 값이 rules approval-flow 판정과 1:1인지, `n` · `handledAny`의 뜻이 목업 272 ~ 273과 같은지.
- 범위: 계약 담당이 apps/api의 계약 사본(approvals-contract.ts · dict-schemas.ts · openapi.json · 대조 시험)을 고친 것이 **스키마 사본 · 내보낸 문서 · 대조 시험에 한정**되는지(컨트롤러 · 서비스 동작을 바꾸지 않았는지). PENDING_OPS가 시험을 약하게 만들지 않는지(구현 뒤 빼지 않으면 실패하는지).
- 작업자가 스스로 정한 것(판단 근거를 적는다): ① linePreview에 `finalN` 추가(목업 481) ② recheck 문제 줄을 CheckProblem 모양으로 + `recheck.rulesVer` ③ 의견은 모델 문서 409 · 200자 · 멱등 키 없음 ④ 검색 항목 `pendingMine` — 목업 · 지시서와 어긋나는지.
- 조정자가 아는 것(지적하지 않음): 단어 · 용어 · 엔터티 용어 · 도메인의 ‘적용 범위’ 저장 칸 없음(069 · 105 · 118), 사전 문서의 신청 시점 검수 기준 판 기록 없음(081) — 조정자가 따로 결정한다. operations.gen의 의견 호출 함수는 BE 구현 뒤 생긴다.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만(0018_snapshot.json은 통째로 읽지 않는다 — 0017과의 diff만). orca 명령은 쓰지 않는다.
보고: 첫 줄에 치명 n · 높음 n · 중간 n · 낮음 n. 지적마다 [TPG6F15-nn] 심각도 · 파일:줄 · 문제 · 근거 · 제안. 50줄 이내. outcome: 치명 · 높음 0이면 succeeded, 아니면 failed.
