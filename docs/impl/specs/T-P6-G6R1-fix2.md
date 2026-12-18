# T-P6-G6R1 수정 2 — 재리뷰 1 높음 2(TP6G6R1-RR1-01 GET 기준을 지금 문서와 대조 없이 보류 해제 · RR1-02 조회 실패 · 화면 닫힘에도 POST)

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: FE(apps/web). 제품 작업 · 모델 claude-opus-5-5 · medium · **수정 2**. worktree t-p3-101 · 브랜치 Jake0415/t-p6-g6r1(e3f9a9ee 위에 이어서).
- 기준: 재리뷰 1 결과 `C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g6r1rr1.txt` · D-183 §6 결정 3 · 목업 model.html 2924.

## 할 것 (각각 RED → GREEN 단위 시험, 이름에 ID)
1. **TP6G6R1-RR1-01** `apps/web/src/pages/model/phys/usePhysSync.ts:165` — GET으로 받은 기준이 **응답 시점의 지금 문서와 일치할 때만** 보류를 푼다(기준 본문 · 해시 대조 — autoTake(:194)가 쓰는 같은 해시 규칙). 다르면 공동 편집 문서가 그 기준(pm)과 변경을 받을 때까지 보류 유지. 시험: 기준이 다른 GET 응답 → 보류 유지 · 편집 막힘, 이어서 pm 도착 → 풀림.
2. **TP6G6R1-RR1-02** `usePhysSync.ts:163` — GET이 명시적으로 `null`(기준 없음)이고 같은 화면 · 같은 계정에서 편집 가능할 때만 POST(expectHash null). `undefined`(조회 오류 · 기한 초과 · 화면 종료 · 계정 변경)면 POST 하지 않고 보류 + [다시 불러오기] 유지(D-183 결정 3), 화면이 닫히거나 계정이 바뀌면 재시도 종료(starting.current 정리). 시험: GET 실패만 → POST 없음 · 보류 유지 / GET 도중 화면 닫음 → POST 없음. RR3-01 시험이 GET 실패만의 경우도 가르도록 보강(단언 약하게 하지 않음).
- 범위 밖 변경 금지. E2E 준비(basisReady)는 그대로.

## 제출(G1)
typecheck · lint · 바꾼 범위 vitest(그 시험 파일들) · E2E model-g6f01 · model-g6b03 하나씩(7GB 이상, e2e:db:reset --snapshot 뒤) · usePhysSync.ts 커버리지 80% — 명령마다 통과 · 실패 · 건너뜀 + 시작 직전 메모리. 커밋 후 worker_done(RED 증거 · 지시 위반 자진 보고). 커밋 메시지: 기존 형식 + opus-5-5 medium · 수정 2 · 재리뷰 1 높음 2.
