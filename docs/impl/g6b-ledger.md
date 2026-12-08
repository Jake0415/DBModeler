# P2 G6 보강 장부(D-069)

보강 작업(T-P2-G6B01 ~ 17)이 보고한 **실패 행**(구현 결함 → FE/BE 수정 작업)과 **배정 재검토 행**(assign.json 정정)을 모은다. 수정 작업이 병합된 뒤 그 보강 시험을 병합한다(D-027 — main E2E가 실패로 남지 않게).

## 결정(작업별)
| 작업 | 행 | 결정 |
|---|---|---|
| G6B12 | BH-system-013 · 032 | (가) 채택: 권한을 빼는 변경(역할 · 담당 · 기한)은 세션을 끝낸다(users.service 283 · 15-rbac) → 열린 화면의 실행은 로그인 화면 ‘계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다’로 간다. 목업 토스트(system.html 141 · 249)는 세션이 유지되는 403(예: 다른 사용자의 동시 변경으로 대상 권한이 바뀐 경우)에만 해당. 시험 기대를 이 규칙으로 고친다. |
| G6B08 | BH-dictionary-068 | 제외: 사양상 닿을 수 없는 방어 분기(목업 EDIT_FIELDS 모든 종류가 설명 · 적용 범위 공유 — app.js 1100) |
| G6B08 | BH-dictionary-109 | 못 덮음 — 모델 화면 사용처 자료 필요. 모델 보강(B01 ~ 07) 뒤 따로 처리 |
| G6B08 | BH-dictionary-113 · 107 | 조사 표기(은/는 · 로/(으)로) 차이는 followups(낮음) |

## 실패 행 → 수정 작업
| 작업 | 행 | 고칠 곳(보고 추정) | 수정 작업 |
|---|---|---|---|
| G6B12 | BH-system-012 · 026 | FE — 다른 탭 사용자 바뀜 다시 확인(staleRoleToast · areaActWhy, app.js 1428 · 288) | 미정 |
| G6B12 | BH-system-014 | FE · BE — 담당 모델러 없는 시스템에 영역 만들 때 경고 토스트(system.html 141) | 미정 |
| G6B12 | BH-system-019 · 076 · 077 | FE · 계약 — 작성 상태(작업 전 · 작업 완료 등) 배지 · 칩 · 테이블 수 0 · 담당 이름(app.js 713 · system.html 39 · 150 · 152) | 미정 |
| G6B12 | BH-system-027 | FE · 계약 — 담당 모델러 후보 = 이 시스템을 편집할 수 있는 사용자 전체(system.html 197) | 미정 |
| G6B08 | BH-dictionary-107 · 108 · 114 · 121 · 122 | FE — 사전 검사 문맥 연결(check.ts DEFAULT_CHECK · ctx null — 202b), 같은 이름 · 약어 바꿈 함께 담김 · 분석 중 · 분석 결과(목업 550 ~ 564 · 643 ~ 660) | 미정 |
| G6B08 | BH-dictionary-012 | FE — 사용자 바뀜 알림 [새로고침] 버튼 | 미정 |
| G6B08 | BH-dictionary-021 · 022 · 119 | FE — 바구니 먼저 보기(폼 접기 · [＋ 새 항목 쓰기], 목업 24 · 116 · 841 · 842) | 미정 |
| G6B08 | BH-dictionary-025 | 계약 · FE — 금칙어로 찾은 표준 행 대신 쓰기 안내(F-307) | 미정 |
| G6B08 | BH-dictionary-058 · 061 | BE 계약 · FE — 기관 목록 변경일 · 사용 열 · 진행 중 신청 체크 흐림(목업 318, FB-5) | 미정 |
| G6B08 | BH-dictionary-069 · 105 · 118 | 계약 · FE — 단어 바꿀 칸 전체 · 적용 범위 칸(app.js 1100 · dictionary.html 113 · 746) | 미정 |
| G6B08 | BH-dictionary-076 | FE — 참조 남은 단어 [삭제 담기] 흐림 + 이유(목업 337) | 미정 |
| G6B08 | BH-dictionary-110 · 115 | FE — 형식단어 안내 · 변경 폼 닫기 뒤 이전 폼(목업 553) | 미정 |
| G6B10 | BH-approvals-011 | FE — 새 문서 띠 ‘1단계 담당 n명에게’ 인원 수(목업 1011 approversFor, API stepApprovers 있음) | 미정 |
| G6B10 | BH-approvals-023 | FE · 계약 — 목록 건수 칸(목업 272 d.n) | 미정 |
| G6B10 | BH-approvals-027 | FE · 계약 — 처리 이력 있는 사람의 빈 대기함 문구 ‘처리할 결재를 모두 마쳤습니다’ + 내 신청 보기(목업 273) | 미정 |
| G6B10 | BH-approvals-043 | FE — 막다른 곳 박스 바꾼 뒤 첫 문서 자동 열기(onBox autoPick) | 미정 |
| G6B10 | BH-approvals-046 · 047 | FE — 문서 요약 줄 ‘검사 통과/실패 n건’(목업 640 · 644, dictCheck null) | 미정 |
| G6B10 | BH-approvals-053 | BE 계약 · FE — 사전 문서 ‘영향’ 탭(사용처 칸) | 미정 |
| G6B10 | BH-approvals-056 | FE — 용어 카드 도메인(after.dom vs after.domain) | 미정 |
| G6B10 | BH-approvals-057 | BE · FE — 반려 항목 카드 반려자 · 단계(목업 447 rejBy · rejStep) | 미정 |
| G6B10 | BH-approvals-066 | FE — 사유 칸 Esc 뒤 [이 항목 반려]로 포커스 | 미정 |
| G6B10 | BH-approvals-071 | FE — 다른 결재자가 처리한 뒤 반려 Enter 시 옛 actions로 판단 → 알림 · 변경 없음 | 미정 |

## 배정 재검토 → assign.json
| 작업 | 행 | 새 배정 | 근거 |
|---|---|---|---|
| G6B12 | BH-system-008 · 033 ~ 050 · 054 ~ 065 · 067 ~ 073(38) | P6(영역 옮기기 · 복제 · 중지 · 삭제 · 보관함 · 30일 보관) | T-P2-405 지시서 10줄 · T-P2-401 32줄 ‘W1 밖’ · SystemPage.tsx 머리 주석 |
| G6B08 | BH-dictionary-002 ~ 011 · 013 · 014 · 015 · 019 · 086 · 020 | P3(공표 · 사전 엑셀 일괄 SC-13 · 업로드 이력 SC-15) | 01-task-list §5 · 2026-12-08 조정자 결정(dict-history.spec 머리) |
| G6B08 | BH-dictionary-031 · 032 · 039 ~ 043 · 045 | P3(F-305 필터 팝오버 · 최근 변경 계약 확장) | F-305 처리 시점 |
| G6B10 | BH-approvals-005 | P3(집계 박스 — 01-task-list 188 MD-37) | 작업 보고 |
| G6B10 | BH-approvals-049 · 075 | P3(엑셀 일괄 문서 — excel-import P3, S-23) | 작업 보고 |
| G6B10 | BH-approvals-055 | 제외(항목 없는 사전 문서는 만들 수 없음 — POST items [] → 400) | 작업 보고 |
| G6B10 | BH-approvals-017 · 052(모델 쪽) · 076 | 판정 없음(메모리 부족 중단) — G6에서 판정 | 작업 보고 |
