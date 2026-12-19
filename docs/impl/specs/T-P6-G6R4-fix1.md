# T-P6-G6R4 수정 1 — 남은 화면 누적 5파일(TP6G6R4-01)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).**
> **E2E는 파일 하나씩, 시작 직전 여유 메모리 7GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 유료 크레딧 명령(/usage-credits) 금지 · 임시 git worktree 만들기 금지 · main 체크아웃 · neodb_gate DB · main 포트의 서버를 건드리지 않는다.

역할: E2E(e2e). 제품 작업 · 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-103, 브랜치 Jake0415/t-p6-g6r4(05d54948 위에 이어서). worktree-env는 `-Name 'Jake0415/t-p3-103'`로.
- 지시서 `docs/impl/specs/T-P6-G6R4.md` §C · 리뷰 `docs/impl/reviews/T-P6-G6R4-review.md` 리뷰 1.

## 고칠 것 — TP6G6R4-01(높음)
- 시험마다 새로 연 컨텍스트가 파일의 afterAll까지 쌓이는 패턴이 아직 남아 있다: `e2e/behaviors/p4-109-approvals.spec.ts:32` · `p4-g6s5-confirm` · `p4-g6s6-notify-cand` · `p5-408-w2-screens` · `p6-g7a1-dict-signal`. `p4-307-expiry.spec.ts:88`은 시험에서 연 컨텍스트를 닫는 경로가 없다.
- 05d54948과 같은 방식(시험이 소유한 것만 afterEach에서 닫음, 다음 시험에 넘기는 화면은 keep())으로 고친다. 이번에 고치는 곳은 **생성 직후 정리 대상에 등록**한다(로그인 · 화면 확인 실패 시에도 닫히게).
- `rg -n "newContext|openAs\(" e2e` 로 한 번 더 훑어 같은 누적이 남은 파일이 없는지 확인하고 목록을 보고한다(beforeAll에서 준비한 공용 화면 배열은 해당 없음 — 이유와 함께).
- 중간 02 · 03은 followups(F-1967 · F-1968)로 넘겼다 — 이번에 고치지 않는다.

## 제출(G1)
`npm run typecheck` · `npx tsc -p e2e/tsconfig.json --noEmit` · `npm run lint` · 바꾼 e2e 파일 하나씩(`npm run e2e:db:reset -- --snapshot` 뒤, 시작 메모리 기록) — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`: 파일별 표(고친 줄 · 시험 결과) · 훑기 결과 · 지시 위반 자진 보고. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 1.
