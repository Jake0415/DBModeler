# T-P6-401b 수정 1 — 리뷰 1 높음 1(시험 worker 정리) + F-1822 남은 한 칸

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 저장소 export.js · generate.js(npm run api:export · api:generate)로만.** **시험 먼저 → RED 확인 → 고침(tdd-workflow) — src를 잠시 끄거나 되돌리지 않는다.** **추적 태그 · 단언을 약하게 하지 않는다. 다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> **통합 · E2E는 파일 하나씩 여유 메모리 4GB 이상, 전체는 5GB 이상**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 모자라면 돌리지 않고 기다렸다 다시 확인). 시험 층 규칙(CLAUDE.md 속도 규칙 6) 우선: G1에서 trace:test · test:record는 하지 않는다. `npm run typecheck`가 main 링크(옛 dist) 때문에 실패하면 worktree 밖 임시 tsconfig(paths → worktree src)로 검사하고 방법 · 결과를 보고한다.

역할: FE(T-P6-401b 범위 그대로). **목업 수정 금지.** 회차 **수정 1** · 모델 claude-opus-5-5 · medium.
- worktree t-p3-105, 브랜치 **Jake0415/t-p6-401b 그대로**(f264fe95 위). 리뷰 전문 docs/impl/reviews/T-P6-401b-review.md.

## 고칠 것 — RED → GREEN
1. **[TP6401b-01] 높음** e2e/behaviors/ops-status.spec.ts:273 — worker 종료 확인이 실패하면 임시 파일 삭제 · 환경 변수 복원을 건너뛰고, DB 복원 훅 뒤 살아 있는 worker가 다시 접속해 다음 시험에 영향. **worker를 만든 즉시 추적하고 scenario-db.ts `beforeRestore`에서 종료 확인**(TP4008-R2a 방식), 임시 파일 삭제 · 환경 변수 복원은 `finally`. 시험: 종료 확인을 실패하게 만든 경우에도 정리 · 복원이 일어남을 보이는 방법(단위 · 시험 도우미 수준)을 보고.
2. (회차 셈 아님) **[TP6401b-03]** ops-status.spec.ts:36 `repoFreeBytes: 1.2 * TB` 소수 → 기존 `bytes()` 적용(F-1822 남은 칸).

## 고치지 않는 것
TP6401b-02(F-1853) · 04(F-1854) · F-1835 — 손대지 않는다. 개발 슈퍼유저 기본 비밀번호는 그대로(조정자 판정).

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · `npx playwright test e2e/behaviors/ops-status.spec.ts`(시작 직전 5GB 이상) — 명령마다 통과 · 실패 · 건너뜀. 커밋 후 `worker_done`. 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 1.
