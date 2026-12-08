역할: contract
> **시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선** — G1에서 `trace:test` · `test:record`는 하지 않는다.
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, docs/impl/roles/be.md(BE 채우기 부분), .claude/skills/tdd-workflow/SKILL.md, followups F-590 · F-601 · F-608 · F-610 · F-635 · F-636 · F-638 행(docs/impl/followups.md)
작업: T-P2-CB1 계약 작은 작업 묶음 — 표준 맞추기 · 가져오기 이력 계약 칸 보강 + BE 채우기 + typecheck에 web 추가
난이도: L2
모델 · effort: claude-opus-5-5 · medium   회차: 처음
worktree: 새 `t-p2-cb1`(main 기준). 먼저 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Seed -TestAccounts`. db:up 금지 · npm install 금지(잠금 파일 안 바뀜).
**조정자 결정**: 작은 칸 보강이라 계약과 BE 채우기를 한 작업으로 한다(작업 수 줄이기). 아래 ‘쓰기 허용’의 apps/api 경로는 이 작업에 한해 허용한다. 화면 연결(504 [실행 취소] · 505w 미등록 단어 · 406r 가져오기 취소 단추 · 504 신청 문서 id)은 이 작업 병합 뒤 FE 작업(조정자가 따로 만든다) 몫 — apps/web은 손대지 않는다.

## 할 일(항목마다 RED → GREEN)
1. **F-608 (높음)** `StdAlignResult.checkpointId: string | null` — 적용 성공 시 collab bulk가 남긴 ‘묶음 적용 직전(before_bulk)’ 시점 id를 담는다. 지금 collab bulk 응답 · 시점 저장에서 그 id를 얻을 수 있는지 먼저 확인하고(apps/collab · std-align.service.ts의 bulk 호출 경로), 얻을 수 없으면 null + 보고(어느 경로에 무엇이 필요한지). 계약 조각 · domain 형 · api-client 생성물 · 통합 시험(적용 뒤 checkpointId가 실제 시점 목록 API의 id와 같음).
2. **F-590 (높음)** 가져오기 이력 `ModelImportHistoryEntry`에 `ver`(이 가져오기가 반영된 모델 버전 id)와 `undoableHere: boolean`(현재 작업 버전에서 취소 가능 — 같은 버전 · 확정/결재 중 아님 · 이미 취소 안 됨 · 26 §8-1 규칙). apps/api/src/model-imports/model-imports-contract.ts · 서비스 채우기 · 통합 시험(다른 버전 · 확정본 · 취소된 이력에서 false).
3. **F-601 (중간)** rules `alignActions`(packages/rules/src/std-align.ts 78줄)가 속성 `reqDoc`을 보게 한다 — s=req이고 reqDoc 없는 속성의 wait_term 처리 판정을 사양(지시서 T-P2-503b · standardize 목업)대로 맞춘다. 판정 표 단위 시험.
4. **F-610 (중간)** `StdAlignRow.doc?: string` — 진행 중 용어 신청 문서 id(wait_term 행). BE가 채우고 통합 시험.
5. **F-636 (중간)** rules stdJudge(packages/rules/src/std-judge.ts 159줄) W-UNREG 행에도 `cand`(미등록 단어)를 채우고 domain `JUDGE_RULES_VER`를 3으로 올린다(packages/domain/src/std-align.ts 35줄 주석에 이유). 판정 저장소가 규칙 판이 바뀌면 다시 판정하는지 기존 시험으로 확인.
6. **F-635 (낮음)** 계약 `StdAlignImport` · 쿼리 `importId` 설명을 ‘model_imports(가져오기) id’로 고치고, 목업 standardize.html 121줄 ‘경고 n’ 칸(warnings 수)을 응답에 추가 · BE 채우기.
7. **F-638 (낮음)** 루트 `package.json` typecheck에 `apps/web`을 넣는다(`tsc -b`에 넣을 수 없으면 `&& tsc -p apps/web/tsconfig.json --noEmit`). 넣은 뒤 `npm run typecheck`가 main 기준 통과해야 한다 — 기존 web 형 오류가 나오면 고치지 말고 보고(조정자 판단).
- 생성물: `npm run api:check`로 openapi.json · packages/api-client/src/generated 갱신이 구현과 일치.

권한 영향: 권한표(PERMS) 변경 없음. 새 칸은 기존 조회 권한(std-align 조회 · 가져오기 이력 조회) 응답에만 붙는다 — 범위 밖 사용자에게 새 칸으로 다른 버전 · 신청 문서 정보가 새지 않는지(기존 403 · 404 시험 유지) 확인.

쓰기 허용: `packages/domain` · `packages/rules` · `packages/api-client` · `apps/api/src/std-align/**` · `apps/api/src/model-imports/**` · `apps/api/openapi/openapi.json` · `apps/api/test/**`(위 두 모듈 시험) · 루트 `package.json`의 scripts.typecheck 한 줄.
금지: apps/web · apps/collab · apps/worker · packages/model-doc · packages/db(마이그레이션 없음 — 필요하면 `orca orchestration ask`) · 목업 · package-lock.json · npm install · PERMS.

검사(G1 — 속도 규칙 6, 명령마다 통과 · 실패 · 건너뜀 수):
- `npm run typecheck`(web 포함 뒤) · `npm run lint` · `npm run api:check`
- `VITEST_MAX_FORKS=2 npx vitest run packages/domain packages/rules packages/api-client apps/api/test/std-align apps/api/test/model-imports`(경로는 실제 시험 위치로)
- `npm run test:integration` 중 std-align · model-imports 통합 파일만
- 바꾼 파일 줄 커버리지 80% · RED→GREEN 증거. **trace:test · test:record 하지 않음.** 시도는 3번 · 30분 안에서.
- 명령은 한 줄짜리 단순 명령만, 파일 수정은 Edit/Write 도구로(heredoc · node 스크립트로 파일 쓰기 금지).

보고(_common.md §3) → `worker_done`: 바꾼 파일 · 커밋 SHA · 명령마다 통과 · 실패 · 건너뜀 수 · TDD 증거 · 칸 표(칸 · 형 · 채우는 곳 · 근거 F) · F마다 닫음 / 남김(근거) · FE 작업이 이어받을 것(칸 이름 · 의미) · 스스로 정한 것.
