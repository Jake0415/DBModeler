# T-P4-006 리뷰

## 리뷰 1(gpt-6.2-sol · medium) — 182293f7

```
• 치명 0 · 높음 4 · 중간 0 · 낮음 0
  [TP4006-01] 높음 · approvals-g6b11.spec.ts:335
  F-862 단언은 현재 v3오류도 통과시킵니다. 정규식을 직접 실행해 기록 없음 분기와 두 판이 같은 분기에서 모두 확인했습니다.
  검사 탭 전체의 부분 일치 대신 기준 표시 요소를 좁혀 판 번호와 문구 끝까지 확인하세요. 근거는 F-862 (D:/project/
  DBModeler/docs/impl/followups.md:870)와 변경된 단언 (e2e/behaviors/approvals-g6b11.spec.ts:335)입니다.
  [TP4006-02] 높음 · uploads-p3.spec.ts:360
  BH-approvals-162는 엑셀 일괄 신청 직후의 안내와 링크를 검증합니다. 모델에서 온 용어 신청 직후의 안내와 [표준 맞추기에서
  반영] 링크, model.edit가 없을 때 숨김은 검증하지 않습니다. S-18의 용어 링크 단언은 승인 완료 상세를 대상으로 합니다. ?
  new=1&doc=ID 화면에서 빠진 분기를 검증하세요. 근거는 동작 목록 (docs/impl/trace/behaviors/approvals.json:2183)과 S-18
  단언 (e2e/scenarios/s18-first-standardize.spec.ts:531)입니다.
  [TP4006-03] 높음 · uploads-p3.spec.ts:325
  BH-approvals-163의 완료된 엑셀 일괄 문서 시험은 초록 띠의 문구만 확인합니다. [모델 엑셀 가져오기] 링크가 없어지거나 목
  적지가 바뀌어도 통과합니다. 완료 상세의 #batch-next 안에서 링크와 /import-excel 목적지를 확인하세요. 근거는 동작 목록
  (docs/impl/trace/behaviors/approvals.json:2193)과 완료 상세 단언 (e2e/behaviors/uploads-p3.spec.ts:325)입니다.
  [TP4006-04] 높음 · uploads-p3.spec.ts:290
  BH-approvals-100의 엑셀 갈래는 결재함에서 재신청 버튼을 누른 뒤 이동한 화면의 안내를 확인합니다. 결재 상세 하단에서 신
  청자로서와 새 신청번호로 만들어집니다가 빠져도 통과합니다. 클릭하기 전에 결재 상세 하단에서 두 문구를 확인하세요. 근거
  는 동작 목록 (docs/impl/trace/behaviors/approvals.json:1345)과 재신청 단언 (e2e/behaviors/uploads-p3.spec.ts:290)입니
  다.
  G6 원본 기록에서 BH-uploads-030의 409 실패 뒤 결재 5개 ID가 붙은 직렬 테스트 3개가 건너뛰어진 사실을 확인했습니다. 030
  수정은 T-P4-007로 main에 병합됐습니다. BH-approvals-081의 새 사전 신청은 서버가 신청 시점 판을 저장하고, 기존 시험이 화
  면에서 두 판이 같은지 확인합니다. git diff --check는 통과했고, Playwright는 재실행하지 않았습니다.
```

- 높음 4건 → 수정 1.
