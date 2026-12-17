# T-P6-R01 리뷰

## 리뷰 1(gpt-6.2-sol medium, main...760d3464) — 높음 1 → 수정 1

치명 0 · 높음 1 · 중간 2 · 낮음 0

- **[TP6R01-01] 높음 · [outputs-p3.spec.ts:182](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/behaviors/outputs-p3.spec.ts:182)** · 문서 번호가 선택 사항이라 버전 목록을 받기 전이나 문서 번호 표시가 빠진 경우에도 단언이 통과합니다. `tmod`는 v2 확정 신청자이므로 문서 번호를 열람할 수 있습니다. 목업 `outputs.html:126`과 D-094 §6에 따라, 열람 가능한 계정에서는 v2 확정 신청 응답의 `docId`까지 포함한 문구를 기다려 검증하세요.
- **[TP6R01-02] 중간 · [std-align-api.ts:28](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/fixtures/std-align-api.ts:28)** · 첫 페이지의 속성 상태만으로 `모두 ok`를 판단합니다. API는 갱신이 필요한 판정과 후속 페이지를 반환할 수 있어, 현재 판정이나 다음 페이지에 `okapply`가 남아 있어도 준비가 끝날 수 있습니다. 최신 판정을 기다리고 전체 속성을 확인한 뒤 `0`을 반환하세요.
- **[TP6R01-03] 중간 · [std-align-api.ts:40](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/fixtures/std-align-api.ts:40)** · 적용 API는 실제 변경이 없을 때도 `applied: 0`과 재검토 목록을 담아 성공 응답을 반환할 수 있습니다. 도우미는 요청한 행 수를 적용 건수로 반환해 미적용을 숨깁니다. 응답의 `applied`와 `review`를 확인하고, 선택한 속성의 적용이 누락되면 준비 단계에서 실패시키세요.

추적 태그와 산출물 본문 단언은 유지됐습니다. 변경된 준비는 화면과 공개 API를 사용하며, `모두 ok` 분기 이후에도 호출부의 단언은 실행됩니다. 개인정보 속성과 v2 가져오기를 용어 반영 앞으로 옮긴 변경은 용어·도메인 연결과 연결 용어 삭제를 확인하는 기존 시험 의도를 유지합니다.

`outputs-p3` 280행·323행의 잔여 실패는 작업자 보고와 코드 경로가 일치합니다. 가져오기는 `s=ok`를 기록하고, `complianceMarkOf`는 연결 `term`이 없는 `ok`를 제외합니다. 그 결과 산출물에서 주문번호 사용 행과 선택한 주문 테이블의 사용 위치가 빠집니다. 목업 `outputs.html:172`는 `s=ok`인 속성을 집계합니다.

`main...760d3464`를 정적 검토했고 `git diff --check`는 통과했습니다. E2E는 재실행하지 않았습니다.
- 조정자 판정: 01 → 수정 1. 02 · 03 중간 → F-1761 · F-1762. 280 · 323 남은 실패는 D-181 → T-P6-R05.

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 af5995cc) — 통과

치명 0 · 높음 0 · 중간 1 · 낮음 0

**[TP6R01-RR1-01] 중간 · 후속 · [outputs-p3.spec.ts:193](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/e2e/behaviors/outputs-p3.spec.ts:193)**  
열람 불가 분기가 기대하는 `v2 확정본 (공식)`은 브라우저가 버전 목록을 받기 전에도 표시됩니다. 별도 API 호출로 목록을 받아도 브라우저의 목록 반영은 보장되지 않아, 번호 숨김을 확인하기 전에 단언이 통과할 수 있습니다. `docId: null`인 목록을 반영한 뒤의 문구는 목업의 문서 번호 없는 표기와 같은 `v2 확정본 (공식) · 결재 문서 기록 없음`입니다. 브라우저의 목록 반영을 기다린 뒤 이 문구 전체를 단언하세요. [목업 문구](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/docs/ux/mockups/outputs.html:126) · [버전 선택지 생성 규칙](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-101/apps/web/src/pages/outputs/outputsRules.ts:126)

**[TP6R01-01] 해결.** `tmod` 경로는 v2 확정 신청 응답의 `docId`를 저장하고, 선택된 항목이 `v2 확정본 (공식) · <docId>`와 정확히 일치할 때까지 기다립니다. 목록 로딩 전 번호 없는 문구로는 이 단언을 통과할 수 없습니다.

`760d3464...af5995cc`의 정적 리뷰와 `git diff --check`를 완료했습니다. E2E는 재실행하지 않았습니다.
- 조정자 판정: 막는 지적 없음 → 병합. 중간 1 → F-1764. 남은 2건(outputs-p3 280 · 323)은 D-181 · R05.
