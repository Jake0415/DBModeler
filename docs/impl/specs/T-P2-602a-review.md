역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-602a.md
작업: T-P2-602a 리뷰 — 범위 `deaa487...43f51be`(worktree t-p2-602a, 브랜치 Jake0415/t-p2-602a). 계약 L3(rules · domain · db 0011 · 조각 — 제품 계약, 수정 5회 규칙).
모델 · effort: gpt-6.2-sol · medium
## 중점
- rules.modelCheck: 목업 app.js modelCheck와 코드 · 등급 · 문구 · 순서 일치(작업자가 목업 원본 실행기로 대조 — test/mockup-model-check.ts), del · ref 거르기, syncPend(editing이면 warn), fkMiss를 fkOf 기준으로 바꾼 차이가 DDL · 게이트 B와 일관되는지, 서버 출처 없는 항목(xDiff · fkCand · 편집 행) 생략이 신청 차단 판단을 약하게 하지 않는지.
- stdJudge · stdJudgeMap: 순수 함수, 판정 이름 · 코드 표, 엔터티 행을 entity-term으로 찾는 차이, 이음동의어 · 금칙어 처리, 열린 신청(req) · 폐기(gone) 판정.
- 0011: check_ver 칸 · CHECK(origin submit이면 필수), 601 불변 트리거 · 제약 이름 유지, F-379 복합 외래 키(UNIQUE 먼저 · 이름 유지 · 데이터 삭제 없음 · 기존 데이터에서 실패하지 않는지).
- collab RPC 상수(collab-rpc.ts): 비밀 비교(sha256 + timingSafeEqual · 교체 중 두 줄), 본문 상한, 시간 제한, 오류 대응표(collabRpcErrorOf), parse* 형 검사가 거부 입력에 안전한지.
- 조각: ModelCheckItem · ModelCheckBlockedDetail, 422 예시, 공개 operation 변경 없음(생성물 미생성 근거).
- 조정자 결정(지적하지 않음): ① judge 없으면(stdJudged false) 신청을 막고 503 — fail closed 승인. ② 603 계약 공백(F-455)은 T-P2-602a2로 분리. ③ phys(물리 기준) 출처는 followup F-481 — 지금 서버는 phys = null(syncBasis none). ④ xtype 계산 위치는 F-482.
- worktree의 typecheck · api:check 실패(F-397 — node_modules 접합)는 환경 문제라 지적하지 않는다(병합 G4 main에서 확인).
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과, 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(ID 접두 TP2602a-). outcome: 막는 실패 0이면 succeeded. 보고 전송.
