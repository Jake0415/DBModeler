치명 0 · 높음 1 · 중간 1 · 낮음 0

T-P2-G6F24 재리뷰 1 · `6ae9d631` · outcome `failed`

- **TPG6F24-R1-01 · 고쳐짐.** `contains`는 이름과 약어만 검색하고, `auto`는 기존 초성 검색을 유지합니다. 기존 `auto`와 초성 입력 이외의 `contains` 검색 조건은 그대로입니다. [dict-search.ts](packages/rules/src/dict-search.ts:143)
- **TPG6F24-R1-02 · 고쳐짐.** 자동완성은 `match=name`으로 요청하고, 서버는 이름 조건을 30건 제한 전에 적용합니다. 계약·생성 타입·domain·rules 사본·API 파싱의 허용값이 일치하며, `contains`와 `name` 모두 LIKE 패턴의 `%`, `_`, `\`를 이스케이프합니다. [dictPort.ts](apps/web/src/pages/model/dictPort.ts:27) · [dict-search.ts](packages/rules/src/dict-search.ts:153)
- **TPG6F24-R1-03 · 고쳐짐.** 뒤쪽 조각만 일치하는 후보도 조회합니다. 중복 조각을 제거하고, 조각당 50건을 교대로 합치면서 기존 자동완성 후보를 제외해 최대 20건을 반환합니다. 공백이 포함된 조각에서 아래 회귀가 생겼습니다. [dictPort.ts](apps/web/src/pages/model/dictPort.ts:29)

**[TPG6F24-R1-04] 높음(회귀) · [dictPort.ts](apps/web/src/pages/model/dictPort.ts:32)**  
문제 — `고객 번호`의 조각 `객 `이 API에서 `객`으로 줄어들어, 두 글자 조각을 하나도 공유하지 않는 `객체유형`이 비슷한 용어에 들어갈 수 있습니다.  
근거 — 목업 1661–1662는 공백을 포함한 두 글자 조각 그대로 비교합니다. API는 검색어 양끝 공백을 제거하고, 병합 단계에서는 원래 조각과의 일치를 재검사하지 않습니다. [model.html](docs/ux/mockups/model.html:1661) · [dict-search.ts](packages/rules/src/dict-search.ts:64)  
제안 — 조각의 공백을 보존하는 조회 조건을 사용하고, 공백이 낀 입력에서 한 글자만 겹치는 후보가 제외되는지 검증합니다.

**[TPG6F24-R1-05] 중간(참고) · [dictPort.ts](apps/web/src/pages/model/dictPort.ts:32)**  
서로 다른 조각이 `n−1`개면 글자 `n`개 입력에 비슷한 용어 조회만 `n`건을 병렬 요청합니다. 120ms 입력 대기 후 건수 표시용으로 조회하고, 목록을 열 때 같은 묶음을 다시 조회합니다. 입력 변경 후 늦은 응답의 화면 반영은 `live`와 `simSeq`가 차단하지만 이미 시작한 요청은 계속됩니다. [NameAssist.tsx](apps/web/src/pages/model/canvas/NameAssist.tsx:35)

`git diff --check` 종료 코드 0. 읽기 전용 정적 검토이며 테스트는 실행하지 않았습니다.