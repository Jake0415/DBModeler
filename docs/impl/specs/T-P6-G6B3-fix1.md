# T-P6-G6B3 수정 1 — 리뷰 1 높음 2(TP6G6B3-01 · 02)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/collab) + FE(apps/web — ModelPage.tsx만, 조정자 허용 그대로). 모델 claude-opus-5-5 · medium · **수정 1**.
- worktree t-p3-103, 브랜치 그대로 `Jake0415/t-p6-g6b3`(`git log --oneline -1`이 c3e97820). DB 이름 기존 `Jake0415/t-p3-103`.
- 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b3-r1.md (01 · 02만 고친다. 03 · 04 중간은 고치지 않는다 — 조정자가 followups로).

## 할 것 — RED → GREEN(시험 먼저 커밋 → 실패 확인 → src)
1. **TP6G6B3-01**(ModelPage.tsx:870): focus가 없는 주소에서는 마지막 처리 키를 비운다. 같은 주소에 머무는 동안의 문서 갱신은 계속 건너뛴다. 시험: 같은 영역 ?focus=e-cust → focus 없는 주소 → 다른 엔터티 선택 → 다시 ?focus=e-cust(뒤로 가기)면 e-cust가 선택 · 가운데로(BH-model-009).
2. **TP6G6B3-02**(F-1148, collab server.ts:642): 원본 조회(REPEATABLE READ 스냅샷)가 세션을 읽은 **뒤** 로그아웃이 커밋되고 회수 알림이 적용보다 늦는 순서를 통합 시험(apps/collab/test/integration/p3-041.test.ts — 시험 이름에 F-1148)으로 고정한다. 그 순서에서 갱신이 반영되면 적용 직전 경계에서 세션 회수를 확인하도록(DB 재확인 또는 회수 세대 비교 — 기존 server.ts 576 ~ 645 흐름에 맞게) 고친다. 1시간 안에 안 되면 고치지 말고 남은 틈 · 필요한 변경 · 크기를 보고(③).

## 제출(G1 — 수정 회차: 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · 통합 p3-041(5GB 이상) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`(지적별 RED 증거 · 커밋 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
