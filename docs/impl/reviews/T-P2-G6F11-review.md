치명 1 · 높음 6 · 중간 2 · 낮음 0  
결과 `failed` · `9fa8430...819e70a`의 6개 커밋, 26개 파일을 읽기 전용으로 리뷰했습니다.

**[TPG6F11-01] 치명 · [dict-usage.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/dict/dict-usage.ts:54)**  
문제 · 시스템 열람 권한만 있으면 결재 중 사본의 엔터티명·컬럼명·물리명이 사전 상세에 노출됩니다. `docImpact`도 같은 사본을 집계합니다.  
근거 · 설계 §13.2는 신청자·결재선 밖의 사용자에게 마지막 확정본을 보여 주고 검색·집계에도 같은 열람 필터를 적용합니다.  
제안 · 사용자별 열람 가능 버전을 먼저 고른 뒤 역참조를 조회하고 목록·건수·50건 제한에 동일하게 적용하세요.

**[TPG6F11-02] 높음 · [std-align.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/packages/rules/src/std-align.ts:230)**  
문제 · 테이블명이 있는 일반 엔터티는 `stdJudge`에서 엔터티 행이 생략되므로 `judgeRefs`가 엔터티 용어 역참조를 만들지 않습니다. `entity_idx`에 해당 엔터티가 있어도 사용처 조회에서 빠집니다.  
근거 · T-P2-G6F11 §할 일 1, BH-dictionary-215. 기존 시험은 역참조를 직접 심어 실제 worker 경로를 검증하지 않습니다.  
제안 · 판정 행 생성 여부와 독립적으로 살아 있는 엔터티의 역참조를 만들고 worker 투영부터 상세 API까지 검증하세요.

**[TPG6F11-03] 높음 · [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/approvals/approvals.service.ts:517)**  
문제 · `자기 승인` 감사 행은 저장되지만 `audit/kinds.ts:22`의 분류표에 없어 감사 API가 `kind: null`을 반환하고 화면의 ‘자기 승인’ 필터에서 빠집니다.  
근거 · BH-approvals-107, `approvals.html:143`, `audit.html:29`.  
제안 · `자기 승인`을 `self`로 매핑하고 감사 목록의 분류와 필터를 함께 검증하세요.

**[TPG6F11-04] 높음 · [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/approvals/approvals.service.ts:281)**  
문제 · 같은 이름·약어의 예약 충돌이 있으면 형식·규칙 위반이 함께 있어도 `checkAll` 전에 409를 반환합니다. 약어가 달라 예약 키를 피한 경우에만 혼합 막음을 400으로 판정합니다.  
근거 · BH-dictionary-198, `dictionary.html:693–702`. 추가 시험은 충돌 단독과 규칙 위반 단독을 확인합니다.  
제안 · 예약 잠금을 유지한 채 두 종류의 막음을 함께 판정하고 혼합 요청을 검증하세요.

**[TPG6F11-05] 높음 · [build.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/worker/src/judge/build.ts:102)**  
문제 · 표준 맞추기 API는 새 엔터티 사유를 `items`에 넣지만 `head.counts`는 기존 판정 행에서 계산합니다. 엔터티 미지정만 남으면 화면 칩은 0건을 표시하고 `StandardizePage.tsx:175`에서 ‘처리할 항목’ 필터를 풀어 버립니다.  
근거 · MD-54(`30-metadata-design.md:168`), 목록 조회 `std-align.service.ts:108–115,156`.  
제안 · 목록·건수·처리 판정에서 같은 엔터티 판정 결과를 사용하세요.

**[TPG6F11-06] 높음 · [rows.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/worker/src/judge/rows.ts:68)**  
문제 · 물리명과 현재 약어의 차이만 보면 사전 변경 없이 물리명만 달라져도 `link_basis_changed`가 붙습니다. 약어가 유지된 채 참조하는 도메인 정의가 바뀌거나 연결 행이 `T-DONE`인 경우에는 놓칩니다.  
근거 · MD-51·53(`30-metadata-design.md:165–167`)은 연결 당시 참조 서명과 현재 서명의 비교를 요구합니다.  
제안 · 연결 당시 서명을 현재 참조와 비교하고 실제 재검토 판정과 사유를 함께 검증하세요.

**[TPG6F11-07] 높음 · [doc-impact.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/approvals/doc-impact.ts:95)**  
문제 · 영역별 최신 투영만 사용해 최신 작업본에서 참조가 빠지면 이전 확정본 영향도 0으로 계산합니다. 도메인 의존 조회는 `dict.terms`만 읽어 엔터티 용어를 누락합니다.  
근거 · `approvals.html:481–508`, `assets/app.js:686–689`는 작업본·결재 중·확정본 영향과 도메인을 참조하는 용어·엔터티 용어를 구분합니다.  
제안 · 열람 가능한 버전을 상태별로 집계하고 두 종류의 도메인 의존 항목을 포함하세요.

**[TPG6F11-08] 중간 · [approvals.service.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/approvals/approvals.service.ts:303)**  
문제 · 서버 경고가 없는 항목은 입력 `after`에 들어온 `warnAtSubmit` 값을 그대로 저장합니다. `publicAfter`는 현재 응답과 반영 값에서 제거하지만, 저장된 신청 시점 기록은 클라이언트 값으로 채워질 수 있습니다.  
근거 · BH-dictionary-197, `warnAtSubmitOf()` 78행, `approvals-input.ts:99–101`.  
제안 · 입력에서 예약 필드를 제거하고 서버 검사 결과로만 채우세요.

**[TPG6F11-09] 중간 · [dict-check.ctx.ts](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f11/apps/api/src/dict/dict-check.ctx.ts:246)**  
문제 · `check-context`는 크기·쪽 한도 없이 전체 사전 문맥과 진행 중 추가 항목을 읽습니다. 304 요청도 조회·조립·해시 계산을 반복합니다. `usages`는 역참조 색인 키를 사용하지만 전체 일치 행을 정렬·전송한 뒤 50건으로 자르고 `docImpact`는 이를 항목마다 반복합니다.  
근거 · `dict-check.service.ts:70–73`, `dict-usage.ts:54–76`, `doc-impact.ts:93–95`.  
제안 · 검사 문맥의 응답 크기와 조건부 조회 비용을 측정해 계약 한도를 정하고, 사용처는 SQL에서 가시 범위를 적용한 뒤 집계·제한하세요.

정적으로 확인한 범위에서 반려 이력은 문서 열람 판정 뒤에 반환되고, `check-context`는 계약의 비열람 문서 허용 필드와 403 코드를 따릅니다. DA·최종 사전 재검사는 같은 잠금과 판정 함수를 사용하며, 실패 이력과 감사가 한 트랜잭션에 기록됩니다. MD-11과 TP2203-02의 차단 단언은 DA 단계로 이동했고 R1-02는 최종 반영 단언을 유지합니다. 계약 사본과 내보낸 OpenAPI의 스키마 15개는 정적 비교에서 일치했습니다. 생성 클라이언트의 해당 연산과 타입 선언을 확인했으며, 생성 명령·테스트·SQL 실행 계획 검증은 수행하지 않았습니다.