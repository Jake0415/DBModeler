# T-P5-303 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 21fd28aa)

치명 0 · 높음 2 · 중간 1 · 낮음 0

- [TP5303-01] 높음 · [CompareDialog.tsx:132](apps/web/src/pages/dict-history/CompareDialog.tsx:132) · A·B가 선택 목록으로만 제공되어 창에서 임의 ISO 시각을 입력할 수 없습니다. T-P5-303 지시서 2항에 따라 목록과 직접 입력을 함께 제공하고, 입력값을 마이크로초까지 그대로 서버에 보내세요.
- [TP5303-02] 높음 · [CompareDialog.tsx:97](apps/web/src/pages/dict-history/CompareDialog.tsx:97) · 시점을 바꾼 직후 이전 결과로 내려받기 버튼의 활성 여부를 결정하면서 POST에는 새 시점을 보냅니다. 새 조회 응답이 늦으면 화면에 보이는 표와 다른 범위의 CSV를 받을 수 있습니다. BH-dict-history-027에 맞춰 현재 A·B의 결과가 도착한 뒤 내려받기를 활성화하세요.
- [TP5303-03] 중간 · [CompareDialog.tsx:115](apps/web/src/pages/dict-history/CompareDialog.tsx:115) · 내려받기 API의 `400 VALIDATION_FORMAT`은 `field: a|b`를 반환하지만 화면은 하단 메시지만 표시합니다. 조회 오류와 동일하게 해당 시점 칸에 오류를 연결하세요.

`21fd28aa` 정적 리뷰를 완료했고 `git diff --check`를 통과했습니다. 단위 시험과 E2E는 재실행하지 않았습니다.
### 조정자 판정
- TP5303-01(높음) **기각**: 목업 dict-history.html 110 ~ 119행의 창은 시점 A · B를 `<select>`(공표 시점 목록)로만 고른다. 직접 입력은 지시서(조정자)가 목업에 없는 것을 덧붙인 것 — 목업 = 사양. 필요 여부는 F-1682(UX 판단).
- TP5303-02(높음) 인정 → 수정 1(opus-5-5 medium, docs/impl/specs/T-P5-303-fix1.md).
- TP5303-03(중간) → F-1681.
