치명 0 · 높음 8 · 중간 3 · 낮음 0  
outcome `failed` · `00253c2...f5a82ac` 읽기 전용 리뷰. 시험 미실행.

[TP2504-01] 높음 · `apps/web/src/pages/standardize/StandardizePage.tsx:204`  
문제 · `relink`에는 용어를 고르는 입력과 `termId`가 없고, 기존 진행 중 신청을 재사용하는 `wait_term`에는 `docId`가 없다. 서버가 반환한 `no_term`·`no_doc`도 적용 창에서 이유를 보여주지 않는다.  
근거 · `std-align.openapi.json:2329`, `standardize.html:252–253`, BH-standardize-068.  
제안 · 행별 필수값을 확보한 뒤 미리보기에 전달하고, 서버가 건너뛴 행에는 사유를 표시한다.

[TP2504-02] 높음 · `apps/web/src/pages/standardize/rules.ts:142`  
문제 · 테이블명 신청도 속성용 `term`으로 생성된다. 도메인이 비어 있는 속성용 `term`도 제출되어 승인 후 반영 단계에서 막힐 수 있다.  
근거 · `std-judge.ts:89–91`은 `entity-term`을 별도로 찾는다. `standardize.html:453`과 `apply-recheck.ts:296`은 속성 용어의 도메인을 요구한다.  
제안 · 신청 묶음에 행 종류를 전달하고, 종류에 맞는 결재 항목을 만들며 필수값을 제출 전에 검증한다.

[TP2504-03] 높음 · `apps/web/src/pages/standardize/flow.ts:69`  
문제 · 재검토로 제외된 행도 `approvalsCreate`에 들어간다. 사라진 행이 적용 창에서 빠져 보여도 결재 문서는 접수되며, 이후 모델 적용에서 그 행을 빼도 신청은 남는다.  
근거 · BH-standardize-065, `standardize.html:441–452`, D-055 §8.  
제안 · 신청 전에 재검토 제외를 반영하고 최신 미리보기로 대상을 검증한다. 접수 뒤에는 실제 제출한 행과 문서 ID의 대응을 유지한다.

[TP2504-04] 높음 · `apps/web/src/pages/standardize/flow.ts:84`  
문제 · 적용 응답을 잃은 뒤 재시도하면 미리보기부터 다시 한다. 첫 요청이 이미 반영되어 `was`나 기준이 달라지면 기존 키로 결과를 회수할 수 없다. 처리 중 멱등 충돌도 재시도 경로에서 빠진다.  
근거 · T-P2-504 §5의 동일 키 재시도, `std-align.openapi.json:742` 및 `IdempotencyKeyConflict`.  
제안 · 결과가 불명확한 시도는 전송한 본문과 키를 함께 보관해 그대로 재전송한다.

[TP2504-05] 높음 · `apps/web/src/pages/standardize/StandardizePage.tsx:260`  
문제 · `ALIGN_BASIS_CHANGED` 뒤 새 미리보기를 기준으로 교체하면서 기존 재검토와 확인 상태를 지운다. 사전 변경과 동료 편집이 겹치면 변경된 필드를 개별 확인 없이 다음 적용에 포함할 수 있다.  
근거 · T-P2-504 §5.6, 설계 §13.1 동료 편집 보호, BH-standardize-065.  
제안 · 새 미리보기를 직전 기준과 비교하고 바뀐 필드의 확인을 다시 받는다.

[TP2504-06] 높음 · `apps/web/src/pages/standardize/StandardizePage.tsx:194`  
문제 · 잠금이나 권한 변경 후 토스트의 [새로고침]은 목록만 다시 읽는다. 권한과 버전 상태를 다시 확인하지 않고 `forcedRO`도 유지돼, 잠금이 풀려도 화면의 복구 동작으로는 편집을 재개할 수 없다.  
근거 · BH-standardize-043·045, `standardize.html:435–437`.  
제안 · 새로고침에서 권한과 버전을 다시 확인하고 그 결과에 따라 편집 가능 여부를 갱신한다.

[TP2504-07] 높음 · `apps/web/src/pages/standardize/StandardizePage.tsx:390`  
문제 · 승인된 용어 띠의 [반영]은 선택만 바꾼다. 버튼을 눌러도 권한·잠금 재확인, 미리보기, 반영으로 이어지지 않는다.  
근거 · BH-standardize-057, `standardize.html:467–489`. `page.test.ts:350`도 선택 변경까지만 확인한다.  
제안 · [반영]을 승인된 행의 적용 흐름에 연결하고 동료 편집 재검토를 적용한다.

[TP2504-08] 높음 · `apps/web/src/pages/standardize/StandardizePage.tsx:245`  
문제 · 적용 창이 결과 토스트의 [실행 취소]를 안내하지만, 성공 경로에는 적용 직전 시점으로 되돌리는 액션이 없다.  
근거 · BH-standardize-042·067, `StdDialogs.tsx:325`, `standardize.html:446`.  
제안 · 기존 작업본 기록의 복원 경로를 결과 토스트에 연결한다.

[TP2504-09] 중간 · `apps/web/src/pages/standardize/StandardizePage.tsx:550`  
문제 · `sbulk`, `cv`, `sd-more`에 대응하는 제품 스타일이 없다. 일괄 막대 배치, 현재값과 제안값의 두 줄 표시, 더 보기 메뉴 위치가 목업과 달라진다.  
근거 · `standardize.html:12–20`, `StdTable.tsx:29`.  
제안 · SC-34에서 목업에 필요한 스타일을 연결한다.

[TP2504-10] 중간 · `e2e/behaviors/standardize.spec.ts:53`  
문제 · 503b 미병합용 skip이 404 외의 403·500도 건너뛴다. 엑셀 연결 시험은 완료 화면의 버튼 대신 목적지 주소를 직접 열어 버튼 연결이 끊겨도 통과할 수 있다.  
근거 · T-P2-504 §7 및 E2E 기준, BH-import-excel-074.  
제안 · 미병합을 확인하는 조건에서만 건너뛰고, 엑셀 시험은 완료 화면의 버튼으로 진입한다.

[TP2504-11] 중간 · `apps/web/test/standardize/page.test.ts:268`  
문제 · 폴링 시험은 실제 3초 타이머와 4.5초 제한에 의존한다. 최대 10회 중단도 확인하지 않는다.  
근거 · T-P2-504 확인 필요 §2 및 D-055.  
제안 · 가상 타이머로 재조회 간격과 중단 횟수를 검증한다.