# T-P6-G7C2 수정 2 — 재리뷰 1 높음 1(빈 바구니에서 시작한 반려 복원이 비운 뒤 다시 들어옴)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E. 모델 claude-opus-5-5 · medium · **수정 2**. worktree t-p3-106, 브랜치 Jake0415/t-p6-g7c2(지금 HEAD 0bbbcfff에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7C2.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7C2-fix1.md. 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7c2rr1.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7c2-fix1.md
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.**

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7C2-RR1-01 높음(02 미해결)** `apps/web/src/pages/dictionary/request/basketRestore.ts:93` — 빈 바구니에서 복원을 시작한 뒤 상세 응답을 기다리는 동안 사용자가 항목을 담았다가 마지막 줄을 빼면 반려 항목이 다시 들어온다(시작 시점에 비교할 행 키가 없어 중간 비우기를 못 알아챔).
   - 고침: 복원 시작 뒤의 바구니 바뀜(담기 · 빼기 · 비우기)을 **세대 번호 · 바뀜 표지**처럼 시작 상태와 상관없이 알아챌 수 있게 한다. 바뀌었으면 이번엔 넣지 않고 복원 표지 기록을 다음 화면 진입까지 미룬다(수정 1의 ‘다음 진입에 한 번 복원’ 규칙과 같게).
   - 시험: 빈 바구니에서 시작 → 상세 대기 중 담기 → 마지막 줄 빼기 → 상세 도착 → 반려 항목 안 들어옴, 다음 진입에서 한 번 복원. 기존 수정 1 시험 그대로 통과.
- RR1-02(중간 — 무관한 한 줄 빼기가 복원 전체 중단)는 고치지 않는다(followups).

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 web 시험>` · E2E `e2e/behaviors/std-import-g6b14-a.spec.ts`(5GB 이상, snapshot 리셋 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 2’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
