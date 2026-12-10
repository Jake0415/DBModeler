역할: fe (통합 수정 — D-099 범위 예외: apps/api/test/openapi.test.ts 기대 목록 갱신 포함)
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/fe.md, 결정 docs/impl/decisions/D-099-p3-50x-merge-order.md, 계약 packages/domain/src/outputs.ts(ErdRenderInput · ErdRenderModel — 502 브랜치)
작업: T-P3-503 통합 수정 — 501 · 502 · 503을 main에 합친 병합 점검(G4)이 실패했다. 503 브랜치에 502를 합치고 생긴 실패를 고친다.
난이도: L2   모델 · effort: claude-opus-5-5 · medium   회차: 통합(회차 세지 않음, D-099)
worktree: t-p3-503(같은 브랜치, 끝 커밋 1d1ef7be에 이어서). **db:up · npm install 금지. docker 컨테이너 재시작 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크를 바꾸지 않는다**(임시 설정은 이 worktree 안에서만, 끝나면 지우고 보고).
> **명령은 한 줄짜리 단순 명령만. heredoc(cat <<EOF) 금지 · 긴 && 묶음 금지. 파일 수정은 Edit/Write 도구로.** 다른 worktree의 DB 접속을 끊지 않는다. `/usage-credits` 등 유료 명령을 쓰지 않는다. 메모리가 빠듯하니 vitest는 `VITEST_MAX_FORKS=2`.

## 할 일
1. `git merge Jake0415/t-p3-502`(--no-ff). 충돌이 나면 두 쪽 의도를 모두 살려 푼다.
2. **tsc TS2430** `apps/web/src/pages/print-erd/erdPrint.ts:15`
   - 오류: `PrintErdInput extends ErdRenderInput`인데 503의 `model`(LiveItems)에 502 ErdRenderModel의 필수 `extra`가 없다.
   - 고칠 것: 502 계약(@neodb/domain ErdRenderModel)을 기준으로 맞춘다. 계약(packages)은 바꾸지 않는다.
   - 렌더 입력 API 응답의 `model.extra`를 그대로 받아 그리도록 인쇄 화면의 타입 · 변환을 고친다.
   - 기존 인쇄 시험(503 수정 1 · 2)이 그대로 통과해야 한다.
3. **openapi.test 4건** `apps/api/test/openapi.test.ts`
   - 502가 더한 `GET /api/v1/exports/{id}/render-input` · operationId `exportsRenderInput` · x-perm `@public`을 기대 목록에 넣는다(operation 목록 · x-perm 표 · 라우트 수 74 → 75).
   - D-099 범위 예외로 이 시험 파일만 고친다. apps/api의 다른 파일은 건드리지 않는다.
- **알고 있는 실패(고치지 않음)**: `apps/api/test/approvals/approvals-contract.test.ts`의 ApprovalDetail `batch`. 501에 섞인 101 계약 몫이고, 103 구현이 들어오면 풀린다(D-099). 보고에 ‘알려진 실패 1’로 적는다.

## 검사(G1)
- typecheck(이 worktree 임시 설정 — 확인 · 삭제 · 보고. web · api · worker · outputs 모두)
- `npm run lint`
- `VITEST_MAX_FORKS=2 npx vitest run apps/web/test apps/api/test/openapi.test.ts` 중 인쇄 · 산출물 시험과 openapi.test
- 명령마다 통과 · 실패 · 건너뜀 수를 보고한다. **trace:test · test:record 금지.**

보고 → `worker_done`: 병합 결과(충돌 여부), 고친 곳, 명령별 수, 알려진 실패, 커밋 해시.
