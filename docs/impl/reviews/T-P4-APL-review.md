# T-P4-APL 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 높음 3 → 수정 1
```
• 치명 0 · 높음 3 · 중간 1 · 낮음 0
  [TP4APL-01] 높음 · apps/api/src/audit/kinds.ts:126 · 공통표준 일괄 반영은 최종 승인 감사에 apply: queued를 남기고
  worker가 문서를 완료한다. 그래서 반영이 끝나도 마지막 승인 행의 docCompletes가 false이고 사전 반영 칩과 CSV 보충 문
  구가 빠진다. 실제 비동기 반영 완료를 마지막 승인과 연결하고 목록·필터·CSV를 함께 검증한다. 근거 BH-audit-005, 목업
  audit.html:55.
  [TP4APL-02] 높음 · apps/api/src/audit/audit-log.service.ts:116 · 모델 최종 재검사 실패 감사에는 단계가 없어 모델 확
  정 칩에서 빠진다. DA 승인 실행 취소는 반대로 취소 직전 문서 단계가 final이면 모델 확정에 잘못 포함된다. 감사 행위가
  일어난 단계로 목록·필터·CSV를 판정한다. 근거 목업 audit.html:55.
  [TP4APL-03] 높음 · apps/web/test/fixtures.ts:76 · 감사 fixture에 새 필수 필드 kinds, doc, docCompletes, purge가 빠졌
  다. 이 커밋의 생성 타입을 연결해 웹 타입 검사를 실행하니 TS2322가 재현됐다. fixture에 네 필드의 기본값을 채운다. 근
  거 OpenAPI AuditListItem 계약, G1 타입 검사.
  [TP4APL-04] 중간 · apps/api/test/integration/p4-202.test.ts:754 · 영구 삭제의 근거 번호 숨김 시험은 진행 중 문서만
  확인한다. 담당 밖 시스템의 완료 문서를 참조하는 경우를 추가해 감리 목록과 CSV 모두에서 근거 번호가 숨겨지는지 단언한
  다. 근거 D-144 ⑤.
```

## 재리뷰 1 (gpt-6.2-sol · medium) — 높음 1(수정 1 회귀) · 낮음 1(→ F-1464) → 수정 2
```
• 치명 0 · 높음 1 · 중간 0 · 낮음 1
  • TP4APL-01 고침. 워커 반영 완료 후 같은 rev의 마지막 대기 승인에만 목록·필터·CSV의 사전 반영 표시가 붙습니다.
  • TP4APL-02 일부 고침. 최종 재검사 실패는 모델 확정에 포함하고 DA 승인 실행 취소는 제외합니다. 재검사 실패의 내용 칸
    에 회귀가 생겼습니다.
  • TP4APL-03 고침. 필수 필드 4개를 채웠고, 이 작업 트리의 생성 타입을 연결한 웹 타입 검사는 오류 0건입니다.
  • [TP4APL-R01] 높음 · apps/api/src/approvals/approvals.service.ts:1022 · 재검사 실패 시 step과 rev가 그대로인데
    before만 저장해 감사 목록에 두 필드가 변경됐다고 표시합니다. BH-audit-004와 AuditListItem 계약에 맞게 before와
    after에 같은 값을 기록하고 changed가 빈 배열인지 검증하세요.
  • [TP4APL-R02] 낮음(후속) · apps/web/test/fixtures.ts:91 · kind: 'set'으로 덮어써도 kinds가 ['role']로 남습니다. 현
    재 웹 단언은 kind를 읽습니다. 기본 kinds를 최종 kind에서 계산하세요.
  목록과 CSV 모두 D-144 ⑤의 감리 범위 조건을 적용합니다. 기본 웹 타입 검사는 main에 연결된 이전 타입으로 TS2561이 발생
  했습니다. 단위·통합 시험은 재실행하지 않았습니다.
```

## 재리뷰 2 (gpt-6.2-sol · medium) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  TP4APL-R01 고침 · apps/api/src/approvals/approvals.service.ts:1027 — 재검사 실패 감사에 같은 step과 rev를 전후 값으로
  저장합니다. changed=[]이므로 내용 칸은 —로 표시되고, 최종 단계 재검사 실패는 모델 확정 칩에 포함됩니다.
  승인·반려·실행 취소의 감사 기록은 기존 전후 값을 사용합니다. 단위·통합 테스트의 검증 항목과 git diff --check를 확인했습
  니다. 테스트는 실행하지 않았습니다.
```
