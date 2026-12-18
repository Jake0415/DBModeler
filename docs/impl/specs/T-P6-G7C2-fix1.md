# T-P6-G7C2 수정 1 — 리뷰 1 높음 2(사업 종료와 교착 · 반려 복원이 새 입력을 덮어씀)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/api) + FE(apps/web) + E2E. 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-106, 브랜치 Jake0415/t-p6-g7c2(지금 HEAD 020fac84에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7C2.md. **리뷰 전문(근거 · 고칠 방법): C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7c2.txt** — 지적마다 먼저 읽는다.
- **packages/* · 마이그레이션 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.**

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7C2-01** `apps/api/src/dict-batch/dict-batch.service.ts:628` — 일괄 신청은 실행자 행 FOR SHARE → 선행 문서 FOR SHARE, 사업 종료(`apps/api/src/org/org.service.ts:197`)는 선행 문서 FOR UPDATE → 신청자 사용자 행 — 역순이라 교착(TP4102-02의 순서에 역순 추가). 결재 전이와 같은 IAM 공유 권고 잠금을 일괄 신청 트랜잭션의 `freshWriter` 앞에서 잡아 사업 종료와 순서를 맞춘다. 시험: 사업 종료 ‖ 일괄 신청 경합 통합(교착 없음 · `pg_blocking_pids`로 실제 대기 확인 — 기존 코드 dict-batch.test.ts:1515 방식).
2. **TP6G7C2-02** `apps/web/src/pages/dictionary/request/basketRestore.ts:126` — 반려 복원(비동기)이 늦게 끝나면, 그 사이 사용자가 같은 사전 항목에 새로 담은 값을 과거 반려 값으로 덮고(뒤 변경이 이기는 병합), 바구니를 비운 직후 반려 항목이 다시 들어온다. **제품 화면에서** 초기 복원과 바구니 비우기 · 편집 · 신청의 순서를 보장한다(예: 복원이 끝날 때까지 바구니 조작을 막고 표시하거나, 복원 병합이 복원 시작 뒤에 바뀐 칸 · 비운 바구니를 덮지 않게). 목업 · 동작 목록과 어긋나는 표시를 새로 만들지 않는다(필요하면 기존 진행 · 흐리게 패턴). 시험: 반려 상세 응답을 늦춘 화면 회귀 시험(단위 또는 E2E)에서 새로 입력한 값과 실제 신청 본문 · 비운 뒤 다시 들어오지 않음.
- 그러면 시험 도우미(`e2e/behaviors/std-import-g6b14-a.spec.ts` makeEntityTerm)의 복원 대기 우회가 필요 없어질 수 있다 — 필요 없으면 걷어내고 BH-061의 신청 항목 단언은 유지(TP6G7C2-05의 대상 조건 문제도 함께 사라짐).
- 중간 03 · 04 · 05는 막는 실패가 아니다(followups). 다만 03의 `pg_blocking_pids` 방식은 1번 시험에 쓰면 된다.

## 제출(수정 회차 G1)
`npm run typecheck` · `npm run lint` · 바꾼 경로 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · `apps/api/test/integration/dict-batch.test.ts` 등 바꾼 통합 파일 하나씩(5GB 이상) · E2E std-import-g6b14-a 파일(`npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · 지적마다 RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 지적별 표(원인 file:line · 고침 · 시험 · 결과) · 새 잠금 순서.
