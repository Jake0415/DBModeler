# T-P4-G4FIX — main G4 vitest 실패 1건(collab-e2e-env serverEnv)

> **명령은 한 줄, heredoc 금지, 파일 수정은 Edit/Write(sed -i 금지).** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 합치지 않는다.** `/usage-credits` 금지. **`VITEST_MAX_FORKS=2`**.
> **시험 먼저 → RED 확인 → 고침**(tdd-workflow). **E2E는 파일 하나씩 `--workers=1`, 여유 메모리 5GB 이상일 때만.** E2E에서 DB 직접 insert 금지. 목업 수정 금지. 추적 태그 · 단언을 약하게 하지 않는다(D-094 §6).

역할: qa(시험 파일만 — 도구 작업, 수정 2회까지)
> 2026-12-07 시험 층 규칙(CLAUDE.md 속도 규칙 6 · _common.md)이 이 지시서보다 우선: G1에서 trace:test · test:record는 하지 않는다.
- worktree t-p3-110. 먼저 `git checkout -B Jake0415/t-p4-g4fix main`(main f61bce60 이후 — G6S1 ~ G6S9 병합 포함). worktree-env는 필요 없다(DB 시험 아님).
- 모델 claude-opus-5-5 · medium · 처음.
- 환경 주의: worktree의 apps/*/node_modules가 main으로 이어진 junction이면 그 안에 @neodb 링크를 만들지 않는다. 임시 junction은 worktree 쪽에만 만들고 끝나면 지운다.
- 유료 크레딧 명령(/usage-credits) 금지. sed -i 금지.

## 고칠 것
- main에서 scripts/test/collab-e2e-env.test.ts:125 ‘serverEnv > collab 값을 api · web 서버에 넘기고 ci:e2e 의 PGAPPNAME 은 그대로 더한다’가 실패한다. 원인: T-P4-G6S3(a02b01c1)이 scripts/playwright-reporters.mjs mockIdpServerEnv로 api 서버 env에 모의 IdP 값(NEODB_SECRETS_DIR · NEODB_SSO_* · NODE_EXTRA_CA_CERTS)을 더했는데 이 옛 시험은 api env를 collab 4개와 정확히 같음으로 단언한다.
- 시험을 새 동작에 맞춘다: 이 시험은 collab 값 전달만 보므로 collab 4개 키를 정확히 확인하고(키 선택 후 toEqual) OTHER 같은 무관 값이 넘어가지 않음을 단언한다. 모의 IdP 값 자체는 G6S3이 만든 scripts/test/playwright-server-env.test.ts가 덮는지 확인하고, 안 덮으면 그쪽에 단언 한 건 추가. 단언을 약하게 하지 않는다(D-094 §6).
- 제품 코드 · scripts/*.mjs는 바꾸지 않는다(시험만).

## 범위(쓰기 허용)
scripts/test/collab-e2e-env.test.ts · scripts/test/playwright-server-env.test.ts.

## 금지
apps/* · packages/* · scripts/*.mjs · infra/ · package.json · main 병합/push.

## 검사(G1)
- npm run typecheck · npm run lint · `VITEST_MAX_FORKS=2 npx vitest run scripts/test`(release-bundle 제외). 명령마다 통과 · 실패 · 건너뜀 수. RED는 이미 main에서 실패 중인 것이 증거.

## 보고 → worker_done
고친 내용 · 명령별 수 · 커밋 해시. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음.
