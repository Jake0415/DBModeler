# T-P6-G7E 수정 2(마지막 — 도구 · 운영 작업) — 재리뷰 1 높음: 거짓 성공 기록 · 마이그레이션 뒤 역할 맞춤 실패 시 서비스가 이미 떠 있음

> **명령은 한 줄, heredoc 금지(커밋 메시지는 `-m` 여러 번 — 빈 heredoc도 금지), 파일 수정은 Edit/Write만(sed -i · perl -pi · node -e · python · 스크립트로 쓰기 금지 — 한 줄 고침도 Edit). 생성물은 `npm run api:export` · `npm run api:generate`로만.** **RED 확인은 시험으로 — 시험을 먼저 커밋하고 그 상태에서 실패를 본 뒤 src를 고친다(src를 먼저 고치지 않는다 · 잠시 끄거나 되돌리지 않는다 · 임시 git worktree를 만들지 않는다).** **추적 태그 · 단언을 약하게 하지 않는다.** **다른 worktree의 DB 접속을 끊지 않는다. docker 재시작 금지. db:up · npm install 금지. main 체크아웃(D:/project/DBModeler)의 node_modules 링크 · packages dist를 바꾸지 않는다(main에서 tsc -b 금지). 다른 작업 브랜치를 건드리지 않는다. docs/impl은 조정자 범위 — 쓰지 않는다. 목업 수정 금지. 유료 크레딧 명령(/usage-credits) 금지. Codex 업데이트 안내는 받지 않는다. 로그는 worktree 안(무시되는 폴더)이나 스크래치에만 쓴다.**
> **통합 · E2E는 파일 하나씩, 시작 직전 여유 메모리 5GB 이상일 때만**(`powershell -NoProfile -c "[math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB,1)"` — 값을 보고). 5GB 미만이면 1분 기다렸다 다시 재고, 세 번 미만이면 그 파일은 건너뛰고 보고한다.

역할: 운영(infra · scripts · apps/worker ops). 모델 claude-opus-5-5 · medium · **수정 2(마지막)**. worktree t-p3-105, 브랜치 Jake0415/t-p6-g7e(지금 HEAD 324b2155에서 이어서 — 새로 checkout -B 하지 않는다). DB · 포트는 그대로.
- 지시서 D:/project/DBModeler/docs/impl/specs/T-P6-G7E.md · 수정 1 D:/project/DBModeler/docs/impl/specs/T-P6-G7E-fix1.md. 재리뷰 전문: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/g7err1.txt · 앞 회차 보고: C:/Users/ysh/AppData/Local/Temp/claude/63c92cb2586343cf/16ef9d25-43f3-47b5-aefd-dc51d55aae6d/scratchpad/report-g7e-fix1.md
- **공용 패키지(packages/*) · 목업 · 잠금 파일 · docs/impl은 바꾸지 않는다. 비밀 값은 화면 · 로그 · 커밋 · 보고에 쓰지 않는다.**

## 조정자 판정(범위 축소 — 도구 · 운영 작업 마지막 회차)
- **고친다**: RR1-03 전부 · RR1-01 중 ‘거짓 성공 기록’ 부분.
- **고치지 않는다(followups)**: RR1-01 중 ‘G7E 이전 판 설치를 새 판 역할 설정으로 올리기’(설치된 옛 산출물에는 운영 역할 설정이 없음 — 판 올리기 명령 자체가 아직 없어 별도 기능), RR1-02(TLS 준비 중 멈춘 설치 이어 하기), RR1-04(중간).

## 막는 지적(고친다 — RED 시험 먼저)
1. **TP6G7E-RR1-03 높음** `infra/neodb.sh:1018` — 전체 기동 · 준비 확인 뒤 두 번째 역할 맞춤이 실패하면 종료 1인데 서비스는 이미 요청을 받는다.
   - 고침: 순서를 **DB 기동 → 일회성 마이그레이션 → 역할 맞춤(필요한 것 모두) · 확인 → 그다음 api · web · worker · collab 기동**으로. install과 sync-roles가 같은 함수(roles_then_start)를 쓰면 둘 다 고쳐진다. 역할 맞춤 실패면 앱 서비스를 띄우지 않고 종료 1 + 안내.
2. **TP6G7E-RR1-01(일부) 높음** `infra/neodb.sh:1006 · 1029` — 설치 산출물에 운영 역할 설정이 없으면 역할이 적용되지 않은 채 완료(history)를 기록할 수 있다.
   - 고침: 완료를 기록하기 **전에** 운영 역할(neodb_ops_worker)이 로그인되고 `drizzle.__drizzle_migrations(id)`를 읽을 수 있는지 확인한다(비밀 값 출력 없이). 확인 실패면 완료를 기록하지 않고 종료 1 + ‘이 설치 판에는 운영 역할 설정이 없음 — 새 판으로 설치(또는 판 올리기 기능 이후)’ 같은 안내. 앱 서비스는 1번 규칙대로 띄우지 않는다.
- 시험: 기존 neodb.sh 시험 방식(스크립트 단위 · 가짜 docker)으로 ① 마이그레이션 뒤 역할 맞춤 실패 → 앱 서비스 기동 명령이 나가지 않음 · 종료 1 ② 역할 확인 실패 → history에 완료 없음 · 종료 1 ③ 정상 → 순서대로 기동 · 완료 기록.

## 제출(수정 회차 G1 — 실패했던 시험 + 고친 범위)
`npm run typecheck` · `npm run lint` · `VITEST_MAX_FORKS=2 npx vitest run scripts/test --exclude scripts/test/release-bundle.test.ts` · release-bundle 중 neodb.sh install · sync-roles 묶음(`-t` 필터) · RED → GREEN 증거(커밋 해시 · 실패 메시지). 명령마다 통과 · 실패 · 건너뜀 수를 보고에 적는다. 커밋 메시지: 이모지 + 범위 + 요약 + ‘opus-5-5 medium 수정 2’.
끝나면 worker_done(요약 · 커밋 · 명령 결과).
