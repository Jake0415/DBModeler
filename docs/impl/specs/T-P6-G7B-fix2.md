# T-P6-G7B 수정 2 — 재리뷰 1 높음 2(기존 속성 도메인만 바꿔도 거절 · 되살린 영역 보류 프레임 자동 전송)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 공동 편집(apps/collab) + FE(apps/web). 모델 claude-opus-5-5 · medium · **수정 2**. worktree t-p3-103, 브랜치 Jake0415/t-p6-g7b(지금 HEAD 8a931e40에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7B.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7B-fix1.md. 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7brr1.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7b-fix1.md
- **공용 패키지 · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다.**

## 막는 지적(고친다 — 지적마다 RED 시험 먼저)
1. **TP6G7B-RR1-01 높음(수정 1 회귀)** `apps/collab/src/type-guard.ts:81` — type 또는 dom 한 칸만 바뀌어도 두 칸을 모두 새 사용으로 판정해, D-110대로 옛 축약명이 남은 기존 속성에서 도메인만 지워도 CONFLICT_STATE로 거절된다.
   - 고침: **기존 속성은 바뀐 칸만** 검사(type만 바뀌면 type, dom만 바뀌면 dom), 새로 만들거나 되살린 속성은 두 칸 모두 검사.
   - 시험: 옛 중지 축약명이 남은 기존 속성에서 도메인만 지우기 · 바꾸기 → 허용. 같은 속성에서 type을 다른 중지 타입으로 → 거절. 새 속성 · 되살림 → 두 칸 검사.
2. **TP6G7B-RR1-03 높음(04 미해결)** `apps/web/src/pages/model/collab/session.ts:896` — 미확인 편집이 있는 탭에서 영역을 되살리면 첫 readOnly:false가 잠금을 풀고 saveFailed로 송신을 막지만, 이후 버전 상태 알림이 다시 오면 saveFailed가 풀려 pump()가 사용자의 [다시 시도] 없이 보류 프레임을 보낸다.
   - 고침: 영역 복구로 보관한 편집에는 일반 상태 알림과 **독립적인 송신 차단 표지**를 두고, 사용자가 [다시 시도]할 때만 푼다.
   - 시험: 되살린 뒤 쓰기 허용 알림이 두 번(이상) 와도 보류 프레임이 전송되지 않음, [다시 시도] 뒤 전송.
- RR1-02(옛 collab 혼합 배포)는 고치지 않는다 — 조정자 판정: 한 릴리스 묶음(compose)으로 함께 올라가 혼합 배포가 없음 → followups. RR1-04(중간)도 followups.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck`(web 단계가 main의 옛 dist 때문에 실패하면 수정 1처럼 확인하고 보고) · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run <바뀐 collab · web 시험>` · collab 통합 중 type-guard · 저장 관련 파일(하나씩, 5GB 이상) · E2E BH-model-035 파일(5GB 이상) · 바꾼 파일 커버리지 80% · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 2’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
