# T-P6-302b 수정 1 — 리뷰 1 높음 1(바꾼 파일 커버리지 80% 증거)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit).** **추적 태그 · 단언을 약하게 하지 않는다. 커버리지를 올리려고 src를 지우거나 제외 목록을 늘리지 않는다 — 시험을 더한다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 · docs 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다.**
> **통합은 파일 하나씩 여유 메모리 4GB 이상**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 미만이면 기다렸다 다시 확인, 시작 직전 값을 보고).

역할: 계약 담당(T-P6-302b 범위 그대로). 회차 **수정 1** · 모델 claude-opus-5-5 · medium.
- worktree t-p3-102, 브랜치 **Jake0415/t-p6-302b 그대로**(9775d76f 위). worktree DB는 이미 준비됨(필요하면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name 'Jake0415/t-p6-302b' -Seed`). 리뷰 전문 docs/impl/reviews/T-P6-302b-review.md, 지시서 T-P6-302b.md, 결정 D-188.

## 고칠 것(막는 실패)
1. **[TP6302b-01] 높음** — 이번 작업이 바꾼 src 파일마다 줄 커버리지 80% 이상을 **측정값으로** 보인다. 특히 `packages/rules/src/judge-sig.ts`(보고 70.8%)와 `packages/db`의 `readTermSigSources` 파일(측정값 없음).
   - 단위: `VITEST_MAX_FORKS=2 npx vitest run packages/rules packages/model-doc packages/api-client --coverage --coverage.include=<바꾼 src 파일들>`(v8). 80% 미만 파일은 빠진 경로(분기)를 시험으로 더한다 — judge-sig는 sig 있음/없음 · sig.h 다름 경로 등.
   - DB: readTermSigSources는 통합 시험으로 측정(`--coverage` + 통합 설정, 파일 하나). 통합으로 커버리지를 잴 수 없으면 그 이유와 덮은 분기 목록을 보고.
   - 결과 표: 파일 · 줄 % · 분기 %.

## 고치지 않는 것(followups)
TP6302b-02(F-1864) · 03(F-1865 — 302c에서 함께) · 04(F-1866) — 손대지 않는다.

## 제출(G1 — 고친 범위)
`npm run typecheck` · `npm run lint` · 위 커버리지 명령(통과 · 실패 · 건너뜀) · 통합 한 파일 — 명령마다 시작 직전 메모리. 커밋 후 `worker_done`(커버리지 표 · 더한 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1 · 리뷰 1 높음 1.
