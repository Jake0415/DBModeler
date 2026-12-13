# D-130 T-P4-101 작업자 질문 3건 · 리뷰 1 처리

- 일시: 2026-12-13(KST). 근거: T-P4-101 보고(6c2a100f), [리뷰](../reviews/T-P4-101-review.md), 위임 모드(조정자 추천안 결정 · 사후 검토).
- 사후 검토용 — progress ‘확인 필요’에 올림.

## 결정
1. **세션 전용 operation 4개의 open-operations.json 줄은 T-P4-102(BE)가 넣는다**(계약 파일 예외 허용). 앱 문서에 실리는 같은 커밋에서 넣어야 C10(문서에 없는 operation 금지)을 지킬 수 있다. 102 지시서에 쓰기 범위로 명시한다. 4개 모두 경로 id 없는 자기 대상이고 권한표(PERMS)는 바뀌지 않는다.
2. **이름 · 부서 수정 요청의 확인자 = Admin(users 권한)** — 목업 mypage ‘관리자(Admin)가 승인’ 그대로(목업 = 사양). 기관 담당자(admin.confirm) 확인은 역할 · 정책 요청에만.
3. **MD-43 알림 문구**(candReviewText)는 목업에 없어 작업자가 dictChangedText 꼴로 정한 것을 잠정 채택한다. UX 확인은 F-1348.
4. **리뷰 1 TP4101-01**: 확인 직전 시작 값이 바뀐 요청은 지시서대로 **stale 저장 + 감사 기록 뒤 409 CONFLICT_STATE**(200 applied:false 아님) — 화면이 ‘다른 변경이 먼저 반영됨’을 분명히 알리게 한다.
5. **리뷰 1 중간 3건(05 ~ 07)도 수정 1에서 함께 고친다** — 계약 작업은 잠금 파일 때문에 하나씩만 돌므로 나중에 따로 띄우는 비용이 더 크다. 재리뷰는 이 셋도 고침 여부만 본다.
6. **catalog-fragment.test.ts 겹침**: T-P4-G4F1(main 병합)과 101이 같은 시험을 고쳤다. 101 수정 1에서 main을 합치고(조정자 지시) G4F1 쪽(ScopeDeniedDetail toEqual 비교)을 살린 채 TP4101-04를 고친다.

## 되돌리기
- 1: 102 커밋의 open-operations.json 4줄을 빼면 된다(앱 문서에서도 빠져야 함).
- 2: adminConfirmPerm의 이름 · 부서 종류 매핑 한 줄.
- 4: 계약 응답을 200 applied:false로 돌리면 된다(화면은 두 경우를 모두 처리 가능).

7. **(추가 — T-P4-002b 질문)** model-imports.openapi.json HeaderColumn.status enum에도 `append`를 더한다(앱 문서의 HeaderColumn 컴포넌트가 하나라 두 대조 시험이 함께 녹색일 수 없음 · rules HeaderStatus가 이미 5값). 계약 한 줄이라 002b가 고친다(엄격 비교 유지). 되돌리기: 그 enum 값 하나 빼기.
