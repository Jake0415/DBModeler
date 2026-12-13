# T-P4-102f 리뷰


## 리뷰 1 (gpt-6.2-sol · medium, 커밋 453e7cf7)
```
• 치명 0 · 높음 3 · 중간 0 · 낮음 0
  [TP4102f-01] 높음 · apps/api/src/org/admin-requests.service.ts:369
  요청을 낸 뒤 사용자의 이름이 바뀌면, 거절하거나 승인 시도에서 stale로 처리할 때 감사 대상에 요청 당시 이름이 남습니다.
  docs/ux/mockups/settings.html:744와 docs/ux/mockups/settings.html:745는 처리 시점의 u.name을 기록합니다. 같은 트랜잭션
  에서 현재 이름을 읽어 감사 대상에 쓰고, 요청 당시 이름은 변경 내역에 사용하세요.
  [TP4102f-02] 높음 · apps/api/src/audit/kinds.ts:69
  새 프로필 결정 감사 이름이 종류 매핑에 없어 감사 로그의 설정 필터에서 빠집니다. docs/ux/mockups/audit.html:62는 이 기록
  을 설정으로 분류합니다. 프로필 결정 감사 이름을 set에 등록하고 필터 결과를 검증하세요.
  [TP4102f-03] 높음 · apps/api/test/org/admin-decision-audit.test.ts:10
  승인과 거절의 추적 ID가 뒤바뀌었습니다. docs/impl/trace/behaviors/settings.json:2159의 BH-settings-157은 승인, docs/
  impl/trace/behaviors/settings.json:2174의 BH-settings-158은 거절입니다. 단위 시험 제목과 apps/api/test/integration/
  org.test.ts:273, apps/api/test/integration/org.test.ts:314의 주석을 바로잡으세요. 근거는 D-094 §6입니다.
  검증 · org·audit 단위 시험 50개 통과, git diff --check 통과. 결정 저장과 감사 기록은 같은 트랜잭션에 있습니다. 수정 전
  코드가 두 결함의 새 단언을 충족하지 않는 점은 코드 대조로 확인했습니다. 통합 시험은 Docker 접근 권한 오류로 14개 모두
  미실행됐으며, E2E는 재실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-110 · 오르카 작업 지시 확인
```

판정(조정자): 높음 3(처리 시점 이름 · 감사 종류 매핑 · 157/158 태그 뒤바뀜) → 수정 1(medium).

## 재리뷰 1 (gpt-6.2-sol · medium, 커밋 f1fa5c72)
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • TP4102f-01 고침 · apps/api/src/org/admin-requests.service.ts:201 · 거절과 값 변경으로 인한 미적용 감사에는 처리 시
    점 이름을 기록하고, 변경 내역과 사유에는 요청 당시 값을 유지합니다.
  • TP4102f-02 고침 · apps/api/src/audit/kinds.ts:69 · 승인·거절·미적용·취소 감사 4종을 모두 ‘설정’ 필터에 매핑했습니
    다.
  • TP4102f-03 고침 · apps/api/test/org/admin-decision-audit.test.ts:10 · 승인에는 BH-settings-157, 거절에는 BH-
    settings-158을 붙였습니다.
  f1fa5c72의 변경 범위에서 D-094 §6에 어긋나는 단언 약화는 발견하지 않았습니다. git diff --check는 통과했고 테스트는
  실행하지 않았습니다.
  GPT-6.2-Sol medium · ~\orca\workspaces\DBModeler\t-p3-110 · Retrieve Orca task brief
```

판정(조정자): 통과(0 · 0 · 0 · 0). 병합 — 104보다 먼저(104 E2E 157/158 감사 이름).
