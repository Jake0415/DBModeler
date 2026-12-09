# D-071 — P2 G6 보강 실패 행을 FE · BE 수정 작업(G6F)으로 묶는다

| 항목 | 내용 |
|---|---|
| 작업 | T-P2-G6F01 ~ 13 |
| 기준 | D-069 · D-027 · D-070 · 장부 docs/impl/g6b-ledger.md · CLAUDE.md 속도 규칙 4 · 6 |
| 날짜 | 2026-12-09 |
| 결정 방식 | 위임 모드 — 조정자 추천안 결정, 사람은 사후 검토 |

## 문제
보강 작업 B01 ~ B16이 장부에 ‘미정’ 실패 행 약 140묶음(BH 약 500행)을 남겼다. 거의 모두 화면이 목업과 다른 FE 결함이고, 일부는 BE · 계약 결함이다. 보강 시험은 아직 main에 없다(D-027 — 수정 뒤 병합).

## 결정
1. **화면 폴더 단위로 작업을 나눈다**(파일이 겹치지 않게 — 동시 4 ~ 5개):
   | 작업 | 역할 | 범위(쓰기) | 장부 행 |
   |---|---|---|---|
   | G6F01 | FE | model canvas · relations · views · model.css(#grid 제외) | 노드 pointer-events · 배타 관계 · 관계선 · 보기 전환 · 메모 · 범례 |
   | G6F02 | FE | model-confirm | 표준 판정 연결(judge:null) · ‘막음’ · 확정 신청 aria-disabled · 검증 패널 |
   | G6F03 | FE | dictionary | 사전 검사 문맥(202b) · 바구니 · 초안 · 담기 문구 · 적용 범위 |
   | G6F04 | FE | dict-grid · model.css #grid 한 곳 | 표 숨김 CSS · 키보드 · 열 · 검사 · 고치기 방식 |
   | G6F05 | FE | approvals | 결재 검사 결과 포트(dictCheck=null) · 의견 · 실행 취소 · 자기 승인 흐림 · 알림 문구 |
   | G6F06 | FE | standardize · import-excel | G6B14 행 |
   | G6F07 | FE | system · ddl · 기본 영역/시스템 | G6B12 · G6B15 FE 행 |
   | G6F08 | FE | model panel · grid(표 보기) · dict(사전 탭) | 속성 표 · 상세 · 표 보기 · 사전 탭 |
   | G6F09 | FE | model 트리 · trash · 머리 · 띠 · recover | 트리 행 · 지운 항목 · 머리 배지 · 복구 비교 |
   | G6F10 | BE | apps/api 모델 버전 · 산출물 | D-070 1(확정 때 다음 버전 자동 생성 제거 · 명시 시작) · 중복 신청 CONFLICT_DUPLICATE · 제출 사본 check 칸 · 사본 DDL 제출 당시 스키마 |
   | G6F11 | BE | apps/api 사전 · 결재 | usages 늘 [] · 영향 탭 자료 · 먼저 들어온 신청 충돌 코드 · DA 재검사 · 반려 항목 바구니 · 반려자 · 자기 승인 감사 종류 |
   | G6F12 | 계약 → BE → FE | 작성 상태 FB-3 | model 528 · 530 ~ 534 · system 019 · 076 · 077 — **계약 1단계 결과 채택(2026-12-09)**: 경로는 기존 버전 규칙 PUT /areas/{areaId}/versions/{ver}/work(지시서의 /models/{id}/… 대체) · 오류는 있는 코드 CONFLICT_STALE_REVISION · LOCK_HELD · CONFLICT_STATE(새 코드 없음) · 권한 model.edit(PERMS 변경 없음) · 0017은 칸 5 + 제약만 더함(지우는 것 없음) · 읽기 칸(work · 테이블 수 · 담당 이름 · 결재 단계 · 신청 시각)은 새 조각 model-work에 ‘더할 칸’으로 두고 **기존 조각(model-versions · catalog) · 앱 사본 · types.gen으로 옮기는 일은 G6F12b가 맡는다 — 그 조각 파일에 한해 packages/api-client 쓰기 허용**(apps/api 대조 시험이 글자까지 비교해 계약 · BE를 한 작업에서 함께 바꿔야 G4가 안 깨짐. 되돌리기: 칸은 선택 칸이라 조각에서 빼면 됨) |
   | G6F13 | QA(도구) | e2e/states · 생성기 | MS 목업 예시 데이터 API 준비 + 생성기 P2 fixme 해제 · MS 단언 강도(TPG6B15-07 ~ 10) |
   | G6F14 | 계약 | api-client 조각 | 사전 검사 문맥 GET /dictionary/check-context(CheckCtxInput 모양 · dict.request · ETag) — G6F03 질문(msg_442a01177b8e) (A) 채택. BE 구현은 G6F11 7번, FE 연결은 F03 · F04 수정 회차 |
   | G6F15 | 계약 | domain · db(0018) · api-client 조각 | G6F11 질문(msg_3fbd134ec5db) 추천안 채택 — ApprovalDetail.impact · warnAtSubmit · 이력 final_unassigned(제약만 다시 만드는 0018, 지우는 것 없음) + F-685 ①②③(DictSearchItem 칸 · 적용 범위 칸(칸이 있는 종류만 — 없으면 마이그레이션 없이 보고) · 결재선 미리보기는 수 · 여부만). PERMS 변경 없음. G6F12 병합 뒤 시작 |
2. **합격 시험 = 보강 E2E**: 수정 작업은 보강 브랜치에서 시험 파일을 가져와 쓰되 커밋하지 않는다. 시험은 고치지 않는다(목업과 다르면 보고).
3. **병합 순서**(D-027): 화면의 수정 작업 G4 → 병합 → 그 화면의 보강 브랜치 병합. 수정 뒤에도 남는 실패는 G6 판정에서 실패로 센다(숨기지 않음).
4. **배정 재검토 추가**: G6B07 BH-model-500 · 501 · 508(논리 변경 대기 띠 · [물리에 반영] · 반영 전 값)은 model-doc `pm`이 602m에서 보류(F-498)돼 P3 — G6B15 ddl-042 · 044와 같은 처리.
5. 수정 작업은 제품 기능 작업이라 수정 최대 5회(속도 규칙 2 대상 아님). 재리뷰 범위 제한(속도 규칙 1)은 그대로.

## 영향
권한표 변경 없음. 비용: FE 9 · BE 2 · 계약 1 · QA 1, 동시 4 ~ 5개로 하루 반 안팎. 그 뒤 G6 1회차.
