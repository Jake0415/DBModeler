# T-P4-XLSP 리뷰

## 리뷰 1 (gpt-6.2-sol · medium) — 치명 1 → 수정 1
```
• 치명 1 · 높음 0 · 중간 0 · 낮음 0
  [TP4XLSP-01] 치명 · apps/api/src/model-imports/model-imports.service.ts:115
  문제는 params.matches를 업로더의 열람 권한으로 생성한 뒤 현재 조회자의 권한을 다시 확인하지 않고 반환한다는 점입니다.
  묶음을 볼 수 있어도 일치한 다른 영역을 볼 수 없는 조회자에게 영역명·엔터티명·물리명이 노출됩니다. 기존 where와 msg에도
  같은 문제가 있습니다.
  근거는 docs/ux/26-erd-excel-import.md:233의 R2-01입니다. 문제 목록 응답에서 현재 조회자의 영역별 권한을 적용해 matches,
  where, msg 모두에서 범위 밖 이름을 숨기고, 업로더와 조회자의 권한이 다른 경우를 회귀 시험에 추가하세요.
  변경 단위 시험 36개 통과. 조회자 권한이 다른 경우는 코드 경로로 확인했으며 API 통합 시험은 미실행입니다.
```

## 재리뷰 1 (gpt-6.2-sol · medium) — 치명 1(일부) · 중간 1 → 수정 2
```
• 치명 1 · 높음 0 · 중간 1 · 낮음 0
  TP4XLSP-01 일부 해결. 새 행은 조회자의 열람 권한에 따라 가려지지만, 영역 ID가 없는 옛 행은 재계획과 조회가 겹치면 원문
  이 노출될 수 있습니다.
  [TP4XLSP-R101] 치명 · apps/api/src/model-imports/model-imports.service.ts:120
  문제 · 문제 행과 계획을 별도 쿼리로 읽어 옛 행에 새 계획을 적용할 수 있습니다. 새 계획의 일치 목록이 비어 있으면
  every()가 참이 되어 옛 행의 이름을 그대로 반환합니다.
  근거 · apps/api/src/model-imports/issue-view.ts:23 · docs/ux/26-erd-excel-import.md:233 R2-01
  제안 · 문제 행과 계획을 같은 스냅샷에서 읽고, 일치 영역을 확인할 수 없는 옛 행은 가리세요.
  [TP4XLSP-R102] 중간(후속) · apps/api/test/integration/model-imports.test.ts:339
  문제 · 업로드 파일과 일치 대상의 물리명이 같아 응답 전체에서 대상 물리명이 빠졌는지 검증하지 못합니다. 논리명만 일치하
  고 물리명은 다른 사례로 대상 물리명의 부재를 단언하세요.
  검증 · 단위 시험 40개 통과. API 통합 시험은 미실행.
```

## 재리뷰 2 (gpt-6.2-sol · medium) — 통과
```
• 치명 0 · 높음 0 · 중간 0 · 낮음 0
  • TP4XLSP-01 고침. apps/api/src/model-imports/issue-view.ts:18에서 계획 대조를 제거했습니다. 영역 ID가 없거나 matches가
    없는 옛 행은 숨김 안내만 반환하고, 영역 ID가 있는 항목은 현재 조회자의 열람 권한을 적용합니다.
  • R102 고침. apps/api/test/integration/model-imports.test.ts:344에서 논리명만 일치하는 대상의 물리명이 권한 회수 후 응
    답 본문 전체에 없는지 단언합니다.
  • 검증은 단위 테스트 5개 통과(threads 사용), API 통합 테스트 미실행입니다.
```
