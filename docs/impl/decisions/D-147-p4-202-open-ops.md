# D-147 T-P4-202 — 공개 operation 목록에 세션 전용 8줄 더하기 허락

- 일시: 2026-12-14(KST). 근거: T-P4-202 질문(앱 계약 대조 7건 중 org '세션 전용' · iam-me 대조), 201이 만든 fixture(org.open-operations.json · iam-me.open-operations.json — 주석 '202가 더한다(계약 담당 또는 조정자 승인)'), D-144 ①. 위임 모드(계약 파일 — 사후 검토).

## 결정
1. 202(BE)가 packages/api-client/contract/open-operations.json에 **201 fixture의 세션 전용 operation 8줄을 글자 그대로** 정렬 순서대로 더한다.
   - org 3: orgCreateMyRoleRequest · orgGetMyRoleRequest · orgWithdrawMyRoleRequest
   - iam-me 5: iamEndMyDelegation · iamGetMyAccount · iamGetMyDelegation · iamGetMyPermissions · iamSetMyDelegation
2. 다른 계약 조각 · 줄은 바꾸지 않는다. 권한 영향: 모두 자기 자신 대상 @session, 새 권한 id 없음.
3. 302도 이 파일 줄을 옮길 수 있다(D-143). 병합 충돌은 조정자가 푼다(줄 합치기).

## 되돌리기
- 8줄을 빼면 이전과 같다(그러면 앱 계약 대조 시험이 빨강).
