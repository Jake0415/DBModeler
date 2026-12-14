# T-P4-XLSR 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 치명 1 · 높음 1 → 수정 1
```
• 치명 1 · 높음 1 · 중간 0 · 낮음 0
  [TP4XLSR-01] 치명 · apps/api/src/model-imports/issue-view.ts:78 · matches가 없는 과거 REF_NOT_PK, REF_COLUMN_NOT_FOUND,
  REF_TYPE_*, REF_PARTIAL_PK 행을 그대로 반환합니다. 다른 영역 부모의 테이블·컬럼·타입·키 이름이 msg와 params에 남습니다.
  F-1480 지시서의 과거 행 가림 기준에 맞춰, 부모 출처를 확인할 수 없는 행은 민감한 필드를 제거하고 안전한 문구로 다시 만
  드세요.
  [TP4XLSR-02] 높음 · apps/api/test/integration/model-imports.test.ts:383 · F-1480의 코드별 권한 검증에서
  REF_OTHER_NOT_TAKEN, REF_COLUMN_NOT_FOUND, REF_TYPE_MISMATCH, REF_TYPE_UNKNOWN이 빠졌습니다. 각 코드를 실제 계획에서 발
  생시켜 열람 가능한 조회자의 원문과 권한 회수 후 응답을 대조하세요.
  코드 치환은 저장된 행 수·lv·막힘 판정을 유지합니다. 조회자 권한으로 계획을 다시 계산하면 범위 밖 부모 경고가 참조 행마
  다 생기므로, 복합 FK 경고 한 건을 치환한 결과와는 건수와 표시 열이 달라질 수 있습니다.
  기존 msg·where·why 문자열 호환과 공개 헬퍼의 사용처를 확인했습니다. 변경된 기존 규칙 테스트는 where의 정확한 단언을 유
  지하고 matches 단언을 추가했습니다. git diff --check는 통과했고 테스트는 실행하지 않았습니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium) — 통과 · 중간 1(→ F-1490)
```
• 치명 0 · 높음 0 · 중간 1 · 낮음 0
  • TP4XLSR-01 고침 · 새 파일·대상 영역 부모 행은 빈 matches로 구분하고, 출처를 알 수 없는 옛 행은 params와 msg를 다시 만
    들어 가립니다. 두 예외 코드는 파일 입력과 고정 문구만 반환합니다.
  • TP4XLSR-02 일부 · 엑셀 업로드로 네 코드를 모두 발생시키고 담당 회수 전후의 응답을 비교합니다.
  • [TP4XLSR-R01] 중간 · apps/api/test/integration/model-imports.test.ts:453 · 세 코드의 원문 msg와 네 코드의 회수 후 msg
    를 직접 단언하지 않아, 예를 들어 REF_COLUMN_NOT_FOUND의 msg에 ZZ가 남아도 통과합니다. 코드별로 원문과 가림 문구 전체
    를 단언하세요.
  git show --check 9b44ea32 통과. 단위·통합 시험은 실행하지 않았습니다.
```
