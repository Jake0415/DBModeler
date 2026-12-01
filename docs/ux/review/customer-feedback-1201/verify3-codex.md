`git diff HEAD`의 두 파일을 이전 리뷰와 대조했습니다. CSV 파서와 화면 스크립트는 Node에서 재현했고, 화면 검증에는 가상 DOM을 사용했습니다.

| 항목 | 판정 | 확인 결과 |
|---|---|---|
| V1-01 | 해결 | `""` 한 칸 레코드가 파일 끝이나 줄바꿈 앞에 있어도 칸 수 불일치로 차단됩니다. 원본 행 상한에도 포함됩니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:323) |
| V1-02 | 해결 | 같은 제약 키의 `P`와 `INVALID`를 어느 순서로 넣어도 원본 값 충돌로 저장을 막고 두 행 번호를 표시합니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:337) |
| V1-04 | 해결 | `.xlsx`만 다시 고르거나 예시로 채우면 먼저 시작한 CSV 읽기가 뒤늦게 끝나도 미리보기를 덮어쓰지 않습니다. 크기 상한 초과와 읽기 중 스키마 변경도 확인했습니다. [파일 선택](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:222) · [예시 채우기](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:264) |
| V1-06 | 해결 | 원천이 `Sales`이고 CSV에 `sales`만 있으면 저장 가능 상태로 두고 ‘확인 필요’ 경고를 표시합니다. `Sales`와 `sales`가 함께 들어오면 차단합니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:350) |
| UV-01 | 일부 | 입력·저장·새 원천 버튼이 비활성화되고 경고 띠가 패널 본문 첫 줄에 표시됩니다. 이전 리뷰가 요청한 `.has-tip`과 패널 헤더 안내는 빠져 있습니다. [db-catalog.html](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:195) |
| UV-02 | 일부 | 대체 시스템 이름이 정상 표시되고, 주소에 요청한 시스템이 유지되어 다시 열어도 경고와 수집 잠금이 유지됩니다. 안내는 시스템 홈에서 다시 열도록 유도하며, 대체 시스템을 바로 여는 버튼은 빠져 있습니다. [대체 시스템 안내](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:67) · [주소 동기화](/D:/project/DBModeler/docs/ux/mockups/db-catalog.html:105) |
| 신규 01 | 해결 | MySQL 원천 스키마 `__proto__`로 CSV 미리보기가 정상 생성됩니다. [dbcat.js](/D:/project/DBModeler/docs/ux/mockups/assets/dbcat.js:350) |

이번 수정에서 새로 확인된 치명·높음 지적은 없습니다. 아래는 신규 지적 집계입니다.

치명 0 · 높음 0 · 중간 0 · 낮음 0