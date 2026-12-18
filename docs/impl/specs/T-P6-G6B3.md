# T-P6-G6B3 G6 전 보강 — 열린 높음 후속 확인 · 처리(D-197)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: BE(apps/api · apps/collab · apps/worker) + E2E(e2e). 난이도 L2 · 제품 작업(G6 전 보강). 모델 claude-opus-5-5 · medium · 회차 처음.
- worktree t-p3-103. 먼저 `git checkout -B Jake0415/t-p6-g6b3 main`(`git log --oneline -1`이 D-197 커밋 이후인지). 그다음 이 worktree에서 `npm run build`(packages dist) — 알려진 환경 문제(F-1902: TS2883)가 나면 apps/*/node_modules/@neodb 접합을 시험 동안만 떼었다가 같은 대상으로 복구해도 된다(보고에 적음). DB가 필요하면 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/worktree-env.ps1 -Name Jake0415/t-p3-103`(기존 DB 이름 그대로, 필요하면 -Reset -Seed -TestAccounts).
- **기준**: 결정 D:/project/DBModeler/docs/impl/decisions/D-197-p6-g6-deferred-items.md, 점검표 D:/project/DBModeler/docs/impl/reviews/G6-P6-followup-audit.md(이 작업 항목 행), 후속 목록 docs/impl/followups.md의 각 F 행(`grep -a "^| F-XXX " docs/impl/followups.md`로 그 행만 읽는다 — 파일 전체를 읽지 않는다).
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다** — 필요하면 그 항목은 ③으로 보고.

## 항목
- F-1045 (높음 · G6(P3 끝) 전 — S-18 판정 E2E 실패 — 모델 · 표준 맞추기 흐름 차이 8개)
- F-1067 (높음 · 104 · 105 병합 G4 — excel-import-page.test 3건 실패(FormData undefined))
- F-1137 (높음 · P3 ⓪ 묶음 끝 — DDL 서명: 같은 속성 id가 두 엔터티에 있으면 기본값 섞임)
- F-1142 (높음 · P3 ⓪ 묶음 끝 — 참조 사본 갱신: 원본 읽기 ~ 적용 사이 틈 · 동시 갱신)
- F-1148 (높음 · [속도] · P3 ⓪ 묶음 끝 — 원본 읽는 틈에 로그아웃하면 갱신 반영 가능(치명 → 높음 하향))
- F-1160 (높음 · P3 ⓪ 묶음 끝 — 완전히 지우기: 409 뒤 문서 상태가 바뀌면 확인이 풀림)
- F-1173 (높음 · P3 ⓪ 묶음 끝 — 참조 갱신: 두 탭 동시 갱신 읽기 전용 · 앞 판 저장 · ?focus 무시)

## 할 것 — 항목마다 하나로 판정
① **이미 고쳐짐**: 지금 코드에서 그 문제가 없음을 file:line으로 보이고, 그 동작을 지키는 시험을 댄다(기존 시험 이름 · 파일:줄). 없으면 시험을 추가한다 — 시험 이름에 F-번호(예: `F-1142 …`). 추가한 시험은 통과해야 한다.
② **안 고쳐졌고 작음**(쓰기 범위 안 · 1시간 안): RED → GREEN(시험 먼저 커밋 → 실패 확인 → src 고침). 시험 이름에 F-번호.
③ **크거나 범위 밖**(공용 패키지 · 계약 · 목업 · 설계 변경 · 1시간 넘음): 고치지 않는다. 무엇이 남았는지 · 필요한 변경 · 예상 크기 · 위험을 보고한다.
- 후속 행의 설명이 지금 구조와 맞지 않으면(이미 다른 구조로 바뀜) ①로 근거를 대고 그 사실을 적는다.
- fixme · skip으로 꺼 둔 시험이 그 항목 때문이면 켜서 통과시킨다(①/②). 켤 수 없으면 ③.

## 제출(G1)
`npm run typecheck` · `npm run lint` · 바꾼 범위 vitest(`VITEST_MAX_FORKS=2 npx vitest run <바꾼 경로>`) · 통합 · E2E는 바꾼 · 추가한 파일만 하나씩(5GB 이상, E2E는 `npm run e2e:db:reset -- --snapshot` 뒤) · 바꾼 파일 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 `worker_done`: **항목별 표(F · 판정 ①②③ · 근거 file:line · 시험 이름 · 커밋)** · RED 증거 · ③ 항목 설명 · 지시 위반 자진 보고. 커밋 메시지: 기존 형식 + opus-5-5 medium · 처음 · G6 보강.
