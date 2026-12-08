치명 0 · 높음 2 · 중간 1 · 낮음 0

[TP2407f-01] 높음 · [ImportExcelPage.tsx:53](apps/web/src/pages/import-excel/ImportExcelPage.tsx#L53)  
문제: 조회 가능한 `area`와 `system`이 서로 다른 시스템을 가리키면, 엑셀 가져오기가 `system` 쪽에서 열리고 주소의 영역은 대상 후보에서 빠집니다.  
근거: 목업 `assets/app.js:984`는 존재하는 영역의 소속 시스템을 우선하고, 990줄은 두 주소 값의 조회 범위를 각각 확인합니다.  
제안: 두 값의 범위 검사를 유지하고, 조회가 끝난 뒤 확인된 영역의 소속 시스템을 선택하세요.

[TP2407f-02] 높음 · [ImportExcelPage.tsx:59](apps/web/src/pages/import-excel/ImportExcelPage.tsx#L59)  
문제: `?area=` 조회의 일반 403·401·500이 무시됩니다. 영역만 지정한 주소에서는 기본 시스템의 가져오기 화면이 열릴 수 있습니다.  
근거: T-P2-407f D3과 `CatalogFail.tsx:21–27`의 공통 오류 처리. 현재 코드는 영역 조회의 `403 FORBIDDEN_SCOPE`만 처리하고 나머지는 시스템 조회 결과로 넘어갑니다.  
제안: 영역 404의 기존 대체 동작을 유지하고, 그 밖의 영역 조회 오류는 `CatalogFail`에 전달하세요.

[TP2407f-03] 중간 · [import-excel-page.test.ts:743](apps/web/test/import-excel-page.test.ts#L743)  
문제: D3 정상 경로 시험은 시스템 이름만 단언합니다. 기존 영역 라디오나 대상 영역 선택이 깨져도 통과합니다.  
근거: 시험 제목과 목업 `import-excel.html:420–423`은 주소의 편집 가능한 영역을 미리 선택하도록 명시합니다.  
제안: 편집 가능한 영역을 둘 이상 준비하고, 주소로 지정한 영역과 기존 영역 라디오가 선택됐는지 단언하세요.

결과 `failed`. `9dfd67d...08c14c4`를 정적으로 검토했습니다. 범위 오류의 일반 대상 문구, D2·D5·D6의 변경, 기존 편집 권한 검사도 대조했습니다. 변경된 시험에서 숨은 건너뛰기는 발견되지 않았으며, 시험은 실행하지 않았습니다.