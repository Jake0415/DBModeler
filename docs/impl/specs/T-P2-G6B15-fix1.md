역할: qa
> **시험 층 규칙(CLAUDE.md 속도 규칙 6)이 이 지시서보다 우선** — trace:test · test:record 하지 않음.
먼저 읽기: 작업 지시서 docs/impl/specs/T-P2-G6B15.md, 리뷰 원문 D:/project/DBModeler/docs/impl/reviews/T-P2-G6B15-review.md, 장부 D:/project/DBModeler/docs/impl/g6b-ledger.md(G6B15 행) — main 체크아웃에 있다.
작업: T-P2-G6B15 수정 1 — 같은 worktree · 브랜치(Jake0415/t-p2-g6b15, 마지막 7934495)에서 이어서.
모델 · effort: claude-opus-5-5 · medium (수정 1)
## 조정자 판정 — 높음 10건 중 6건(01 ~ 06) 채택 · 4건(07 ~ 10) 이관
- 채택(리뷰 제안대로, 목업 ddl.html · login.html이 기준) — `e2e/behaviors/ddl-ms-g6b15.spec.ts`만:
  - 01 직렬 묶음을 풀어 각 시험이 자기 전제 상태(회수 · 반려 등)를 스스로 준비 — 앞 시험 실패가 뒤 추적 행을 건너뛰게 하지 않는다.
  - 02 ddl-026: 선택 뒤 SQL 영역 안 가운데 위치 · 범위를 좁힌 뒤 같은 테이블을 다시 골라 범위 밖 토스트. 화면에 트리가 없으면 그 단언은 실패로 둔다(건너뛰지 않음).
  - 03 ddl-027: 제출 당시와 현재 스키마를 다르게 만들고, 사본이 제출 당시 스키마 · 직전 확정본 대비 ALTER · 링크 snap 유지를 보이는지.
  - 04 ddl-023: 진행 상태 관찰(응답 지연만 — 꾸며 내지 않음) · 파일 실제 줄 수 = 토스트 · 감사 기록 줄 수 · 시스템.
  - 05 ddl-043: 지운 뒤에도 남는 SET NULL 관계를 준비해 그 FK 문장에 절이 남는지.
  - 06 login-018: 만료 전 서버가 편집을 받지 않은 상태(연결 끊김 등)에서 메모를 쓰고, 다시 로그인한 뒤 브라우저 보관 편집이 복구 · 반영되는지.
- 이관(고치지 않음): 07 ~ 10 MS 단언 강도 — `mockup-states.spec.ts`는 생성 파일이고 목업 예시 데이터가 없어(장부 결정 행) MS 준비 작업(데이터 준비 + 생성기 반영)에서 함께 고친다. 지금 손댄 P2 행 fixme 해제는 그대로 둔다.
- 구현 결함에 막히는 단언은 실패로 둔다 — force 클릭 · 우회 금지(aria-disabled 단언 뒤 누르는 것만 허용).
## 검사
- `npm run typecheck` · 실행 전 여유 메모리 7GB 이상을 5분마다 확인(최대 60분) 뒤 `npx playwright test e2e/behaviors/ddl-ms-g6b15.spec.ts --workers=1`. 메모리로 멈추면 다시 돌리지 말고 판정 없는 행을 표시해 보고. 끝나면 서버 · worker · 브라우저를 끈다.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로.
- 커밋 메시지에 ‘수정 1 · opus medium · TPG6B15-01 ~ 06’.
보고: 지적마다 고침 / 안 고침 · 행별 결과 표(바뀐 것만) · 커밋 SHA → worker_done.
