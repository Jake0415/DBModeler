# T-P5-405 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 커밋 ddd8db59)

치명 1 · 높음 3 · 중간 0 · 낮음 0

- [TP5405-01] 치명 · [W2Rows.tsx:192](apps/web/src/pages/model/panel/W2Rows.tsx:192) · 전략 저장이 화면에 보이는 하위 목록으로 `sub` 전체를 덮어씁니다. 하위 엔터티 하나를 삭제하고 전략을 바꾼 뒤 되살리면 서브타입 연결이 복구되지 않습니다. 메모리 재현에서 공용 저장 규칙이 이 변경을 허용하는 것도 확인했습니다. 문서에 저장된 정의에서 `phys`만 바꾸세요. [snapshot.ts:180](packages/model-doc/src/snapshot.ts:180)
- [TP5405-02] 높음 · [W2Rows.tsx:184](apps/web/src/pages/model/panel/W2Rows.tsx:184) · 슈퍼타입에 PK가 없어 `each` 저장이 거부될 상황에서도 버튼이 활성화됩니다. 누르면 창이 닫히고 성공 토스트가 뜬 뒤 서버가 변경을 거부하고 공동 편집 세션을 종료합니다. 402 계약의 공용 저장 검증을 제출 전에 적용하고, 저장 불가 사유를 창 안에서 안내하세요. [model-w2.ts:90](packages/rules/src/model-w2.ts:90)
- [TP5405-03] 높음 · [entityCls.ts:15](apps/web/src/pages/model/panel/entityCls.ts:15) · 분류를 ‘없음’으로 바꾸면 엔터티 탭은 ‘없음’을 표시하지만 캔버스는 이름으로 분류를 추정해 일반 엔터티에 `M`을 계속 표시합니다. 캔버스가 문서 분류를 따르도록 하고 ‘없음’ 전환을 E2E에서 확인하세요. [BH-model-540](docs/impl/trace/behaviors/model.json:7596)
- [TP5405-04] 높음 · [p5-405-model-w2.spec.ts:329](e2e/behaviors/p5-405-model-w2.spec.ts:329) · 권한 E2E에 참조 엔터티가 빠져 있고, 조회 역할의 쓰기 시험은 고정 대기 후 문서 값만 비교합니다. 참조 엔터티의 분류·단계·유형이 글자로 표시되고 전략 저장 버튼이 숨겨지는지 확인하세요. 서버 쓰기 시험에서는 거부 응답과 사유까지 단언하세요. [33-w2-mockup.md §2](docs/ux/33-w2-mockup.md:24)

`BH-_shell-089`의 삭제된 `fixme`는 405 E2E가 묶음 표시, 행 선택, 물리 보기에서의 숨김을 단언해 대체합니다. 시험 데이터는 API와 공동 편집으로 준비합니다. E2E는 재실행하지 않았습니다.
### 조정자 판정
- 01(치명) · 02 · 03 · 04(높음) 모두 막는 실패로 인정 → 수정 1(opus-5-5 medium, docs/impl/specs/T-P5-405-fix1.md).
