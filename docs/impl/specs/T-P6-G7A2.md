# T-P6-G7A2 G7 전 묶음(D-198) 계약 2 — 표준 맞춤 항목 entityId(F-1212) · ERD 인쇄 토큰을 fragment로(F-1054)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/*) + BE(apps/api · apps/worker) + FE(apps/web). 난이도 L3 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-104. 먼저 `git checkout -B Jake0415/t-p6-g7a2 main`(`git log --oneline -1`이 8968f26f 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-104`(필요하면 `-Reset`).
- **이 작업만 packages/*를 바꾼다**(G7B의 model-doc 더하기 커밋은 따로 병합 대기 — packages/model-doc은 건드리지 않는다). 계약은 더하기 위주(기존 칸 의미를 바꾸지 않는다). 생성물은 `npm run api:export` · `npm run api:generate`로만. 목업 · docs/impl은 바꾸지 않는다.
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md` 표(F-1212 · F-1054 행), `docs/impl/decisions/D-098*.md`, `docs/impl/followups.md`의 F-1212 · F-1207 · F-1054 행. 처리 시점 'G7 전'.

## 항목
### 1. F-1212 — 표준 맞춤(용어 자동분석) 항목에 entityId(높음)
- 문제: 서로 다른 엔터티에 같은 속성 ID가 있으면, 용어 자동분석 · 재검토가 속성 ID만으로 대상을 찾아 먼저 찾은 엔터티의 속성이 바뀔 수 있다(F-1207과 같은 원인).
- 관련 위치: `packages/api-client/contract/fragments/std-align.openapi.json`(StdAlignPick 등) · `packages/domain/src/std-align.ts` · `packages/rules/src/std-align.ts` · `apps/api/src/std-align/*` · web의 표준 맞춤 화면(StdAlignPick를 쓰는 곳).
- 고침: StdAlignPick · 재검토 항목에 `entityId`를 더한다(계약 칸 추가 — 응답은 늘 채움, 요청 쪽은 새 web이 늘 보냄). 서버 · rules · web이 대상을 (entityId, 속성 ID) 쌍으로 찾는다. 요청에 entityId가 없으면(옛 web) 속성 ID가 문서 안에서 하나일 때만 그대로 처리하고, 둘 이상이면 409/422로 거절(조용히 첫 번째를 고르지 않음 — 응답 코드 · 문구는 기존 오류 체계에 맞춰 고르고 보고).
- 시험: 계약(칸) · rules 단위(같은 속성 ID 두 엔터티 → 지정한 엔터티만 바뀜) · API 통합(entityId 없음 + 겹침 → 거절, 겹침 없음 → 그대로) · web 단위(요청에 entityId) RED → GREEN.
### 2. F-1054 — ERD 인쇄 토큰 rt를 쿼리 → fragment로(높음 · 보안: 토큰 노출)
- 문제: worker가 여는 인쇄 주소 `/print/erd/:exportId?rt=<토큰>`과 화면이 부르는 `GET /api/v1/exports/{exportId}/render-input?rt=<토큰>`에 토큰이 쿼리로 실려 nginx 접근 로그(요청 줄) · Referer에 남는다(`apps/worker/src/outputs/erd-render.ts:4-36` 주석 · erdUrl).
- 고침(D-098):
  - worker erdUrl → `/print/erd/:exportId#rt=<토큰>`(fragment는 서버로 가지 않음).
  - 인쇄 화면은 `location.hash`에서 rt를 읽고, 읽은 뒤 `history.replaceState`로 주소에서 지운다.
  - render-input은 토큰을 **요청 헤더**로 받는다(헤더 이름은 기존 헤더 이름 규칙에 맞춰 정하고 계약에 적음). 쿼리 rt는 더 받지 않는다(worker · web · api는 함께 배포 — 받으면 400, 이유를 보고). 계약 설명을 바꾼다.
  - 인쇄 화면 응답에 `Referrer-Policy: no-referrer`(또는 화면 meta)로 Referer 노출을 막는다 — nginx 설정을 바꿔야 하면 infra 파일 변경을 보고에 적는다.
- 확인: 인쇄 화면의 초기 리소스 요청(문서 · JS · render-input)에 토큰이 쿼리 · Referer로 실리지 않음 — E2E(또는 Playwright 요청 가로채기)로 단언. 기존 ERD 인쇄(PDF · PNG 내보내기) E2E가 그대로 통과.
- 시험: worker 단위(erdUrl fragment) · API 통합(헤더 토큰 200 · 쿼리 토큰 400 · 토큰 없음 · 만료 기존 대로) · web 단위(hash 읽고 지움, 헤더로 보냄) · E2E 하나(요청 URL · Referer에 rt 없음) RED → GREEN.

## 권한 영향
권한 id · 역할별 허용은 바뀌지 않는다(render-input은 세션 없는 토큰 경로 그대로). 표준 맞춤은 기존 권한 가드 그대로.

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 packages · apps 경로>`(release-bundle 제외) · `npm run test:integration`의 관련 파일(std-align · exports render-input — 파일 하나씩) · 맡은 E2E 파일만(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · 항목마다 RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. **G1에서 trace:test · test:record는 하지 않는다.** 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 처음’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
