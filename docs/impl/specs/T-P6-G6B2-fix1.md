# T-P6-G6B2 수정 1 — 리뷰 1 높음 1(TP6G6B2-01 F-783 PH-R04) + 02(F-987 tmod 건수 단언)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web) + E2E(e2e). 모델 claude-opus-5-5 · medium · **수정 1**.
- worktree t-p3-102, 브랜치 그대로 `Jake0415/t-p6-g6b2`(`git log --oneline -1`이 1d4fc5e5). DB 이름 기존 `Jake0415/t-p3-102`.
- 리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/review-g6b2-r1.md

## 할 것 — RED → GREEN
1. **TP6G6B2-01**(F-783 PH-R04, apps/web/src/pages/model/panel/AttrTab.tsx:553): 숫자형 컬럼 기본값 검증 실패 때 토스트 + 기존 값 복원에 더해 **목업대로**(docs/ux/mockups/model.html ≈1097 · assets/app.js 해당 처리) 입력 칸 `#ag-def`에 aria-invalid="true"와 포커스를 돌려준다(목업이 그 뒤 언제 aria-invalid를 푸는지도 목업 그대로). 시험: e2e req-g6b16-b PH-R04(≈260)에 aria-invalid · 포커스 단언 추가 + web 단위 시험(이름에 F-783). 시험 먼저 커밋 → 실패 확인 → src.
2. **TP6G6B2-02**(F-987, e2e/behaviors/excel-import-p3.spec.ts:168): `tmod`(외부 모델러) 계정으로 5단계 결과 검토의 분류 건수 단언 — 기존 성공 경로를 tmod로 한 번 더 돌리거나 그 계정 사례 추가(시험 이름에 F-987). 시험만.

## 제출(G1 — 수정 회차)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바꾼 web 시험>` · E2E 바꾼 파일 하나씩(req-g6b16-b -g PH-R04 · excel-import-p3, 5GB 이상, `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 메모리. 커밋 후 `worker_done`(RED 증거 · 커밋 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 1.
