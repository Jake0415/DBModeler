# T-P5-212 리뷰 기록 — 역할 시나리오 S-21 · S-22 · S-29

## 리뷰 1 (gpt-6.2-sol · medium) — 0473dd91

치명 0 · 높음 9 · 중간 1 · 낮음 0

- [TP5212-01] 높음 · [s21-dbcat-collect-compare.spec.ts:152](e2e/scenarios/s21-dbcat-collect-compare.spec.ts:152) · `BH-db-catalog-020`은 판이 없을 때의 화면을 요구하지만, 시험은 두 번째 판을 저장한 뒤에만 이력을 확인합니다. 첫 저장 전에 수집 이력을 열고 빈 상태 안내와 [수집으로]를 확인하세요.
- [TP5212-02] 높음 · [s21-dbcat-collect-compare.spec.ts:163](e2e/scenarios/s21-dbcat-collect-compare.spec.ts:163) · S-21과 S-29의 이전 판 비교는 테이블 이름이 표에 있는지만 확인해 추가와 삭제를 뒤바꿔도 통과할 수 있습니다. 두 판을 화면에서 선택하고 각 행의 변경 구분을 단언하세요. S-29도 같은 문제가 있습니다. [s29-dbcat-c3.spec.ts:203](e2e/scenarios/s29-dbcat-c3.spec.ts:203)
- [TP5212-03] 높음 · [s21-dbcat-collect-compare.spec.ts:244](e2e/scenarios/s21-dbcat-collect-compare.spec.ts:244) · `BH-db-catalog-050`의 `DROP` 단언은 해당 줄이 하나도 없으면 실행되지 않습니다. `CD_M`과 `PRJ_M`의 `DROP TABLE` 주석이 실제로 있는지 확인하세요.
- [TP5212-04] 높음 · [s22-dbcat-perm-state.spec.ts:179](e2e/scenarios/s22-dbcat-perm-state.spec.ts:179) · `BH-db-catalog-039`의 원천 관리 잠금 검증이 빠졌습니다. 사용 중지 시스템에서는 저장 버튼만 확인하고, 삭제 시스템에서는 패널을 열지 않습니다. 두 상태 모두 입력·저장·새 원천이 비활성화되고 이유가 표시되는지 확인하세요.
- [TP5212-05] 높음 · [s29-dbcat-c3.spec.ts:208](e2e/scenarios/s29-dbcat-c3.spec.ts:208) · C3 §1·§7이 요구하는 실행 API의 403이 빠졌습니다. `town`·`taud`와 담당 밖 `tmodin`·`tbiz` 모두 미리보기 API만 확인합니다. 각 계정으로 `/import` 실행도 거부되는지 확인하세요.
- [TP5212-06] 높음 · [s29-dbcat-c3.spec.ts:245](e2e/scenarios/s29-dbcat-c3.spec.ts:245) · S-29의 STALE 거부는 API에서만 확인해 열린 가져오기 창의 오류 안내와 재계산을 검증하지 않습니다. 화면에서 미리보기를 연 뒤 다른 세션에서 작업본을 바꾸고, 실행하면 409와 재계산 안내가 나타나며 모델과 이력에 가져오기 결과가 남지 않는지 확인하세요. 근거는 C3 §3-4·§7입니다.
- [TP5212-07] 높음 · [s29-dbcat-c3.spec.ts:273](e2e/scenarios/s29-dbcat-c3.spec.ts:273) · `BH-db-catalog-068`은 이력·테이블 배정·감사는 확인하지만 작업 버전에 저장된 관계를 읽지 않습니다. 계획과 감사에 관계 1건이 표시되고 실제 관계가 빠져도 통과합니다. 저장된 엔터티·속성과 `EMP_GRD_D`에서 `GRD_M`으로 이어지는 관계를 확인하세요.
- [TP5212-08] 높음 · [s29-dbcat-c3.spec.ts:361](e2e/scenarios/s29-dbcat-c3.spec.ts:361) · 같은 물리명의 스키마 우선순위 시험은 미리보기 API에서 끝납니다. C3 §3-1·§7에 따라 뒤 스키마 행이 이유와 함께 비활성화되는지 확인하고, 화면에서 실행한 뒤 앞 스키마의 컬럼만 작업 모델에 들어갔는지 단언하세요.
- [TP5212-09] 높음 · [s29-dbcat-c3.spec.ts:392](e2e/scenarios/s29-dbcat-c3.spec.ts:392) · 감리 `taud`는 보관 화면 제목과 원천 옵션까지만 확인합니다. C3 §7이 요구하는 보관 진입 버튼, 영구 삭제된 시스템의 판 열기, 테이블 상세 읽기 전용을 감리 계정으로도 확인하세요.
- [TP5212-10] 중간 · [s29-dbcat-c3.spec.ts:307](e2e/scenarios/s29-dbcat-c3.spec.ts:307) · ⑦ `fixme`의 `REVW_M`은 결재 중 모델에만 있고 DDL 판에 없어 후보 제외 단언이 회귀를 잡지 못합니다. 판에도 `REVW_M`을 넣고 서버 응답과 화면 양쪽에서 제외를 확인하세요. ⑥은 T-P5-214 범위이며, ⑦의 화면 연결은 T-P5-214w 범위입니다.

`0473dd91` 정적 리뷰 기준입니다. 시험 데이터 준비 경로에서 DB 직접 INSERT를 발견하지 않았습니다. S-22 ⑧의 `tmod` 조회 거부와 `tda` 대체 시스템 진입은 C1 계약에 부합합니다. E2E 재실행은 수행하지 않았습니다.
### 조정자 판정
- 막는 실패 9(TP5212-01 ~ 09) → 수정 1([specs/T-P5-212-fix1.md](../specs/T-P5-212-fix1.md), opus-5-5 medium). TP5212-10 중간 → F-1670(214w 뒤 fixme 풀 때).
- 작업자 보고 제품 결함(S-29 ⑫ 가져오기 이력 종류 칸 ‘모델 엑셀’ 고정) → T-P5-215([specs/T-P5-215.md](../specs/T-P5-215.md)).
