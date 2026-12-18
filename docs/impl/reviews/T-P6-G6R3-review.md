# T-P6-G6R3 리뷰

## 리뷰 1 (gpt-6.2-sol · medium, 2026-12-19) — 커밋 ddb30921 ~ 31efb8ce

치명 0 · 높음 2 · 중간 2 · 낮음 0

T-P6-G6R3 리뷰 1 · `Jake0415/t-p6-g6r3` · `2326bf9a..31efb8ce`

**[TP6G6R3-01] 높음 · [scenario-db.ts:248](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/e2e/fixtures/scenario-db.ts:248)**  
문제 — PostgreSQL 연결·질의와 `/readyz` 응답을 모두 기다린 뒤에야 30초 상한을 확인합니다. 둘 중 하나가 응답하지 않으면 상한을 넘겨 Playwright 훅이 먼저 시간 초과할 수 있습니다. 반대로 30초 뒤에 `listening`이 반환되면 성공으로 처리합니다.  
근거 — [T-P6-G6R3 §1](/D:/project/DBModeler/docs/impl/specs/T-P6-G6R3.md:12)의 복원 완료 확인 조건과 구현의 30초 상한.  
제안 — 남은 시간 안에서 DB 연결·질의와 HTTP 요청을 각각 중단하고, 성공을 반환하기 전에도 기한을 확인하세요. 응답이 끝나지 않는 프로브로 오류 메시지와 상한을 검증하세요.

**[TP6G6R3-02] 높음 · [ModelFlowBand.tsx:80](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/model/ModelFlowBand.tsx:80)**  
문제 — `[닫기]`는 띠를 숨기고 `enabled`를 끄지만 같은 쿼리의 관찰자는 남아 있습니다. `stale` 상태의 띠가 보이는 중 폴링이 503을 받고 사용자가 띠를 닫으면, 이미 예약된 재시도가 닫은 뒤에도 요청을 보냅니다. 설치된 TanStack Query로 확인한 결과 `enabled: false` 전환 뒤에도 예약된 요청 두 건이 실행됐습니다.  
근거 — [T-P6-G6R3 §2](/D:/project/DBModeler/docs/impl/specs/T-P6-G6R3.md:16)의 화면을 닫으면 조회를 멈춘다는 조건.  
제안 — 조회가 비활성화될 때 현재 영역·버전 쿼리를 명시적으로 취소하고, `stale → 503 → [닫기]` 뒤 요청 수가 늘지 않는지 검증하세요.

**[TP6G6R3-03] 중간 · [ModelFlowBand.tsx:90](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/src/pages/model/ModelFlowBand.tsx:90)**  
문제 — `building`·`stale`이 계속되면 활성 화면에서 10초마다 기한 없이 조회합니다. 이후 503이 계속되면 재시도 한도를 소진해도 캐시의 이전 머리가 남아 폴링이 새 재시도 묶음을 시작합니다. 설치된 TanStack Query로 같은 동작을 확인했습니다.  
제안 — 일시 오류 재시도를 소진하면 해당 주기의 폴링을 멈추세요. `building`·`stale`이 장기간 유지될 때도 조회를 끝낼 조건과 다시 시작할 계기를 정하세요.

**[TP6G6R3-04] 중간 · [model-flowband.test.ts:342](/C:/Users/ysh/orca/workspaces/DBModeler/t-p3-102/apps/web/test/model-flowband.test.ts:342)**  
문제 — 45초까지 누적 요청이 11회를 넘는다는 단언은 3초 간격이 계속돼도 통과합니다. 기존 닫기 시험은 첫 503 뒤 언마운트만 검사해 띠 자체를 닫는 경로를 놓칩니다. 404와 대상 전환 중 늦은 응답도 직접 확인하지 않습니다.  
제안 — 가짜 시계로 30초 이후 요청 사이 간격과 `fresh` 이후 중단을 확인하세요. 404, 띠 닫기, 영역·버전 전환 뒤 이전 응답이 새 띠에 반영되지 않는 경우를 추가하세요.

기본 Playwright 구성처럼 API가 한 인스턴스라면, 강제 삭제로 이전 DB 연결이 끊기고 새 수신 연결의 `listening` 전환 전에 재동기화가 끝납니다. `neodb-api:sess-rev`는 일반 worker·collab 연결과 구별됩니다. 복수 API 인스턴스에서는 DB에서 센 수신 연결과 `/readyz` 응답이 같은 프로세스라는 보장이 없습니다. 복원 대기만의 시간은 작업자 로그에서 따로 측정되지 않았습니다.

작업자 로그에서 DB RED의 두 번째 요청 `401 SESSION_REVOKED`, 웹 RED의 503·네트워크 오류·장기 `building` 실패를 확인했습니다. GREEN 기록은 복원 회귀 1건, 대기 판정 4건, 웹 29건, P4 연속 실행 22건, S-18 10건 통과입니다. 새 시험 실행은 설치된 쿼리 라이브러리의 동작 확인에 한정했습니다.

치명 0 · 높음 2 · 중간 2 · 낮음 0
- 조정자 판정: 막는 실패 = 01 · 02(높음) → 수정 1(opus medium). 03 · 04 → F-1941 · F-1942(중간).
