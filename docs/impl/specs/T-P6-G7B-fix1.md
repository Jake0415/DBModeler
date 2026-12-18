# T-P6-G7B 수정 1 — 리뷰 1 높음 4(타입 잠금 교착 · dom 칸 · 시점 되돌리기 · 되살린 영역 잠김)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 공동 편집(apps/collab) + BE(apps/api) + FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-103, 브랜치 Jake0415/t-p6-g7b(지금 HEAD cdb0ff64에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7B.md. **리뷰 전문(근거 · 고칠 방법): C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7b.txt** — 지적마다 먼저 읽는다.
- **packages/*는 이번 수정에서 바꾸지 않는다**(앞의 model-doc 더하기 2커밋은 그대로). 목업 · 잠금 파일 · docs/impl도.

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7B-01** `apps/collab/src/store.ts:265` — collab은 시스템 행 FOR SHARE → types.rules 공유 잠금, API 매핑 수정(`catalog.service.ts:210 · 566`)은 types.rules 배타 → 시스템 행 FOR NO KEY UPDATE — 역순이라 교착. 잠금 순서를 한 방향으로 맞춘다(예: collab이 시스템 행보다 types.rules 잠금을 먼저 잡거나, 매핑 수정이 시스템 행을 먼저). types.rules 자문 잠금을 잡는 **모든 API 경로**(사용 중지 · 옮기기 · 매핑 수정 · 그 밖)를 찾아 잠금 순서 표를 다시 만들고 보고한다. 시험: 매핑 수정 ‖ 저장 동시성(교착 없음, `pg_blocking_pids`로 실제 대기 확인 — 고정 시간 대기 말고).
2. **TP6G7B-02** `apps/collab/src/type-guard.ts:27` — API usedAnywhere(`apps/api/src/types/types.sql.ts:128`)는 속성의 `type`과 `dom` 둘 다 타입 사용으로 보는데 collab은 `type`만 모은다. `dom`에 중지 타입 축약명이 들어간 새 속성 · dom만 바꾸는 편집도 잡는다(API 판정과 같은 규칙). 시험: dom만으로 중지 타입 쓰기 → 거절.
3. **TP6G7B-03** `apps/collab/src/batch/tx.ts:184` · `batch/kinds/checkpoint-restore.ts:158` — 시점 되돌리기(checkpointApply)가 중지 타입을 다시 넣고, 묶음 트랜잭션이 Store.saveBatch를 거치지 않아 검사 · 잠금을 건너뛴다. 묶음 쓰기 경로(시점 되돌리기 · 그 밖의 batch kinds)에도 같은 타입 검사 · 공유 잠금을 적용한다. 거절 때 사용자에게 보이는 결과(되돌리기 실패 문구 — 기존 묶음 실패 경로 · TYPE_CONFLICT_MSG.retired)를 보고. 시험: 이전 시점에만 남은 타입을 중지한 뒤 되돌리기 → 거절.
4. **TP6G7B-04** `apps/web/src/pages/model/collab/session.ts:870 · 438` — 영역 정리로 걸린 area-gone 잠금이, 되살리기 · 다시 사용 뒤 collab이 areaClosed 없이 readOnly:false를 보내도 풀리지 않아 새로 고침 전까지 편집 불가. 알려진 정리 이유가 사라지고 readOnly:false면 area-gone 잠금을 푼다(미확인 편집 복구 흐름은 기존대로). 같은 자리에서 TP6G7B-05(모르는 areaClosed 값도 잠금 — readOnly true + 'off'|'deleted'일 때만 정리로 처리)도 함께 고쳐도 된다. 시험: 정리 → 되살리기 → 같은 탭 편집 가능.
- 중간 05(위 4와 함께 고치면 좋음) · 06 · 07은 막는 실패가 아니다(followups). 06의 `pg_blocking_pids` 방식은 1번 시험에 쓰면 된다.

## 제출(수정 회차 G1)
`npm run typecheck` · `npm run lint` · 바꾼 경로 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 바꾼 collab · API 통합 파일 하나씩(5GB 이상) · E2E는 model-p3cov BH-model-035 사례(`--grep "BH-model-035"`) · 바꾼 파일 커버리지 80% · 지적마다 RED → GREEN 증거 — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: 지적별 표(원인 file:line · 고침 · 시험 · 결과) · 새 잠금 순서 표.
