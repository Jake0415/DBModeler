# T-P6-G6B8 수정 1 — 리뷰 1 높음 1(TP6G6B8-01 locale C에서 DB ~*가 그리스 대소문자를 못 접음) + 02(시험 제목 [F-1125])

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약(packages/db). 모델 claude-opus-5-5 · medium · **수정 1**.
- worktree t-p3-107, 브랜치 그대로 `Jake0415/t-p6-g6b8`(`git log --oneline -1`이 579ccbbb). DB 이름 기존 `Jake0415/t-p6-404`.
- 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b8-r1.md
- **DB 기준은 locale C**(infra/docker-compose.dev.yml:21 `--encoding=UTF8 --locale=C` · 백엔드 설계 §6.1). C에서 `~*`는 ASCII 밖 글자의 대소문자를 접지 않는다 — 작업자가 처음에 본 en_US.utf8 결과에 기대지 않는다.

## 할 것 — RED → GREEN
1. **TP6G6B8-01**(packages/db/src/judge-store.ts:272 wordRe 등): DB 쪽 단어 정규식을 로캘에 기대지 않게 — 글자마다 JS에서 대소문자 · 접기 변형을 모은 글자 묶음(예: `[οΟ][δΔ][οΟ][σςΣ]`)을 만들어 넣는다(ASCII는 지금처럼 둬도 되나 한 규칙으로 통일 권장). 특수문자 이스케이프 순서 · 공개 함수 모양 그대로. 시험: locale C DB에서 F-1125 결과 집합(가운데 · 끝 시그마, 큰 사전 · 작은 사전 두 경로)이 같은지 — 통합 시험 DB가 C인지 먼저 확인(`SHOW lc_ctype`)하고, 아니면 시험 안에서 C 비교를 보장하는 방법(예: `COLLATE "C"`로 같은 비교를 한 번 더)으로 RED를 보인다. 한글 · 영문 · 숫자 · 특수문자 기존 판정 회귀 없음(기존 judge 통합 시험 그대로 통과).
2. **TP6G6B8-02**: 단위 2건 · 통합 1건 시험 제목의 `F-1125`를 `[F-1125]` 형식으로(docs/impl/roles/_common.md §2-1).

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/db` · 통합 judge 그 파일 하나(5GB 이상) · 바꾼 줄 커버리지 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리 + 시험 DB의 lc_ctype 값. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · G6 보강.
