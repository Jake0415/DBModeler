작업: T-P2-703b 수정 2 — worktree t-p2-703b(브랜치 Jake0415/t-p2-703b, 35564b0). 모델 claude-opus-5-5 · medium.
재리뷰 1(sol medium): 01 고쳐짐. 02 · 03은 일부 남음(높음 2). 가짜 서버(apps/web/test/outputsServer.ts)만 실제 702와 맞춘다 — 화면 코드는 필요할 때만.
## [TP2703b-02] 남은 것 — outputsServer.ts:163
- 실제 basis.ts:118: 같은 사본(snapshot)을 가리키는 '볼 수 있는' 완료 문서 중 가장 최근 docId(없으면 null). 가짜는 요청 문서가 보이면 그 id, 숨겨지면 넣은 순서 첫 후보 → 사본 연결 + 최신순으로 고르기.
- 실제 basis.ts:160: 작업본은 '열린 버전에 연결된' 결재 문서의 열람 판정. 가짜는 첫 번째 결재 중 사본으로 판정 → 열린 버전 연결로.
- 시험: 같은 사본 완료 문서 2개(최근 것 숨김 · 이전 것 보임 / 둘 다 보임) docId 선택, 결재 중 사본이 여럿일 때 열린 버전 연결 문서로 판정.
## [TP2703b-03] 남은 것 — outputsServer.ts:236
- 실제 outputs.service.ts:86: DDL 내려받기 본문에서 숫자형 snap → 400 VALIDATION_FORMAT, tables 2,000개 초과 → 400 VALIDATION_MALFORMED, 둘 다 권한 검사 전. 가짜에 같은 검사 + 시험(권한 없는 계정도 400이 먼저).
- 그 밖의 본문 검사도 outputs.service.ts의 순서를 한 번 더 대조해 빠진 것이 있으면 같이(새 기능 추가 아님).
시험: npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run apps/web/test/ddl-page.test.ts apps/web/test/ddl-units.test.ts apps/web/test/outputs-page.test.ts`. 커밋 메시지 기존 형식 + "수정 2 · opus medium · 재리뷰 1 남음 높음 2".
보고(worker_done): 커밋 · RED→GREEN · 명령별 통과/실패/건너뜀 수.
