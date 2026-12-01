## 기존 지적 재검증

`git diff HEAD`의 `dbcat.js`와 `db-catalog.html`을 대조하고, Node에서 CSV 파서와 화면 스크립트를 재현했습니다. 화면 검증에는 모의 DOM을 사용했습니다. 실제 브라우저와 DB에서는 실행하지 않았으며, 파일은 수정하지 않았습니다.

| 항목 | 판정 | 근거 |
|---|---|---|
| V1-01 | 일부 | `,`는 칸 수와 원본 행 수 검사에 들어가고, 칸 수가 맞는 빈 레코드는 필수 값 경고를 냅니다. 다만 `""`로 기록된 한 칸짜리 CSV 레코드는 빈 줄로 처리되어 칸 수 검사에서 빠집니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:267) |
| V1-02 | 일부 | 같은 테이블 키의 `TABLE`과 `MY_INVALID_TABLE_TYPE`은 원본 값 차이로 저장이 막힙니다. 같은 제약 키의 `P`와 `INVALID`는 알 수 없는 종류를 충돌 검사 전에 제외하므로 경고만 남고 저장 가능합니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:331) |
| V1-03 | 고쳐짐 | `Foo`와 `Foo `가 별개 테이블로 파싱되고 각 컬럼도 원래 이름에 연결됩니다. 공백뿐인 필수 값은 제외됩니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:285) |
| V1-04 | 일부 | 읽는 중 원천이나 스키마가 바뀌면 결과를 버리고, 나중에 고른 100MB 초과 CSV의 안내도 유지됩니다. 다만 `.xlsx`만 다시 고르거나 예시 파일로 채우면 앞서 읽던 CSV가 완료된 뒤 미리보기를 덮어씁니다. [파일 선택](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:221) · [예시 파일](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:262) |
| V1-05 | 고쳐짐 | PostgreSQL 추출 SQL이 `DATA_SCALE`의 하위 11비트를 부호 확장합니다. `NUMERIC(10,-2)`에 해당하는 값을 대입해 `-2`를 확인했습니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:165) |
| V1-06 | 일부 | `Sales`와 `sales`가 함께 든 CSV는 차단됩니다. 추출 SQL과 파서가 여전히 대소문자를 무시하므로, 원천은 `Sales`인데 CSV에 `sales`만 있으면 저장 검증을 통과합니다. [추출 SQL](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:194) · [CSV 검증](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:350) |
| V1-07 | 고쳐짐 | 사용 중지·삭제 경고가 탭 공통 영역에 표시되고, 수집과 판 저장 및 원천 변경 조작이 비활성화됩니다. 원천 관리 패널은 열어 기존 설정을 볼 수 있습니다. [공통 경고](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:102) · [원천 관리 패널](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:194) |
| V1-08 | 고쳐짐 | 제약 그룹에 프로토타입 없는 객체를 사용합니다. 이름이 `__proto__`인 제약이 테이블 상세에 표시되는 것을 확인했습니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:184) |
| V1-09 | 고쳐짐 | 두 파일에 걸친 동일 경고 8건이 파일명과 행 번호를 포함한 예시 5건 및 `외 3`으로 표시됩니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:302) |
| V1-10 | 고쳐짐 | 다른 스키마를 가리키는 FK가 상세의 참조 열에 `LIB.REF(ID)`로 표시되는 것을 확인했습니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:189) |
| UV-01 | 일부 | 패널을 열 수 있고 입력·저장·새 원천 조작은 비활성화됩니다. 이유는 입력의 `title`과 패널 본문 하단에 표시됩니다. 요청한 `.has-tip`과 패널 머리의 안내는 빠져 있습니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:194) |
| UV-02 | 일부 | 처음 대체 화면이 열릴 때는 경고가 표시되고 수집이 잠깁니다. 주소가 즉시 `system=ERP`로 바뀌어 새로고침하면 경고가 사라지고 수집이 활성화됩니다. 명시적으로 대체 시스템을 여는 버튼도 빠져 있으며, 안내에 `${SYS_REDIRECT.toName}`이 그대로 표시됩니다. [대체 시스템 안내](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:65) · [주소 동기화](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:105) |

## 이번 수정에서 새로 생긴 치명·높음 문제

| 항목 | 심각도 | 문제와 근거 | 제안 |
|---|---|---|---|
| 신규 01 | 높음 | MySQL 원천에 허용되는 스키마 이름 `__proto__`를 사용하면 CSV 미리보기가 `TypeError`로 중단됩니다. 정상 테이블·컬럼 CSV에서 재현했습니다. 새 혼재 검사에서 일반 객체의 상속 속성을 `Set`으로 사용합니다. 근거는 C1 계약 §2의 MySQL 스키마 이름 규칙과 §6의 미리보기 흐름입니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:350) | 스키마 그룹을 `Map` 또는 프로토타입 없는 객체로 관리합니다. |

미해결 항목과 신규 지적을 합산했습니다.

**치명 4 · 높음 2 · 중간 1 · 낮음 0**