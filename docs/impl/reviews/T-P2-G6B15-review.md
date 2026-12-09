치명 0 · 높음 10 · 중간 0 · 낮음 0

`outcome: failed` · T-P2-G6B15의 `5280fbd...7934495`를 정적으로 검토했습니다. Playwright 미실행.

**[TPG6B15-01] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:25**  
문제 — 직렬 그룹에서 앞 시험이 실패하면 뒤의 독립 추적 행까지 실행이 건너뛰어진다. DDL 메뉴 검증 하나가 실패해도 로그인 복귀 시험이 실행되지 않는다.  
근거 — D-069 §4, `03-test-plan.md` §2 G6.  
제안 — 회수·반려 등 각 시험의 전제 상태를 자체 준비해 앞 시험의 단언 결과와 무관하게 실행한다.

**[TPG6B15-02] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:342**  
문제 — BH-ddl-026은 강조 줄이 화면에 들어왔는지만 확인한다. 범위 밖 토스트는 대상 테이블을 다시 선택하지 않고 범위만 바꾼 뒤 기대한다.  
근거 — `behaviors/ddl.json:257`, `mockups/ddl.html:341`. 목업은 트리 선택 시 가운데로 스크롤하고, 선택한 테이블이 범위 밖일 때 토스트를 표시한다.  
제안 — 선택 후 SQL 영역 안에서의 가운데 위치를 확인하고, 범위를 좁힌 뒤 같은 테이블을 트리에서 다시 선택한다.

**[TPG6B15-03] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:365**  
문제 — BH-ddl-027은 v1 확정 사본의 테이블과 메뉴 링크를 확인한다. 제출 당시 스키마를 현재 스키마로 바꿔 쓰거나, 스냅숏의 ALTER가 잘못된 버전과 비교해도 통과한다.  
근거 — `behaviors/ddl.json:267`, `mockups/ddl.html:134`, `:188`, `:201`.  
제안 — 제출 당시와 현재 스키마를 구분하고, 사본이 직전 확정본과 비교한 ALTER 및 경로 영역 링크와 기준 선택의 `snap` 유지를 단언한다.

**[TPG6B15-04] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:374**  
문제 — BH-ddl-023은 내려받기 진행 상태를 확인하지 않는다. 파일에서 계산한 줄 수는 양수 여부만 검사해 감사 로그와 토스트의 줄 수가 틀려도 통과한다.  
근거 — `behaviors/ddl.json:227`, `requirements.json:13817`, `mockups/ddl.html:334–338`.  
제안 — 다운로드 응답을 제어해 진행 상태를 관찰하고, 같은 파일의 실제 줄 수와 시스템을 토스트 및 해당 감사 기록에 대조한다.

**[TPG6B15-05] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:501**  
문제 — BH-ddl-043은 삭제된 엔터티·관계와 `ON DELETE CASCADE`를 검증하지만, `ON DELETE SET NULL`이 SQL에서 사라져도 통과한다.  
근거 — `behaviors/ddl.json:427`, `mockups/ddl.html:296`.  
제안 — 삭제 후에도 남는 `SET NULL` 관계를 준비하고 해당 FK 문장에 절이 유지되는지 확인한다.

**[TPG6B15-06] 높음 · e2e/behaviors/ddl-ms-g6b15.spec.ts:583**  
문제 — BH-login-018은 정상 연결에서 메모를 작성한 뒤 쿠키를 지운다. 메모가 만료 전에 서버에 저장되면 브라우저의 보관 편집 복구가 고장 나도 복귀 후 같은 메모가 보인다.  
근거 — `behaviors/login.json:224`, `mockups/login.html:59`. 목업은 이 브라우저에 보관된 편집의 재개를 명시한다.  
제안 — 세션 만료 전에 서버가 편집을 받지 않았음을 확인하고, 재로그인 후 그 내용이 복구되어 추가 편집이 반영되는지 확인한다.

**[TPG6B15-07] 높음 · e2e/states/mockup-states.spec.ts:5**  
문제 — MS-approvals-2~5의 단언이 문서 상세 패널에 한정되지 않는다. 2·3행은 문서 번호만 검사하며, 목업의 ‘문서를 찾을 수 없습니다’ 안내에도 같은 번호가 표시된다.  
근거 — `requirements.json:2659–2708`, `mockups/approvals.html:685–709`.  
제안 — 상세 패널 안에서 엑셀 문서, 리스크 v2 확정 문서, 최종 승인 차례, 완료 상태를 각각 검증한다.

**[TPG6B15-08] 높음 · e2e/states/mockup-states.spec.ts:60**  
문제 — MS-model-1과 MS-standardize-1은 요구사항·프로젝트 상태에 태그를 붙였지만, 두 시험 모두 ERP 인사관리 영역 `e_hr`을 열고 ‘인사관리’를 기대한다.  
근거 — `requirements.json:3377`, `:3647`, `mockups/assets/app.js:2847–2848`.  
제안 — 목업과 같은 요구사항·프로젝트 영역을 준비해 모델 편집 상태와 표준 맞추기 기본 상태를 확인한다.

**[TPG6B15-09] 높음 · e2e/states/mockup-states.spec.ts:62**  
문제 — MS-model-3은 일반 ‘확정본’ 문구만 확인해 v4 사본을 무시해도 통과할 수 있다. MS-model-4는 일반 ‘조회 전용’ 문구로 미준수 해결 후 예시 상태를 통과시킬 수 있다.  
근거 — `requirements.json:3409–3429`, `mockups/model.html:2719`, `:2819–2820`, `:2844`.  
제안 — 3행은 문서 ID와 v4 사본 표시를, 4행은 ‘미준수 해결 후’ 예시 안내와 편집·확정 신청 제한을 확인한다.

**[TPG6B15-10] 높음 · e2e/states/mockup-states.spec.ts:33**  
문제 — MS-dictionary-2·4와 MS-standardize-2·3은 각각 ‘도메인’, ‘산출’, ‘예외만’, ‘가져오기’의 노출만 확인한다. 주소 조건이 무시되어도 일반 탭이나 화면 문구가 단언을 충족할 수 있다.  
근거 — `requirements.json:3020`, `:3050`, `:3661`, `:3675`, `mockups/dictionary.html:313`, `:823`, `mockups/standardize.html:118`, `:492`.  
제안 — 열린 도메인 신청 폼, ‘산출’ 검색 결과, 선택된 예외 필터와 결과, 가져오기 완료 안내 띠를 각각 확인한다.