역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, 작업 지시서 docs/impl/specs/T-P2-406w.md(조정자 결정 D-051 덧붙임 포함), docs/arch/01-backend-architecture-v1.md §13.1 · §13.2
작업: T-P2-406w 리뷰 — 범위 `fc7fc84...5ea9d92`(worktree t-p2-406w, 브랜치 Jake0415/t-p2-406w). FE L3: 모델 화면 포트를 실제 collab(Hocuspocus) 연결로 바꾸는 작업이다. 다음을 다룬다:
- 저장 ACK 기준 저장 표시 · 끊김/재연결
- 쓰기 거부(떼어 두고 재전송 없음) · 저장 실패/복구
- state 잠금 · 닫기 사유 9종
- F-393 · F-468 · F-474
모델 · effort: gpt-6.2-sol · medium
## 중점
- 저장 정확성:
  - ‘저장됨(서버)’은 보낸 쓰기가 모두 ACK된 뒤에만 보이는가.
  - 거부 · 잠김 · 저장 실패 때 편집이 서버로 다시 나가지 않는가(재전송 0).
  - 떼어 둔 편집(held)이 서버 상태 벡터 기준으로 맞게 계산되는가.
  - 재연결 때 ACK 전 편집이 사라지거나 두 번 저장되지 않는가.
- 권한 · 보안:
  - 조회 전용 · review · confirmed 잠금에서 편집이 막히는가(흐리게 + 이유 · 숨김이 PERMS · 화면 판정과 같은가).
  - session-invalid · expired → 로그인 이동, revoked → 다시 붙지 않음, not-found → 403 처리가 맞는가.
  - 범위 밖 문서 이름 · 내용이 노출되지 않는가.
- 상태 기계(session.ts):
  - 닫기 사유 · 알림별 대응표가 collab 서버 계약(packages/model-doc protocol · apps/collab 닫기 코드)과 같은가.
  - rate-limited 1회 재접속 · 타이머 정리 · 메모리 누수(포트 · 타이머 · 리스너 해제)가 맞는가.
- 목업 문구: 목업에 문구가 없어 고른 것(*)이 목업 어조 · 기존 문구와 맞는가. 목업에 있는 문구는 그대로인가(model.html 2737 · 2260 · 1736 ~ 1739 등).
- vite.config.ts /collab WS 프록시가 개발 전용인가(운영 설정에 새지 않는가).
- 시험 강도: 단위 52 · 화면 18이 실제 동작을 단언하는가(숨은 skip · 관찰만 하는 단언 없음).
- 조정자 결정(지적하지 않음):
  - D-051 14개 추천 채택.
  - 로컬 보관(IndexedDB · kept)은 406r 몫.
  - E2E는 407b · 706 몫.
  - BH-model-032 · 429(다른 탭 저장 충돌)는 CRDT라 해당 없음 — 의견만.
금지: 파일 수정 · 커밋 · npm install · trace:test · test:record · Playwright. 읽기 · git diff만. orca 명령은 쓰지 않는다.
보고: 첫 줄 치명 n · 높음 n · 중간 n · 낮음 n 또는 통과. 지적마다 [ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안(접두 TP2406w-). 60줄 이내. outcome: 막는 실패 0이면 succeeded, 아니면 failed.
