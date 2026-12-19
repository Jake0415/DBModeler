# T-P6-G7C1 G7 전 묶음(D-198) 계약 3 — 엑셀 반영 도메인 그룹 · 분류 저장 · 무규격 코드 값 추가 막음(F-1205) · 엑셀 올리기 생성 타입 전환(F-987 남은 부분)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/rules) + BE(apps/api) + FE(apps/web). 난이도 L3 · 제품 작업. 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-105. 먼저 `git checkout -B Jake0415/t-p6-g7c1 main`(`git log --oneline -1`이 c88c3d28 이후). 그다음 `npm run build`(F-1902 TS2883이 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구 — 보고에 적음). DB: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-105`(필요하면 `-Reset`).
- **packages/*는 packages/rules의 dict-batch.ts · dict-code.ts와 그 시험만 바꾼다**(T-P6-G7A2가 같은 때 packages/rules std-align · 계약을 바꾸는 중 — 조정자 예외 허용: 파일이 겹치지 않음. 계약 openapi · 생성물 · 잠금 파일 · 다른 공용 패키지는 바꾸지 않는다. 바꿔야 하면 멈추고 ask). 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.
- 근거: `docs/impl/decisions/D-198-p6-g6-deferred-large.md`, `docs/impl/followups.md`의 F-1205 · F-987 행, `docs/impl/specs/T-P3-903-fix1.md:10`(TP3903-07 — 화면 쪽은 F-1184로 고침, 엑셀 쪽이 남음). 처리 시점 'G7 전'.

## 항목
### 1. F-1205 (a) — 엑셀 반영이 도메인 그룹 · 분류 연결을 저장하지 않음(높음)
- 지금: `apps/api/src/dict-batch/dict-batch.service.ts:1103` `toRequestItems()`의 도메인 쪽(1129-1134)이 dataType · length · scale만 싣고 도메인그룹 칸(`v.dg`)을 버린다. 반영 쪽은 이미 `groupId · classId`를 받는다(`packages/rules/src/dict-values.ts:23`, `apps/api/src/approvals/apply.sql.ts:53,64` REF_ID_FIELDS).
- 왕복 확인 `apps/api/src/dict-batch/dict-batch-verify.ts:57` `domainsNow()` 74줄은 연결이 비면 `parseDomName(d.name, abs)?.cls`(이름 앞부분)로 대신 견준다 → 엑셀로 반영한 도메인은 늘 이 길이고, 사람이 연결을 모두 지워도 '같음'.
- 고침: `toRequestItems`에서 dg 이름을 분류 이름이면 classId(+ 그 분류의 group_id), 그룹 이름이면 groupId로 바꿔 after에 싣는다(이름은 묶음 판정 ctx 또는 DB에서 찾는다 — 못 찾으면 기존 판정 오류 규칙을 따른다). 그다음 74줄의 이름 앞부분 대체를 없애 연결이 없으면 빈 값으로 견준다(옛 반영 행 호환이 꼭 필요하면 그 범위로만 좁히고 이유를 보고).
- 시험(통합 `apps/api/test/integration/dict-batch.test.ts`): ① 엑셀로 도메인 반영 → 승인 뒤 domain의 class_id · group_id가 dg대로 저장. ② 반영된 도메인의 연결을 모두 지운 뒤 왕복 확인 → '다름'. ③ 기존 사례(2363 · 1837 · 2158)는 그대로 통과.
### 2. F-1205 (b) — 기존 무규격 코드에 값만 더하는 엑셀 행이 통과(높음)
- 지금: `packages/rules/src/dict-batch.ts:594-599` `codeSelfErr()` — `metaSpec()`(560-569)이 도메인 · 자체 규격 · 길이가 모두 없으면 null을 돌려주고, `packages/rules/src/dict-code.ts:74` `if (spec)`가 검사를 모두 건너뛴다. 신청 직전 검사 `dict-batch.service.ts:1148` `codeListBlocks`도 같은 구멍.
- 고침: 규격이 없는(무규격) 기존 코드에 값을 더하는 행은 grp 칸 오류(막음)로 판정한다. 문구는 화면 쪽과 같게(`apps/web/src/pages/dict-grid/grid.ts:854` · `apps/web/src/pages/dictionary/request/codeForm.ts:200`). 신청 직전 검사도 같은 규칙.
- 시험: 단위 `packages/rules/test/dict-batch.test.ts`(무규격 코드 + 값 추가 → 막음, 규격 있는 기존 사례 그대로) · 통합 `dict-batch.test.ts`(무규격 코드 값 추가 행이 판정 · 신청 모두 막힘).
### 3. F-987 남은 부분 — `apps/web/src/pages/excel-import/types.ts` 손 타입을 생성 타입으로(높음)
- `packages/api-client/src/generated/types.gen.ts`의 같은 이름 생성 타입(DictBatch · DictBatchDetail · DictBatchDoc · DictBatchDocSub · DictBatchEdit · DictBatchFixResult · DictBatchFixes · DictBatchItem · DictBatchPage · DictBatchPlan · DictBatchRow · DictBatchRowPage · DictBatchSubmit · DictBatchSubmitResult · DictBatchThree · HeaderColumn)을 다시 내보낸다(이미 `DictBatchVerifyResult`가 198줄에서 그렇게 함). 이름이 다른 것: HeaderMapLite → HeaderMap · stale 인라인 → DictBatchStale · fixResult.skipped → DictBatchSkip · DictBatchFixSource → DictBatchFixes['source'].
- 다른 점: 손 타입 `state`는 화면 표시용 DictBatchStateLabel — 생성 DictBatchState로 바꾸고 표시 문구는 화면 쪽 대응표로 둔다. 생성 타입에만 있는 holdResult? · stale?는 받아들인다. 가져오는 곳(`apps/web/test/dictBatchServer.ts` · excel-import-review* · excel-import-submit* · p4-002b · p4-003 시험 · 화면 파일)을 맞춘다. 동작은 바꾸지 않는다(typecheck + 기존 web 시험 통과가 증거).

## 권한 영향
권한 id · 역할별 허용은 바뀌지 않는다. 엑셀 반영 · 신청은 기존 가드 그대로(BE 서비스 재검사 유지).

## 제출(G1)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 packages · apps 경로>`(release-bundle 제외) · `npm run test:integration`의 관련 파일(dict-batch — 파일 하나씩) · 맡은 E2E 파일만(5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% · 항목마다 RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. **G1에서 trace:test · test:record는 하지 않는다.** 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 처음’.
- 맡은 E2E: `e2e/behaviors/excel-import-p3.spec.ts`(433 왕복 확인 포함).
끝나면 worker_done(요약 · 커밋 · 명령 결과).
