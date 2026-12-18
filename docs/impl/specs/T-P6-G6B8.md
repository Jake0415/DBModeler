# T-P6-G6B8 G6 전 보강 — F-1125 일괄 이름 비교의 그리스 끝 시그마 접기를 DB와 맞춤(D-197 · D-198)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 시험은 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약(packages/db). 난이도 L1 · 제품 작업(G6 전 보강, 작은 것 — 30분 ~ 1시간). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-107. 먼저 `git checkout -B Jake0415/t-p6-g6b8 main`(`git log --oneline -3`에 T-P6-G6B6 · B7 병합 db438415 포함). 그다음 이 worktree에서 `npm run build`(packages dist) — 알려진 환경 문제(F-1902: TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구해도 된다(보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p6-404`(기존 DB 이름 그대로, 필요하면 -Reset -Seed).
- **기준**: 후속 행 `grep -a "^| F-1125 " docs/impl/followups.md`, 원래 리뷰 지적 TP3114-01(`grep -an "TP3114-01" docs/impl/reviews/*.md`).

## 문제
`packages/db/src/judge-store.ts:264` `fold = s.toUpperCase().toLowerCase()`는 JS에서 그리스 `Σ`를 낱말 끝이면 `ς`, 아니면 `σ`로 내린다(문맥 따라 다름). 그래서 조각(부분 문자열)을 접을 때와 전체 이름을 접을 때 결과가 달라 `folded` 사전 조회(≈273 ~ 295)가 놓치거나, DB 쪽 대소문자 무시 비교(`~*` ≈336)와 다르게 묶일 수 있다.

## 할 것 — RED → GREEN
1. **RED(시험 먼저 커밋)**: packages/db 단위 시험 — 시험 이름에 `F-1125`. 끝 시그마가 든 단어(예: 사전 단어 `ΟΔΟΣ`/`οδος`/`οδοσ`, 이름 안 조각 위치 · 끝 위치 둘 다)가 그 접기 경로에서 같은 묶음으로 찾아지는지. 지금 코드에서 실패를 보인다.
2. **GREEN**: 접기를 글자 하나씩(문맥 없는) 규칙으로 — 예: `toUpperCase().toLowerCase()` 뒤 `ς` → `σ`로 바꾸거나 글자마다 접기. DB 쪽 비교(`~*` · 정규식)가 같은 단어를 같은 묶음으로 보는지 확인하고, 다르면 그쪽도 맞춘다(정규식 대체 글자 집합 등). 공개 함수 · 계약 모양은 바꾸지 않는다(더하기만).
3. **통합**: 사전 판정 통합 시험(`grep -ln "judge" apps/api/test/integration packages/db/test | head`)에 그리스 끝 시그마 한 건 — 이름 `F-1125 …`. 5GB 이상일 때 그 파일 하나만.

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/db`(바꾼 범위) · 통합 그 파일 하나 · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(RED 증거 · 시험 수 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 보강.
