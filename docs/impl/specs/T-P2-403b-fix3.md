역할: collab
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/collab.md, 작업 지시서 docs/impl/specs/T-P2-403b.md, 수정 2 지시서 docs/impl/specs/T-P2-403b-fix2.md
작업: T-P2-403b 수정 3 — worktree t-p2-403b(브랜치 Jake0415/t-p2-403b, 마지막 853361e)에서 이어서. 아래 재리뷰 2(sol medium, 범위 9c823e7...853361e)의 새 지적 TP2403b-R2-01(높음 — 수정 2가 만든 회귀) 하나만 고친다.
모델 · effort: claude-opus-5-5 · high (수정 3 — 새 작업자)
## 조정자 판정
- 막는 실패: TP2403b-R2-01. 종료 대기(stopBatches)는 **이미 시작된 처리기**에만 적용하고, 본문 수신 단계의 요청은 종료 때 취소(소켓 닫기)해 처리기가 없으면 바로 정리가 진행되게 한다. 처리기가 실행 중이면 지금처럼 끝날 때까지 기다린다(08 고친 동작 유지).
- 실패하는 시험 먼저(RED: 본문 수신 중 연결만 있고 처리기 0개일 때 stopBatches가 돌아오지 않음) → 고침(GREEN). ‘고침’ 판정 항목(04 · 07 · 08 · R1-01)은 손대지 않는다.
- 참고: 지시서 T-P2-403b-fix2.md는 main에 있다(worktree에 없으면 main 체크아웃 D:/project/DBModeler/docs/impl/specs에서 읽는다).
- 수정은 5회까지 — 이번이 3회째. 다음 재리뷰는 이번에 고친 항목만 본다.
## 검사(수정 회차 — 고친 범위만)
- npm run typecheck(F-397 환경 오류는 구분) · npm run lint · VITEST_MAX_FORKS=2 npx vitest run apps/collab · npx vitest run -c vitest.integration.config.ts apps/collab/test/integration
- trace:test · test:record 금지. 커밋 메시지에 ‘수정 3 · opus high · TP2403b-R2-01’.
- 파일은 Write/Edit 도구로, 셸 명령은 cd · heredoc 없이 한 줄로.
보고: 고침/반론 · 바꾼 파일 · 명령별 통과/실패/건너뜀 · RED→GREEN 증거.

## 재리뷰 2 원문
치명 0 · 높음 1 · 중간 0 · 낮음 0

- **TP2403b-04 · 고침.** 취소 계산에서 편집 이력의 상한을 작업본 순번으로 제한한다. 추가 시험은 더 늦은 이력이 보여도 미리보기와 실행의 삭제 집합이 같은지 검사한다. `model-imports.service.ts:463`, `model-imports.collab.test.ts:441`
- **TP2403b-07 · 고침.** `commit`과 실행 `undo`는 행 잠금 뒤 stale이 발생하면 권한과 커밋 결과를 다시 확인해 기존 성공 응답을 반환한다. 두 추가 시험은 늦은 커밋 경합에서 성공 응답과 collab 재호출 방지를 검사한다. `model-imports.service.ts:290,519`, `model-imports.collab.test.ts:398,418`
- **TP2403b-08 · 고침.** 취소 신호 뒤에도 RPC 처리 완료를 기다린 다음 문서와 풀을 정리한다. 추가 시험은 두 번째 대기 주기가 지나도 처리 중이면 반환하지 않는지 검사한다. `server.ts:480`, `batch/shutdown.ts:13`, `batch-403b-fix2.test.ts:76`
- **TP2403b-R1-01 · 고침.** 빠른 재응답은 쓰기 문이 열린 뒤 문서 순번을 확인한다. 기한 초과나 종료 취소로 먼저 반환할 때는 문서를 무효화하지 않는다. 추가 시험은 반영 전 문서 보존과 문이 열린 뒤 뒤처진 문서의 무효화를 검사한다. `batch/run.ts:86–91`, `batch-403b-fix2.test.ts:49,64`

**[TP2403b-R2-01] 높음 · `apps/collab/src/server.ts:480`**

- **문제** — RPC 집계에 본문 수신 중인 연결도 포함된다. 묶음 취소 신호는 본문 수신을 끝내지 않으므로, 처리기가 하나도 실행 중이지 않아도 `stopBatches`가 대기하며 소켓 닫기와 저장 정리를 지연시킨다. 수정 전에는 두 번째 대기 기한이 지나면 소켓을 닫았다.
- **근거** — `T-P2-403b.md` 할 일 2의 정상 종료 기준과 `rpc/server.ts:94,108,113,132`의 집계·수신·처리·소켓 종료 순서.
- **제안** — 종료 대기는 시작된 처리기에 적용하고, 본문 수신 단계의 요청은 종료 시 취소한다.

`T-P2-403b-fix2.md`는 작업 트리에서 찾을 수 없어, 대화에 제공된 이전 지적과 조정자 결정을 기준으로 판정했다. 지정 diff와 추가 시험 코드를 읽었으며 시험은 실행하지 않았다.