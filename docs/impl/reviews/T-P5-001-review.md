# T-P5-001 리뷰

## 리뷰 1 — Jake0415/t-p5-001 ab4e22a8 (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 5 · 중간 1 · 낮음 0
[TP5001-01] 높음 · apps/api/src/audit/kinds.ts:100 · F-1509 변경으로 기존 업무 검토 승인 감사 행이 결재 종류와 biz 단계
분류에서 빠진다. 두 라벨을 모두 인식하게 하고 새 이력은 목업 라벨로 검증한다. 근거 D-159 ⑭, BH-audit-012.
↳ apps/api/test/audit/audit-kinds-apl.test.ts:44 및 :161 실패 재현. apps/api/test/integration/approvals-biz.test.ts:162
는 새 라벨로 기대값 갱신 필요. e2e/scenarios/s25-biz-review.spec.ts:317은 서버 라벨을 따라가며, apps/web/test/
approvals-biz.test.ts:65는 통과했다. apps/web/test/settings-perms.test.ts:103도 현재 통과했으나 F-1429 문구를 연결하면
업무 검토 승인자의 최종 승인 금지 안내가 빠진다. 기존 안내를 보존한다.
[TP5001-02] 높음 · packages/domain/src/iam-admin.ts:28 · 삭제 이력 집계에 intake.batches, intake.dict_baselines,
intake.common_batches의 삭제 제한 FK가 빠졌다. 해당 참조를 has_history에 포함해 삭제 전 확인과 실제 삭제가 같은 409 판
정을 내리게 한다. 근거 BH-settings-130·138.
[TP5001-03] 높음 · packages/api-client/contract/fragments/iam-users.openapi.json:1378 · 역할 변경 요청은 사유 없이 거절
할 수 있다고 했지만, 기존 요청 스키마는 why를 필수로 요구한다. 요청 본문 계약에 종류별 필수 조건을 반영하고 두 경로를
검증한다. 근거 BH-settings-122, packages/api-client/contract/fragments/org.openapi.json:5152.
[TP5001-04] 높음 · packages/db/src/test-accounts.ts:132 · F-1273이 재현 가능하다고 판정했으나 지정된 시험용 시드가 없
다. 검증 뒤 다른 계정이 같은 항목을 예약하는 상태를 준비하고 BH-excel-import-124의 409를 검증한다. 근거 D-159 ⑮.
[TP5001-05] 높음 · packages/domain/src/home.ts:42 · 진행 중인 연결 신청을 한 건만 담으며, 열람할 수 없으면 submit으로
떨어진다. 연결 신청의 존재 여부와 공개 가능한 문서 번호 목록을 구분해 linkWait를 유지한다. 근거 BH-home-026, docs/ux/
mockups/home.html:146.
[TP5001-06] 중간 · packages/domain/src/dict-batch.ts:488 · 재판정 전 대기 상태가 아니면 오류·제외 행도 겹침으로 집계한
다. 기존 신청 대상 판정을 재사용하고 오류·제외 행의 전이를 시험한다. 근거 packages/rules/src/dict-batch.ts:853.
검증 · 지정 커밋 기준 Vitest 64건 통과, 감사 2건 실패. 통합·E2E는 정적으로 확인했다. 0042는 nullable 열 3개와 CHECK를
추가하며 스냅샷·journal이 일치한다. PERMS와 RBAC 매트릭스 변경은 없다.

- 조정자 확인: 리뷰 전에 이 브랜치에서 apps/api/test/audit/audit-kinds-apl.test.ts 2건 실패를 재현했다(= TP5001-01).
- TP5001-04 조정자 판단: 막는 실패에서 뺀다. F-1273 상태는 두 계정 API 순서로 재현할 수 있어 시드가 필요 없다(E2E는 DB 직접 쓰기 금지 — API 준비가 맞음). D-159 ⑮의 ‘시험용 시드’는 ‘재현 준비’로 읽는다. 409 overlap 시험은 BH-excel-import-124를 붙이는 BE · E2E 작업이 맡는다 → F-1575.
- 판정: 높음 4(01 · 02 · 03 · 05) → 수정 1(opus-5-5 medium, t-p3-104). 01은 범위 밖(apps/api · e2e)이지만 main을 깨지 않으려면 함께 고쳐야 해서 조정자가 최소 범위만 허락한다. main G4 실패(packages/domain/test/work-state.test.ts — 401이 model.html을 바꿔 줄 번호 의존 시험이 깨짐)도 계약 범위라 이 수정에 넣는다. 중간 06 → F-1574.

## 재리뷰 1 — d7f93efc (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 1 · 중간 0 · 낮음 0
• TP5001-01 고침 · 옛·새 승인 라벨 모두 결재·biz로 분류합니다. appr.final의 업무 검토 승인자 금지 안내를 보존했고 시험
  기대값도 확인했습니다.
• TP5001-02 고침 · 삭제 제한 FK 4개를 계약에 명시하고 DB 제약 목록과 대조합니다.
• TP5001-03 고침 · x-body-by-kind에서 역할 변경 거절만 why를 선택으로 두고 두 경로를 검증합니다.
• TP5001-04 후속 이관 · F-1575.
• TP5001-05 고침 · linkPending과 linkDocs를 분리해 열람 가능한 번호가 없어도 linkWait를 유지합니다.
• TP5001-06 후속 이관 · F-1574.
• G4 일부 · 줄 번호 의존은 제거했으나 기존 경로별 단언이 약해졌습니다.
• [TP5001-07] 높음 · packages/domain/test/work-state.test.ts:84 · 버튼의 ‘작업 완료 풀기’ 감사 호출을 빼도 나머지 두 호
  출로 통과합니다. 수정 지시서 4줄의 단언 보존 요건에 맞춰 기존 두 경로를 내용으로 각각 확인해야 합니다.
검증 · 관련 단위 시험 81개 통과. 통합·E2E는 이번 재리뷰에서 재실행하지 않았습니다.

- 판정: TP5001-07 높음 = 이번 수정이 만든 회귀(시험 약화) → 수정 2(opus-5-5 medium, t-p3-104). 나머지 고침.

## 재리뷰 2 — 7bc5152a (gpt-6.2-sol · medium, 2026-12-15)

• 치명 0 · 높음 1 · 중간 1 · 낮음 0
TP5001-07 고침 · 감사 경로 네 곳에서 pushAudit 호출을 하나씩 제거했을 때 해당 경로의 단언이 각각 실패했습니다.
[TP5001-08] 높음 · packages/domain/test/work-state.test.ts:101 · 기존 BH-model-534의 작업 완료 표시 전체 1회 단언이 빠
졌습니다. model.html:366의 알림 블록 직후에 같은 호출을 추가하면 이전 시험은 실패하고 새 시험은 통과합니다. 경로별 단언
과 함께 전체 1회 단언을 복원해야 합니다.
[TP5001-09] 중간(후속) · packages/domain/test/work-state.test.ts:23 · 풀기 버튼의 블록이 첫 줄바꿈에서 끝납니다. 같은
분기 안에서 pushAudit를 다음 줄로 옮기기만 해도 시험이 실패합니다.
검증 · work-state.test.ts 8개 통과. 호출 삭제·중복·줄바꿈은 메모리에서 검증했습니다.

- 판정: TP5001-08 높음 = 이번 수정이 만든 회귀(전체 1회 단언 빠짐) → 수정 3(Codex gpt-6.2-astra · high, D-153). TP5001-09 중간 → F-1590.

## 재리뷰 3 — 6395678a (gpt-6.2-sol · high, 2026-12-15)

• 치명 0 · 높음 0 · 중간 0 · 낮음 0
T-P5-001 재리뷰 3 (6395678a) 통과.
• TP5001-08 고침 · packages/domain/test/work-state.test.ts:103에서 전체 감사 호출을 작업 완료 표시 1회, 풀기 3회로 검증
  합니다. docs/ux/mockups/model.html:366 직후에 각 호출을 하나씩 추가한 메모리 사본은 모두 전체 개수 단언에서 실패했습
  니다.
• TP5001-07 고침 유지 · packages/domain/test/work-state.test.ts:102의 경로별 단언이 유지됐습니다. 네 경로에서 호출을 하
  나씩 제거하자 각각 해당 경로의 단언이 실패했습니다.
• work-state.test.ts 단위 시험 8개 통과.

- 판정: 통과(높음 0). 병합.
