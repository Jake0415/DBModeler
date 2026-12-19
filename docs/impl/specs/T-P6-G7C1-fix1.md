# T-P6-G7C1 수정 1 — 리뷰 1 높음 2(그룹 이름만 있는 도메인 행이 판정에서 막힘 · 반영본 다시 올리기가 '동일'이 아님)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 계약 담당(packages/rules) + BE(apps/api) + FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 1**. worktree t-p3-105, 브랜치 Jake0415/t-p6-g7c1(지금 HEAD 3562b88c에서 이어서 — 새로 checkout -B 하지 않는다). DB는 처음 회차대로(-Name Jake0415/t-p6-401b).
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7C1.md. 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7c1.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7c1.md.
- **packages/*는 packages/rules의 dict-batch.ts · dict-check.ts · dict-code.ts와 그 시험만 바꾼다**(계약 openapi · 생성물 · 잠금 파일 · 다른 공용 패키지는 바꾸지 않는다 — 필요하면 멈추고 ask). 목업 · docs/impl은 바꾸지 않는다. main에 T-P6-G7A2(packages/rules std-align)가 병합됐으니 필요하면 main을 병합해도 된다(충돌은 보고).

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7C1-01 높음** `packages/rules/src/dict-check.ts:428` — 활성 그룹만 있는 이름(분류 없음)으로 새 도메인을 올리면 판정이 dg로 만든 도메인명 앞부분에서 활성 분류만 찾아 ‘도메인분류가 없음’ 오류 → toRequestItems의 그룹 처리까지 못 감. 새 단위 시험은 변환 함수를 직접 불러 판정을 건너뜀.
   - 고침: 엑셀 판정과 결재 재검사가 같은 참조 판정 결과를 쓴다. 활성 분류가 없고 활성 그룹이 있으면 groupId만 저장, 둘 다 없으면 기존 오류 유지. 분류 · 그룹 동명이면 분류 우선(지금 규칙) — 판정 · 저장이 같은 이름 해석 함수를 쓰게(리뷰 03의 공용화는 이 범위에서 함께 해도 됨).
   - 시험(통합): 그룹만 있는 행 업로드 → 판정 통과 → 신청 · 승인 → domain group_id 저장 · class_id null.
2. **TP6G7C1-02 높음(이번 변경이 만든 회귀)** `apps/api/src/dict-batch/dict-batch-files.ts:367` — 분류와 그룹 이름이 다른 도메인(예: 도메인명 연결액N12,0, 분류 연결액, 그룹 연결수치)의 반영본을 그대로 다시 올려도 ‘동일’이 아님: 반영본 도메인그룹 칸에 상위 그룹 이름이 들어가고, 다시 올리기 판정은 그 칸으로 도메인명을 다시 계산함(docs/ux/07-dict-excel-roundtrip.md §E4 ‘반영본을 다시 올리면 모두 동일’).
   - 고침: 반영본 · 편집용 내보내기의 도메인그룹 칸에 연결된 분류 이름을 우선 기록하고, 그룹만 연결된 행에는 그룹 이름.
   - 시험(통합): 새 통합 시험에서 반영본을 내려받아 그대로 다시 올리면 모든 행 same(분류 ≠ 그룹 이름 사례 포함, 그룹만 연결 사례 포함).
- 중간 03(동명 분류 여러 그룹 — 판정 find · 변환 Map.set 차이) · 04(배포 전 반영 도메인 왕복 확인 ‘다름’ 호환) · 05(설명만 바꾼 행의 연결 비교 칸)는 고치지 않는다 → followups(03은 1번 공용화로 같이 풀리면 보고).

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 packages · apps 시험>` · 통합 dict-batch(5GB 이상) · E2E excel-import-p3.spec.ts(5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 적는다.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
