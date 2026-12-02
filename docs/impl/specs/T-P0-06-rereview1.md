역할: reviewer
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/reviewer.md(§5 재리뷰), AGENTS.md
작업: T-P0-06 재리뷰 1 — 수정 1(R01 · R02) 확인
난이도: L2
모델 · effort: gpt-6.2-sol · medium (읽기 전용 터미널)   회차: 수정 1 재리뷰
기준 문서: 수정 지시서 docs/impl/specs/T-P0-06-fix1.md · 원래 지시서 docs/impl/specs/T-P0-06.md 할 일 2a · docs/impl/roles/coordinator.md §6
검토 대상: worktree t-p0-06(브랜치 Jake0415/t-p0-06) · 범위 00ba147..f1ed66b(직전 검토 SHA 00ba147)
바뀐 파일: scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md
명령: `git diff 00ba147..f1ed66b -- scripts/worktree-env.ps1 docs/arch/02-dev-setup.md`
추적 ID: 없음 — 환경 작업

앞 회차 지적:
- [T-P0-06-R01] 높음 — -Drop이 다른 대상 Junction · 심볼릭 링크도 지움. 구현자: 만들기 · 떼기 같은 판정(Test-MainJunction: Junction이고 대상 = main의 같은 상대 경로 node_modules)만 비재귀 해제, 다른 대상 · 심볼릭 링크 · 해제 실패는 경고 후 DB 그대로 exit 1(후크 실패 = Orca 삭제 멈춤), 실제 폴더는 경고만.
- [T-P0-06-R02] 높음 — main에서 -Prune -Drop 조합으로 main 보호 우회 · -ModulesOnly + -Drop/-Prune이 DB 처리 진입. 구현자: 스크립트 맨 앞(git · 접합 · Docker · 잠금 · .env 전)에서 조합 검사(모드 하나, -Reset · -Seed · -NoMigrate · -Adopt · -TestAccounts는 기본 실행만, -Name은 기본 · -Drop, -Target은 -Prune만), 접합 함수에 main 보호 재확인.
- [T-P0-06-R03] 중간(후속 F-062) — 구현자가 같은 함수에서 함께 해결했다고 보고: 속성 조회 실패 = error(없음으로 안 침), 개별 해제 예외를 잡고 뒤쪽 계속 시도 후 끝에서 실패. 해결 여부도 판정해 달라(F-062를 닫을지).

볼 것: ① R01 · R02 해결 여부 ② 고친 부분의 새 문제 — 특히 Orca 후크에서 쓰는 조합(설정: `-Seed -TestAccounts`, 아카이브: `-Drop`)과 문서 예(`-Reset -Seed`, `-Prune -Target <절대 경로>`)가 여전히 허용되는가, -Drop이 exit 1로 멈춘 뒤 사람이 복구하는 안내가 맞는가, main 판정이 틀릴 수 있는 경로 ③ R03 해결 여부. 그 밖은 다시 보지 않는다. 새 중간 · 낮음은 ‘후속’ 표시.
금지: 파일 수정 · 커밋 · **worktree-env.ps1 실행 금지**. 읽기 · git diff · git show만.
보고: 첫 줄 `치명 n · 높음 n · 중간 n · 낮음 n` 또는 `통과`, 이전 지적마다 `해결 | 미해결 — 이유 한 줄`, 새 지적은 `[ID] 심각도 · 파일:줄 / 문제 / 근거 / 제안`. 보고 전송(worker_done)이 샌드박스에 막히면 같은 보고를 마지막 출력으로 남긴다.
Placement: this machine (local), the user named it.
