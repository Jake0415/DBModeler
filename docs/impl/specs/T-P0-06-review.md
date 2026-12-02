역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md, AGENTS.md(심각도 · 지적 형식)
작업: T-P0-06 리뷰 — worktree 안쪽 node_modules 공유(환경)
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 처음
기준 문서: 지시서 docs/impl/specs/T-P0-06.md · CLAUDE.md ‘개발 명령’ · docs/impl/03-test-plan.md §5 · docs/impl/roles/coordinator.md §6(worktree 삭제 = `orca worktree rm --run-hooks` → 아카이브 후크 `worktree-env.ps1 -Drop`)
검토 대상: worktree t-p0-06(브랜치 Jake0415/t-p0-06) · 범위 92e761f..00ba147
바뀐 파일: scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md
명령: `git diff 92e761f..00ba147 -- scripts/worktree-env.ps1 docs/arch/02-dev-setup.md`
추적 ID: 없음 — 환경 작업

중점(데이터 손실 방지가 핵심):
1. **-Drop이 접합을 지울 때 대상(main 체크아웃의 node_modules)을 절대 지우지 않는가** — `[IO.Directory]::Delete(path, $false)` 비재귀 · 재분석 지점(Junction)인지 확인한 뒤에만 지우는가 · 실제 폴더 · 다른 대상 접합은 건드리지 않는가. -Drop이 다른 처리(브랜치 확인 · Docker · DB)보다 먼저 접합을 떼어 내는가, 중간 실패 때도 접합이 남지 않는가.
2. main 체크아웃에서 실행되면 아무것도 만들지 않는가(기존 판정 유지). worktree 판정이 틀려 main에 접합을 만들거나 지우는 경로가 없는가.
3. 접합 만들기: main의 `apps/*/node_modules` · `packages/*/node_modules`만 · worktree에 그 워크스페이스가 있을 때만 · 멱등(같은 대상 = 그대로) · 경로에 공백 · 한글이 있어도 안전한가.
4. 기존 동작(DB 배정 · .env · 마이그레이션 · -Seed · -TestAccounts · -Reset · -Prune) 회귀가 없는가. 새 스위치 -ModulesOnly 동작.
5. 구현자 보고(조정자 확인): 임시 저장소로 -Drop 직접 확인(접합 해제 2 · main 쪽 파일 보존 · 분리된 HEAD에서도 해제 뒤 중단) · build exit 0 · npm test 67 통과. PowerShell 시험 틀 없음 → 직접 확인으로 대신.

금지: 파일 수정 · 커밋 · **worktree-env.ps1 실행 금지**(DB · 접합을 바꿈). 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 지적마다 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. outcome: 막는 실패(치명 · 높음) 0이면 succeeded. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
