치명 0 · 높음 6 · 중간 0 · 낮음 0

**[TPG6B17-01] 높음 · [e2e/rbac/collab-permissions.spec.ts:203](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:203)**  
문제 — `tdatmp` 로그인이 실패하면 변경 전용 세션의 WS 거부를 검사하지 않고도 통과한다. `tstop`·`texp`도 모든 비-200 응답을 허용하므로 서버 오류가 계정 상태에 따른 거부로 집계될 수 있다.  
근거 — `BH-login-028`은 임시 비밀번호 로그인 성공 뒤 변경 단계 진입을 기대한다. RBAC 기준표는 중지와 만료의 거부 사유를 구분한다.  
제안 — `tdatmp`의 로그인과 쿠키 발급을 필수 단언으로 두고 WS 거부 코드를 확인한다. 중지·만료 계정은 각각 기대 오류 코드를 확인한다.

**[TPG6B17-02] 높음 · [e2e/rbac/collab-permissions.spec.ts:399](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:399)**  
문제 — 권한 회수 뒤 임의의 종료 사유나 쓰기 거부가 통과한다. 사용 중지·로그아웃 뒤 기존 연결이 조회 전용으로 살아 있어도 통과할 수 있다. 재연결 역시 거부 사유가 비어 있지 않은지만 검사한다.  
근거 — B17 지시서 1항은 할당 회수 뒤 연결 종료 또는 쓰기 거부를 요구한다. `15-rbac.md`의 계정 상태 규칙과 `requirements.json`의 `S-13`은 사용 중지 시 열린 세션 종료를, `BH-error-018`은 로그아웃 시 세션 종료와 공동 편집 접속자 목록 이탈을 기대한다.  
제안 — 회수 유형마다 허용되는 결과와 사유를 명시하고, 사용 중지·로그아웃은 기존 연결 종료를 직접 단언한다.

**[TPG6B17-03] 높음 · [e2e/rbac/collab-permissions.spec.ts:123](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:123)**  
문제 — `serverItems`는 서버 순번 대기 실패를 무시하고 새 WS 클라이언트의 로컬 문서를 비교한다. 양쪽이 빈 문서면 내용 동기화 없이도 읽기와 무변경 단언이 통과할 수 있다. 버전 API는 상태만 확인한다.  
근거 — B17 지시서 1·3항은 읽기 동기화에서 실제 문서를 받는지 확인하고 서버 상태를 API로 검증하도록 요구한다.  
제안 — 감사 대상 문서에 식별 가능한 내용을 준비하고 수신을 단언한다. 쓰기 전후의 서버 상태는 해당 API에서 확인하고, 관측 실패는 시험 실패로 남긴다.

**[TPG6B17-04] 높음 · [e2e/rbac/collab-permissions.spec.ts:291](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:291)**  
문제 — 원시 프레임 시험은 전송 뒤 1.5초를 기다리고 최종 문서만 비교한다. 서버가 늦게 처리하거나 거부 사유 없이 처리해도 통과할 수 있으며, 다른 연결에 변경이 전달됐는지도 관측하지 않는다.  
근거 — B17 지시서 1항은 거부 코드와 서버 상태 불변을 요구한다. 설계 §13.1은 반영·방송 금지와 거부 사유를 통한 재동기화를 명시한다.  
제안 — 프레임별 서버 처리 결과에 맞춰 판정하고, 별도 관찰 연결과 서버 상태에서 변경이 없음을 확인한다.

**[TPG6B17-05] 높음 · [e2e/rbac/collab-permissions.spec.ts:28](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:28)**  
문제 — 파일 전체가 `serial` 모드라 앞선 권한 시험 하나가 실패하면 뒤의 권한 행과 회수 시험이 자동으로 건너뛰어진다.  
근거 — D-069 §4의 건너뜀 금지와 B17 지시서의 미실행 칸 0개 기준에 어긋난다.  
제안 — 선행 시험의 성공에 의존하는 준비를 설정 단계로 옮기고, 한 권한 행이 실패해도 나머지 행을 판정하도록 구성한다.

**[TPG6B17-06] 높음 · [e2e/rbac/collab-permissions.spec.ts:157](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6b17/e2e/rbac/collab-permissions.spec.ts:157)**  
문제 — 시험에 등록한 초기화 fixture가 DB를 복원하면서 `iam.users.pw_temp_until`을 SQL로 직접 갱신한다. 갱신 대상에는 이 시험이 검증하는 임시 비밀번호 계정이 포함된다.  
근거 — B17 지시서의 E2E 직접 DB 쓰기 금지. 호출 경로는 `scenario-db.ts:143` → `e2e-db-reset-lib.mjs:157` → `e2e-db-prepare-lib.mjs:63`이다.  
제안 — 승인된 사전 시드로 계정 상태를 준비하거나 공개 API로 임시 비밀번호를 발급한다.

`outcome` **failed**. 지정 diff의 변경 파일 2개는 허용 범위에 있었다. 판정은 정적 리뷰 결과이며 시험은 실행하지 않았다.