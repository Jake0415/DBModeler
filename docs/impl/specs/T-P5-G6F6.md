# T-P5-G6F6 DDL 가져오기 — 분류 · 속성 표준 상태 · FK 깊이별 배치를 목업대로(BH-import-021 · D-178)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다.**
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: 공동 편집(docs/impl/roles/collab.md) — packages/model-doc · apps/collab(필요하면 apps/api 가져오기 경로). **공용 패키지를 건드리는 작업은 이것 하나만 돈다.**
- worktree t-p3-107. 먼저 `git checkout -B Jake0415/t-p5-g6f6 Jake0415/t-p5-g6f2`(G6F2 e87a74de — BH-import-021 화면 단언 포함, `git log --oneline -3`로 확인). 그다음 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Reset -Seed -TestAccounts`(이 worktree의 배정 이름으로).
- 모델 claude-opus-5-5 · medium · 회차 처음. 난이도 L2.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다.
- 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.
- 동시에 도는 작업: G6F4(apps/web, t-p3-105) · 952 수정 2(e2e fixtures · scripts, t-p3-106). 남의 범위 파일은 건드리지 않는다.
> 시험 층 규칙(CLAUDE.md 속도 규칙 6)이 우선: G1에서 trace:test · test:record는 하지 않는다.

먼저 읽기: docs/impl/decisions/D-178-p5-import-build-mockup.md, 목업 docs/ux/mockups/import.html 155 · 253 · 280 · 290 · 305 ~ 307줄, packages/model-doc의 import-build(addEntity · autoPos), G6F2 보고(재현 — p5-104-import-ddl.spec.ts:670 · 680 분류 글자 빈 값).

## 만들 것
1. 가져오기가 만든 엔터티에 **분류 cls**(_M → M · _D → A · _R → R · 그 밖 K — 목업 155줄)를 쓴다. 기존 엔터티 갱신 때는 이미 cls가 있으면 두고 없을 때만(목업 280줄 `if (!e.c)`).
2. 가져온 속성에 **표준 상태 s**(사전 용어면 표준 · 분해되면 조합 가능 · 아니면 미등록 — 목업 253줄 stdOf). 서버 판정 규칙(packages/rules stdJudge 등 기존 판정)을 그대로 써서 화면 · worker 재판정과 같은 값이 되게 한다. 판정에 사전이 필요하면 가져오기 경로에서 어떻게 얻는지 보고.
3. **배치**: 새로 만든 엔터티를 FK 깊이별 줄로(깊이 L의 k번째: x = 60 + (k−1)·380, y = (기존 엔터티가 있으면 그 맨 아래 + 40, 없으면 60) + L·300, px = 60 + (k−1)·400, py = y — 목업 305 ~ 307줄). √n열 autoPos는 가져오기에서 쓰지 않는다.
4. e2e/behaviors/p5-104-import-ddl.spec.ts:670 [BH-import-021] 단언 중 ‘3개 한 줄 3열’을 목업 배치 공식(시험 자료의 FK 깊이)으로 바꾼다 — 근거(목업 줄)를 주석으로. 다른 단언은 약하게 하지 않는다.

## 범위(쓰기 허용)
packages/model-doc · apps/collab · (필요하면) apps/api 가져오기 경로 · 각 test · e2e/behaviors/p5-104-import-ddl.spec.ts. 금지: apps/web · 목업 · docs/* · package.json 의존성 추가 · main 병합/push.

## 제출(G1)
npm run typecheck · npm run lint · 바뀐 패키지 · 앱의 vitest(`VITEST_MAX_FORKS=2 npx vitest run <경로>`) · 관련 통합 시험(파일 지정) · `npx playwright test e2e/behaviors/p5-104-import-ddl.spec.ts --workers=1` · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 수. RED → GREEN 증거. 끝나면 커밋하고 `worker_done`(항목별 구현 파일:줄 · 시험 수 · 남은 것 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
