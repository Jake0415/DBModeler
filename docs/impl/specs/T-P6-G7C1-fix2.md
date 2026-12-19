# T-P6-G7C1 수정 2 — 재리뷰 1 높음 1(TP6G7C1-RR1-01 수정 1 회귀: 그룹 대체가 공용 checkItem에 들어가 일반 도메인 신청도 분류 누락 검사를 건너뜀)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/rules) + BE(apps/api). 모델 claude-opus-5-5 · medium · **수정 2**. worktree t-p3-105, 브랜치 Jake0415/t-p6-g7c1(지금 HEAD 004df8b9에서 이어서 — 새로 checkout -B 하지 않는다). DB는 그대로(-Name Jake0415/t-p6-401b).
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7C1.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7C1-fix1.md. 재리뷰 1 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7c1rr1.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7c1-fix1.md.
- **packages/*는 packages/rules의 dict-check.ts · dict-batch.ts와 그 시험만 바꾼다**(계약 · 생성물 · 잠금 파일 · 다른 공용 패키지 · 목업 · docs/impl은 바꾸지 않는다). 수정 1에서 고친 동작(01 그룹만 있는 엑셀 행 통과 · groupId 저장, 02 반영본 다시 올리기 same, 03 판정 · 저장 같은 이름 해석)과 그 시험을 지킨다.

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7C1-RR1-01 높음(수정 1 회귀)** `packages/rules/src/dict-check.ts:445` — 활성 그룹 이름을 허용하는 분기가 공용 checkItem에 들어가, 엑셀 문맥 없이 부르는 일반 도메인 신청에서도 분류 누락 검사를 건너뜀(예: 활성 그룹 ‘식별’만 있을 때 식별N10이 수정 전엔 분류 누락 오류, 지금은 통과). 목업 기준(docs/ux/mockups/assets/app.js:1237): 일반 신청은 활성 분류나 함께 작성하는 분류가 있어야 한다.
   - 고침: 그룹 대체는 **엑셀 판정과 그 엑셀 묶음에서 나온 신청 · 반영 재검사에서만** 허용(명시적 옵션 · 문맥 플래그로 켬, 기본값은 꺼짐). 일반 신청은 기존 분류 검사 그대로.
   - 시험(rules 단위): 엑셀 문맥 없이 checkItem — 활성 그룹만 있는 이름 → 분류 누락 오류(수정 전 동작). 엑셀 문맥 → 통과. 통합: 엑셀 그룹만 행이 판정 · 신청 · 승인까지 통과(기존 시험 유지) · 일반 도메인 신청 API로 같은 이름 → 분류 누락 거절.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run packages/rules/test apps/api/test/dict-batch`(+ 바뀐 시험) · 통합 dict-batch와 일반 도메인 신청 관련 파일 하나(5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 적는다.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
