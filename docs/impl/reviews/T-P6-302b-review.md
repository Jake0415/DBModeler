# T-P6-302b 리뷰 기록

## 리뷰 1 (gpt-6.2-sol · medium, c89da74e..9775d76f)

치명 0 · 높음 1 · 중간 3 · 낮음 0

**[TP6302b-01] 높음 · [docs/impl/03-test-plan.md:42](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/docs/impl/03-test-plan.md:42)**  
문제는 G1의 변경 파일별 줄 커버리지 80% 기준을 충족했다는 증거가 없다는 점입니다. 작업자 보고에서 `judge-sig.ts`는 70.8%이고 `term-sig-sources.ts`는 측정값이 없습니다. T-P6-302b의 제출 기준에 맞춰 두 파일의 줄 커버리지를 측정하고, 80% 미달 파일은 누락 경로를 시험한 뒤 결과를 기록하세요.

**[TP6302b-02] 중간 · [packages/rules/src/term-sig-hash.ts:1](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/rules/src/term-sig-hash.ts:1)**  
`rules`가 `model-doc`의 패키지 진입점을 런타임에 가져옵니다. `term-sig.ts`도 `canonicalize`를 `snapshot.ts`에서 가져오므로 런타임 의존 경로가 Yjs까지 이어집니다. 정규화 구현을 Yjs에 의존하지 않는 모듈로 옮기고, `rules`에서 `model-doc`의 서명 전용 진입점을 사용하세요. 웹 번들 포함 여부와 크기 영향은 빌드로 확인해야 합니다.

**[TP6302b-03] 중간 · [apps/api/src/dict/dict-schemas.ts:193](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/api/src/dict/dict-schemas.ts:193)**  
API 계약은 `words: [""]`, `dom: ""`, `cls: ""`, `grp: ""`를 허용하고 문서의 `isTermSig`는 이 값들을 거부합니다. D-188 4항에 따라 화면이 응답의 `sig`를 그대로 기록할 때 두 검증이 같은 값을 받아야 합니다. API 원본과 계약 조각의 해당 문자열에 `minLength: 1`을 적용한 뒤 생성물을 갱신하고 빈 ID 거부를 시험하세요.

**[TP6302b-04] 중간 · [packages/db/test/integration/term-sig-302b.integration.ts:24](C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/packages/db/test/integration/term-sig-302b.integration.ts:24)**  
현재 시드는 도메인과 분류에 같은 그룹을 넣어 그룹 우선순위를 검증할 수 없습니다. 폐기 용어와 다른 시스템 범위의 용어를 그대로 읽는 동작도 시험하지 않습니다. 서로 다른 그룹을 둔 도메인, 그룹을 분류에서 상속하는 도메인, 폐기 또는 다른 시스템 범위의 용어를 시드에 넣어 각각의 반환값을 확인하세요.

`c89da74e → 9775d76f`의 실제 변경 20개 파일을 읽기 전용으로 검토했습니다. 그룹 `rev` 제외, 판 값과 단어 순서 반영, 단일 `sha256Hex` 사용, `sig`가 없는 기존 판정 지문 유지, `AttrPatch.sig`의 삭제·동일 값·오류 처리, DB 단일 질의는 코드에서 확인했습니다. 새 패키지 의존에 순환이 없으며 TypeScript 참조와 잠금 파일의 기존 workspace 링크도 맞습니다. 시험·빌드·npm은 실행하지 않았으므로 브라우저와 Node의 실제 출력 및 npm 잠금 파일 재생성 결과는 확인하지 않았습니다.
### 조정자 판정(2026-12-18)
- 높음 1(TP6302b-01 — 바꾼 파일 커버리지 80% 증거 없음: judge-sig.ts 70.8% · term-sig-sources.ts 미측정) → **수정 1**(지시서 T-P6-302b-fix1.md).
- TP6302b-02(중간 — rules가 model-doc 진입점을 런타임으로 가져와 Yjs까지 이어짐) → F-1864. 03(중간 — DictSearchItem.sig 빈 문자열 허용 vs isTermSig 거부) → F-1865. 04(중간 — readTermSigSources 시드가 그룹 우선순위 · 폐기 · 다른 범위 용어를 시험 안 함) → F-1866.
