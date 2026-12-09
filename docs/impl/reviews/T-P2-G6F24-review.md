치명 0 · 높음 3 · 중간 3 · 낮음 0

T-P2-G6F24 `39ec1076` · outcome `failed`

**[TPG6F24-01] 높음 · [dict-search.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/packages/rules/src/dict-search.ts:145)**  
문제 `match=contains`에서 `ㄱㄱ`처럼 초성만 입력하면 `chosung` 열을 검색해 이름이나 약어에 입력이 없는 용어도 반환합니다.  
근거 · 제안 목업 `model.html:217,1659`의 포함 조건과 다릅니다. 초성 검색은 `auto`에 유지하고 `contains`는 계약에 명시된 열만 비교해야 합니다.

**[TPG6F24-02] 높음 · [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/src/pages/model/ModelPage.tsx:1034)**  
문제 속성명 자동완성에 약어만 일치하는 용어도 표시됩니다. 예를 들어 `cust`로 검색하면 약어가 `CUST_NO`인 `고객번호`가 후보에 들어갑니다.  
근거 · 제안 목업 `model.html:1659`와 `BH-model-163`은 입력을 포함하는 **용어명**을 최대 30개 표시합니다. 자동완성의 이름 조건을 30건 제한 전에 적용하고, 사전 탭의 약어 검색은 유지해야 합니다.

**[TPG6F24-03] 높음 · [ModelPage.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/src/pages/model/ModelPage.tsx:1034)**  
문제 비슷한 용어는 첫 두 글자만 검색합니다. 목업 예시인 `제출자성명`과 `제출자명`은 `제출`도 공유하지만, 뒤쪽 두 글자만 공유하는 후보는 누락됩니다.  
근거 · 제안 목업 `model.html:1660–1663`은 인접한 두 글자 조각을 모두 용어명과 비교합니다. 첫 조각이 일치하지 않고 뒤쪽 조각만 일치하는 후보를 회귀 시험에 추가해야 합니다.

**[TPG6F24-04] 중간 · [DictTab.tsx](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/web/src/pages/model/dict/DictTab.tsx:62)**  
문제 `totalCapped`를 버려 실제 결과가 1,000건을 넘으면 `1,000건 중 80건`으로 표시합니다. 목업 `model.html:219`의 전체 건수 표시와 달라 상한에 도달했음을 문구에 반영해야 합니다.

**[TPG6F24-05] 중간 · [dict-search.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/packages/rules/src/dict-search.ts:273)**  
문제 `match=`를 명시해도 `auto`로 처리합니다. 계약의 열거값은 `auto`와 `contains`이며 다른 값은 400입니다. 기본값은 생략에만 적용하고 빈 문자열은 `VALIDATION_FORMAT`, `field: match`로 처리해야 합니다.

**[TPG6F24-06] 중간 · [dict.sql.ts](C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f24/apps/api/src/dict/dict.sql.ts:75)**  
문제 `ILIKE`로 찾은 용어명을 `=`와 `LIKE`로 순위화해 대소문자만 다른 정확 일치나 앞부분 일치가 포함 순위로 내려갑니다. 작업 지시서 16줄의 대소문자 무시 조건을 `contains` 순위에도 적용해야 합니다.

기본 `auto`와 엔터티 용어 찾기는 기존 검색 계획을 유지합니다. 검색어는 SQL 바인딩으로 전달되며 `%`, `_`, `\`는 이스케이프됩니다. `contains`의 페이지 계산은 기존 상한과 OFFSET 규칙을 따릅니다.

계약 조각과 `openapi.json`의 `match` 정의, 생성 타입, domain·rules 상수가 일치하고 `git diff --check`를 통과했습니다. 읽기 전용 검토 범위에서 생성 명령과 테스트는 실행하지 않아 재생성 결과 전체와 실행 결과는 확인하지 못했습니다.