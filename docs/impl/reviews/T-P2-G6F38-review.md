치명 0 · 높음 2 · 중간 0 · 낮음 0

[TPG6F38-01] 높음 · `packages/rules/src/naming.ts:23`  
문제: 기존에 저장할 수 있었던 `%(Table1)`은 이름에 그대로 남지만, 이제 `unknownTokens`에 잡혀 명명 미리보기와 정책 저장이 거부됩니다. `%(Seq)2`의 치환은 기존과 같습니다.  
근거: T-P2-G6F38 §할 일 2는 저장된 사용자 템플릿을 존중하도록 요구합니다. `apps/api/src/catalog/catalog-input.ts:73`과 `apps/web/src/pages/settings/system/SystemTab.tsx:158`이 새 검증을 사용합니다.  
제안: 기존 자리표시 문법에 `Seq2`만 추가하고, `%(Table1)`과 `%(Seq)2`의 경고·치환·저장 호환성을 회귀 시험으로 확인합니다.

[TPG6F38-02] 높음 · `packages/db/src/catalog-seed.ts:30`  
문제: 이미 시드된 DB에는 `default` 1판의 `%(Seq)`가 남습니다. 같은 DB에서 시스템과 모델을 새로 만들어도 웹의 첫 FK 인덱스는 `ORD_IX1`입니다.  
근거: D-091 덧붙임 3과 T-P2-G6F38 §할 일 1은 기본 이름 `ORD_IX01`을 요구합니다. 시스템 등록은 DB의 `default` 1판을 사용하고, 웹은 API가 반환한 그 템플릿을 따릅니다. 관문 DB는 `e2e:db:prepare`로 새로 시드되므로 이 차이를 검출하지 못합니다.  
제안: 기존 DB의 신규 생성에도 새 기본값이 필요하다면, 작업 범위를 조정해 시스템 기본 템플릿의 새 판을 도입합니다. 사용자 정책과 과거 스냅샷의 판 참조는 보존합니다.

정적 확인에서 API와 웹은 DB 템플릿을 공유했고, 공동 편집에는 별도 명명 경로가 없었습니다. 저장된 직접 인덱스 이름은 그대로 표시되며 DDL 생성기는 인덱스 이름을 생성하지 않습니다. `Seq2`의 100 이상 처리, FK·UK 유지, 웹 `toEqual` 단언 유지, `tsconfig` 변경 없음도 확인했습니다.

**Outcome `failed`** · `b67fdecf` 기준 읽기 전용 리뷰. `git diff --check` 통과, 테스트 미실행.