# D-181 가져온 속성의 표준 상태 ok에 용어 연결이 없음 → 가져오기 때 용어 id도 연결(T-P6-R05)

- 날짜: 2026-12-17 · 결정: 조정자(위임 모드) · 사후 검토 대상
- 근거: T-P6-R01 보고(outputs-p3 남은 실패 2건 — 280 용어 사용 현황에 주문번호 행 없음 · 323 선택한 테이블 사용 위치 0행)

## 사실
- T-P5-G6F6 뒤 가져오기는 속성에 표준 상태 s(이름 기준 ok · comb · unreg)를 쓴다(D-180 — 목업과 같음). 그런데 **용어 id(term)는 쓰지 않는다**(packages/model-doc import-build.ts attrInput · api model-imports std-est.ts importStdOf — StdMark에 상태만).
- 준수 판정 packages/rules/src/compliance.ts complianceMarkOf는 `s='ok'`라도 term이 없으면 표시를 버린다(ok = 연결 용어 id가 있어야 인정). 그래서 같은 속성이 표준 맞추기에서는 ok, 준수율 · 산출물(worker generators.ts termUsageSheets)에서는 표시 없음 → 용어 사용 현황 · 사용 위치 0행, 준수율도 낮게 나올 수 있다.
- 목업 outputs.html:172는 `a.s==='ok'`를 이름으로 센다(목업에는 용어 id 개념이 따로 없음).

## 결정
- **제품을 고친다 — 가져오기에서 s='ok'로 판정한 속성에 그 용어의 id(term)를 함께 연결한다**(이름이 사용 용어와 같을 때 그 용어). 준수 규칙(ok = term 필요)은 그대로 둔다 — 그려 넣은 속성에서 용어 연결이 끊긴 경우를 잡는 장치라 약하게 하지 않는다.
- 작업 T-P6-R05(공동 편집 · BE 묶음: packages/domain StdMark에 term 칸 · packages/model-doc import-build · apps/api std-est). packages를 건드리므로 **T-P6-101 수정 1 병합 뒤** 시작(packages 하나씩).
- T-P6-R01은 남은 2건을 그대로 두고 병합한다(main에서도 이미 실패하던 시험 — 회귀 아님). R05가 outputs-p3 280 · 323을 GREEN으로 만든다.

## 되돌리기
- R05의 term 연결만 되돌리면 이전 동작(상태만)으로 돌아간다. 이미 가져온 모델의 term은 남지만 준수 판정을 더 정확하게 만들 뿐이다.

## followups
F-1759(높음, P6 — R05).
