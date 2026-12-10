치명 0 · 높음 0 · 중간 1 · 낮음 1

- **TPG6F37-01 해결** · 활성 SC-38이 카드 왕복 전환, `aria-pressed`, `.on`, `#o-title`을 검증합니다. `[OUT-R04]`는 P3의 선택 테이블 산출만 다룹니다.
- **TPG6F37-02 해결** · 일반 변경의 `before`는 종류별 허용 필드와 도메인 참조만 담습니다. 중지·삭제는 머리 필드만 남깁니다. 통합 시험이 정상 이전 값 보존과 내부 필드 제외를 확인합니다.
- **TPG6F37-03 해결** · 기존 사전 상세 권한과 계약 파일을 유지하면서 마지막 승인 사유를 반환합니다. 빈 사유는 `null`이며, `(빈 문자열)`과 `(NULL)` 구분은 상세 이력 탭에만 적용됩니다. `BH-dictionary-085` 단언을 확인했습니다.
- **TPG6F37-04 해결** · MD-06 제목이 결합 약어 `CUST_FLR`을 채우는 단언과 일치합니다.

- **[TPG6F37-R1-01] 중간 · followups** · 기존 `BH-dictionary-085` E2E는 빈 이력만 확인합니다. 시험 계획 §0의 E2E 기준에 맞춰 승인된 항목의 사유와 이전 값 표기를 브라우저에서도 확인하는 사례를 추가합니다. [dictionary.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/e2e/behaviors/dictionary.spec.ts:345)
- **[TPG6F37-R1-02] 낮음 · followups** · SC-38은 새 카드에 `.on`이 붙는지 확인합니다. 목업 `outputs.html` 187행에 맞춰 직전 카드에서 `.on`이 제거되는지도 단언하면 시각적 중복 선택을 잡을 수 있습니다. [req-g6b16-c.spec.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/e2e/behaviors/req-g6b16-c.spec.ts:394)

**Outcome `succeeded`** · `6cf7e41f..0ad70052` 정적 재리뷰. `git diff --check` 종료 코드 0. 시험은 실행하지 않았습니다.