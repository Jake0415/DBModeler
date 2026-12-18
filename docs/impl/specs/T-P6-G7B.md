# T-P6-G7B G7 전 묶음(D-198) 공동 편집 — 영역 정리됨 알림(F-1837 · BH-model-035) · 중지 타입 저장 잠금(F-1176)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 공동 편집(apps/collab) + BE(apps/api) + FE(apps/web) + E2E(e2e). 난이도 L3 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-103. 먼저 `git checkout -B Jake0415/t-p6-g7b main`(`git log --oneline -1`이 65d793bb 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-103`(필요하면 -Reset -Seed -TestAccounts).
- **공용 패키지(packages/* — model-doc 포함) · 마이그레이션 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다**(지금 packages는 T-P6-G7A1이 쓰는 중). 공용 패키지를 꼭 바꿔야 하면 그 부분을 하기 전에 `orca orchestration ask`로 조정자에게 묻는다(다른 부분은 계속).
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md` 표, `docs/impl/decisions/D-194-p6-951-collab-area-state.md`(영역 정리 = collab 조회 전용, 열린 연결도 바로 따름), `docs/impl/followups.md`의 F-1837 · F-1176 행.

## 항목
### 1. F-1837 — 영역 정리됨 알림(높음 · BH-model-035)
- 지금: D-194로 영역이 사용 중지 · 삭제되면 collab이 그 문서를 조회 전용(readOnly)으로 바꾼다. 그러나 web은 왜 조회 전용이 됐는지 모른다 — BH-model-035(`docs/impl/trace/behaviors/model.json`)가 기대하는 ‘영역 정리됨’ 안내가 안 나온다. 402 E2E에 fixme가 남아 있다(`grep -rn "BH-model-035" e2e`).
- 고침: collab이 web에 보내는 상태 알림(`apps/collab/src/server.ts` · `doc-ctl.ts` blockReason)에 정리 이유 칸(예: `areaClosed: 'off' | 'deleted'`)을 더하고, web은 그 값으로 BH-model-035의 문구 · 표시를 낸다(목업 · 동작 목록 문구 그대로). 처음 접속 때와 열린 연결 중 바뀔 때 둘 다.
- 시험: collab 단위 · 통합(off · deleted · 되살리기 때 알림 칸) · web 단위 · 402 E2E fixme 해제(BH-model-035) RED → GREEN.
### 2. F-1176 — 중지 타입 저장 잠금(높음)
- 문제: 타입 사용 중지 · 옮기기와 모델 저장이 겹치면 중지된 타입이 저장될 수 있다.
- 고침: collab 저장(정착 `apps/collab/src/edit/settle.ts` 등)에서 types.rules를 공유 잠금(`FOR SHARE`)으로 읽고, 중지된 타입을 쓰는 변경은 거절한다(거절 코드 · 문구는 기존 타입 중지 거절과 같게). API의 사용 중지 · 옮기기는 같은 행에 배타 잠금 — 두 경로의 잠금 순서를 표로 보고(교착 없음 근거).
- 시험: collab 통합 — 동시성(사용 중지 트랜잭션 진행 중 저장 → 기다린 뒤 거절, 둘 다 통과하지 않음 · 교착 없음) · 중지 타입 저장 거절 RED → GREEN. 저장마다 잠금이 붙으므로 저장 지연(전후 시간)을 보고에 적는다.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 앱 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 바꾼 collab · API 관련 통합 파일 하나씩 · E2E는 BH-model-035 파일(402)만(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 항목별 표(원인 file:line · 고침 · 잠금 순서 · 시험 · 결과) · 프로토콜 변경(칸 이름 · 값).
