치명 0 · 높음 3 · 중간 0 · 낮음 1

[TPG6F37-01] 높음 · [e2e/behaviors/req-g6b16-c.spec.ts:395](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/e2e/behaviors/req-g6b16-c.spec.ts:395)  
문제: OUT-R04를 보류하면서 카드 전환에 따른 선택 표시와 패널 제목 검증도 빠졌습니다. 활성 SC-38은 카드 목록과 기본 유형의 산출만 확인합니다.  
근거: D-091 덧붙임 16은 선택 테이블 산출을 P3로 미루고, P2에서 가능한 카드 전환과 패널 제목 검증은 활성 시험에 두도록 명시합니다.  
제안: 카드 전환과 선택 표시·패널 제목 단언을 활성 SC-38에 추가합니다.

[TPG6F37-02] 높음 · [apps/api/src/approvals/apply.sql.ts:152](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/apps/api/src/approvals/apply.sql.ts:152)  
문제: `beforeFields`가 신청 종류별 허용 필드를 확인하지 않아, 변경 대상이 아닌 내부 DB 칸까지 결재 상세의 `before`에 저장·반환할 수 있습니다. 통합 시험은 신청에 포함되지 않은 칸만 확인합니다.  
근거: D-091 덧붙임 9의 PN-21 범위는 바뀌는 칸의 이전 값입니다. `pickAfter`는 종류별 허용 목록을 쓰지만, `editState`는 전체 DB 행에서 신청 키에 대응하는 값을 가져옵니다.  
제안: 이전 값도 종류별 허용 목록으로 제한하고, 미지원 필드와 미사용·삭제 신청의 응답 범위를 통합 시험으로 확인합니다.

[TPG6F37-03] 높음 · [apps/web/src/pages/dictionary/DictionaryPage.tsx:1044](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/apps/web/src/pages/dictionary/DictionaryPage.tsx:1044)  
문제: 이력 타임라인에 처리 사유가 표시되지 않고, 공유 변환이 빈 문자열과 NULL을 같은 ‘(빈 값)’으로 표시합니다.  
근거: `dictionary.html:377`과 P2 `BH-dictionary-085`는 사유 표시와 ‘(빈 문자열)’·‘(NULL)’ 구분을 요구합니다.  
제안: 상세 이력에 사유와 원래 값의 구분을 전달하고, 이력 탭에서 세 경우를 단언합니다.

[TPG6F37-04] 낮음 · [e2e/behaviors/req-g6b16-a.spec.ts:297](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f37/e2e/behaviors/req-g6b16-a.spec.ts:297)  
문제: MD-06 제목은 약어를 자동 적용하지 않는다고 적혀 있지만, 본문은 결합 약어 `CUST_FLR`이 채워지는지 검증합니다.  
근거: D-091 덧붙임 9와 `dictionary.html:649`는 결합 약어를 채우는 동작을 기준으로 삼습니다.  
제안: 제목을 의심 배지와 결합 약어 채움을 확인한다는 문장으로 갱신합니다.

`outcome: failed` · 끝 커밋 `230538e8`의 지정된 브랜치 차이를 정적으로 검토했습니다. 시험은 실행하지 않았습니다.