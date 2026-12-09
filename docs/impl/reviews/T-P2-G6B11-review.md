치명 0 · 높음 12 · 중간 0 · 낮음 0

결과 `failed`. `670ce55...0cb1f4b`의 E2E 두 파일을 정적으로 검토했습니다. 배정된 65개 행 중 60개에 태그가 있었고, 나머지 5개는 장부에서 P3 배정을 확인했습니다. Playwright는 실행하지 않았습니다. 로컬에 리뷰 지시서 사본이 없어 대화에 제공된 지시를 적용했습니다.

[TPG6B11-01] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:230`  
문제 · `BH-approvals-080`은 탭 전환과 포커스만 검사합니다. 대상 행을 숨기는 필터를 풀거나 행을 강조하는 동작이 없어도 통과합니다.  
근거 · `approvals.json`의 080, `approvals.html:794`의 `goItem`  
제안 · 필터로 실패 행을 숨긴 뒤 이동시켜 필터 해제, 행 표시 및 강조를 확인합니다.

[TPG6B11-02] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:244`  
문제 · `BH-approvals-081`은 버전 번호 형식과 기본 링크만 검사합니다. 신청 뒤 기준이 바뀌어도 기존 버전과 현재 버전을 구분하지 않거나 변경 안내를 누락하면 통과합니다.  
근거 · `approvals.json`의 081, `approvals.html:473`  
제안 · 신청 뒤 기준을 바꾸고 두 버전 값, 변경 안내, 이전 버전을 담은 비교 링크를 확인합니다.

[TPG6B11-03] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:269`  
문제 · `BH-approvals-084`는 완료 안내와 링크만 검사합니다. 완료된 문서에 현재 사전 기준의 재검사 결과까지 표시해도 통과합니다.  
근거 · `approvals.json`의 084, `approvals.html:469`  
제안 · 완료 문서에서 반영 결과가 표시되고 현재 기준의 재검사 표는 표시되지 않는지 확인합니다.

[TPG6B11-04] 높음 · `e2e/behaviors/approvals-g6b11-b.spec.ts:282`  
문제 · `BH-approvals-086`은 머리글과 ‘모델 검증 막음’ 행의 존재만 검사합니다. 신청 시점 수치를 재검사 칸에 복사하거나 경고와 묶음별 막음 집계를 빼도 통과합니다.  
근거 · `approvals.json`의 086, `approvals.html:460`의 `checks`  
제안 · 신청 시점과 현재 판정이 달라지는 제출 사본을 만들고 두 열의 실제 값과 묶음별 집계를 단언합니다.

[TPG6B11-05] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:292`  
문제 · `BH-approvals-087`의 ‘모델 컬럼’ 단언은 바로 다음 줄의 ‘신규 — 사용하는 모델 컬럼 0곳’만 있어도 충족됩니다. 합계 줄과 의존 항목 목록이 없어도 통과합니다.  
근거 · `approvals.json`의 087, `approvals.html:480`의 영향 탭  
제안 · 합계 줄을 지정해 세 집계를 확인하고, 의존 항목이 있는 사전 항목에서 건수와 이름을 검사합니다.

[TPG6B11-06] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:422`, `:449`, `:719`, `e2e/behaviors/approvals-g6b11-b.spec.ts:431`  
문제 · `BH-approvals-090·117·119·120`은 처리자 화면 또는 결과 상태만 검사합니다. 의견, 최종 승인 차례, 확정본 생성, 사전 반영 알림이 수신자에게 하나도 전달되지 않아도 통과합니다.  
근거 · `approvals.json`의 해당 4개 행, `approvals.html:774`, `:916`, `:921`, `:932`  
제안 · 각 수신자 세션에서 문서 번호가 일치하는 앱 알림과 대상 링크를 확인합니다.

[TPG6B11-07] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:378`, `:407`, `:432`  
문제 · `BH-approvals-123·127·129`는 반려 또는 회수 뒤 사전 항목의 ‘진행 중’ 해제를 검사하지 않습니다. 문서가 처리되고 바구니가 갱신돼도 사전 항목이 계속 진행 중으로 남을 수 있습니다.  
근거 · `approvals.json`의 해당 3개 행, `approvals.html`의 `returnRejected`와 `releaseDoc` 호출  
제안 · 처리 전 진행 중인 기존 사전 항목을 준비하고, 각 처리 후 표시가 해제됐는지 확인합니다.

[TPG6B11-08] 높음 · `e2e/behaviors/approvals-g6b11.spec.ts:571`  
문제 · `BH-approvals-132`는 정상 실행 취소만 검사합니다. 후속 결재를 처리했거나 다른 화면에서 같은 데이터가 바뀐 뒤에도 실행 취소가 허용되면 통과합니다.  
근거 · `approvals.json`의 132, `approvals.html:830`의 두 거부 분기  
제안 · 두 충돌 상황에서 각각 거부 메시지와 최신 상태가 보존되는지 확인합니다.

[TPG6B11-09] 높음 · `e2e/behaviors/approvals-g6b11-b.spec.ts:378`  
문제 · `BH-approvals-102`는 체크하지 않은 창을 닫고 다시 엽니다. 이미 체크한 값이 재개방 후에도 남는 회귀를 잡지 못합니다.  
근거 · `approvals.json`의 102, `approvals.html:755`의 체크 초기화  
제안 · 미체크 승인 거부를 확인한 뒤 체크하고 창을 닫아, 다시 열 때 해제됐는지 확인합니다.

[TPG6B11-10] 높음 · `e2e/behaviors/approvals-g6b11-b.spec.ts:351`  
문제 · `BH-approvals-134·160·161`은 `v0` 대신 ‘직전’도 허용합니다. 목업이 지정한 판 번호를 빠뜨려도 통과하도록 기대를 완화했습니다.  
근거 · `approvals.html:592`, `:594`, `:623`은 모두 `v${d.ver - 1}`을 표시합니다.  
제안 · v1 신청에서 세 표시 모두 `v0`을 단언합니다.

[TPG6B11-11] 높음 · `e2e/behaviors/approvals-g6b11-b.spec.ts:513`  
문제 · `BH-approvals-114`는 DA 단계의 연결 신청 반려만 다룹니다. 최종 승인이 재검사를 생략하거나 논리·물리 미동기화 건수를 미준수에 합쳐도 통과합니다.  
근거 · `approvals.json`의 114, `approvals.html:892`의 제출 사본 재검사와 사유 집계  
제안 · 두 단계에서 제출 사본을 재검사하는지 확인하고, 미동기화가 있는 사례에서 알림과 이력의 분리 집계를 단언합니다.

[TPG6B11-12] 높음 · `e2e/behaviors/approvals-g6b11-b.spec.ts:307`  
문제 · `BH-approvals-165`는 검사 결과 탭에 삭제한 엔터티 이름이 없는지만 확인합니다. 재검사 표는 집계값을 표시하므로 삭제한 항목이 집계에 포함돼도 이 단언은 통과합니다.  
근거 · `approvals.json`의 165, `requirements.json`의 `S-20`, `approvals.html:467`의 집계 표  
제안 · 포함되면 판정 건수가 달라지는 삭제 항목을 준비해 실제 막음·경고·동기화 집계에서 빠지는지 확인합니다.