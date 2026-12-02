역할: contract
먼저 읽기: docs/impl/roles/_common.md, docs/impl/roles/contract.md, 원래 지시서 docs/impl/specs/T-P0-06.md
작업: T-P0-06 수정 1 — -Drop 접합 해제 범위 · 작업 모드 충돌 막기
난이도: L2
모델 · effort: claude-opus-5-5 · xhigh (수정 1 = effort 한 단계 상향)   회차: 수정 1
기준 문서: 원래 지시서 할 일 2a(main 보호 · 다른 대상 링크 건드리지 않음) · docs/arch/02-dev-setup.md worktree 절 · docs/impl/roles/coordinator.md §6(후크 실패 = 삭제 멈춤)
범위(쓰기 허용 경로): scripts/worktree-env.ps1 · docs/arch/02-dev-setup.md(worktree 절, 바뀐 동작만)
의존 · 이어받기: 같은 worktree t-p0-06 · 브랜치 Jake0415/t-p0-06 · 직전 검토 SHA 00ba147. main은 그 뒤 T-P0-01 · T-P0-02가 병합됐다(7fcfe38) — 이 수정에서 main을 합치지 않는다.
권한 영향: 없음
추적 ID: 없음 — 환경 작업

앞 회차(막는 지적 — 리뷰 Sol medium, 채택):
- [T-P0-06-R01] 높음 · scripts/worktree-env.ps1:135 — `-Drop`이 재분석 지점 속성만 보고 지워서, **다른 대상을 가리키는 Junction · 디렉터리 심볼릭 링크도** 지운다. 근거: 원래 지시서 2a(“실제 폴더나 다른 대상을 가리키는 접합은 건드리지 않는다”) — 만들기 단계와 지우기 단계의 판정이 다르다. 고칠 것: **Junction이고 대상이 main 체크아웃의 같은 상대 경로 node_modules일 때만** 비재귀 해제. 그 밖(다른 대상 · 심볼릭 링크 · 실제 폴더)은 건드리지 않고 경고.
- [T-P0-06-R02] 높음 · scripts/worktree-env.ps1:146 — main에서 `-Prune -Drop`을 함께 주면 main 보호를 우회해 main 안의 링크를 지울 수 있고, `-ModulesOnly`를 `-Drop` · `-Prune`과 함께 주면 DB 처리로 들어간다. 근거: 원래 지시서 2a의 main 보호 · 02-dev-setup worktree 절의 -ModulesOnly 동작. 고칠 것: 서로 맞지 않는 스위치 조합을 **아무것도 바꾸기 전에** 거부(종료 코드 ≠ 0 · 한국어 이유), 접합 만들기 · 해제 모두 같은 main 보호 조건.
- 이번에 고치지 않는 것: [T-P0-06-R03] 중간(속성 조회 실패를 경로 없음으로 처리 · 개별 해제 예외 때 뒤쪽 접합 미시도) → 후속 F-062. 단, R01 수정으로 같은 함수를 고치면서 자연스럽게 해결되면 보고에 적는다(일부러 범위를 넓히지 않는다).

완료 기준(직접 확인 — 임시 git 저장소 + worktree로, main 실제 폴더로 시험하지 않는다. 출력 발췌를 보고에):
- R01: worktree에 (a) main 대상 Junction (b) 다른 대상 Junction (c) 디렉터리 심볼릭 링크(만들 권한이 없으면 사유) (d) 실제 폴더 → `-Drop` 뒤 (a)만 해제 · (b)(c)(d) 그대로 · 각 대상 파일 보존
- R02: main 체크아웃에서 `-Prune -Drop` · `-ModulesOnly -Drop` · `-ModulesOnly -Prune` 등 맞지 않는 조합 → 변경 전 거부(exit ≠ 0) · 접합 · DB · .env 변화 없음
- 회귀: 이 worktree에서 일반 실행(멱등: 새로 0 · 그대로 1) · `npm run build` exit 0 · `npm test` 통과 n · 실패 0 · 건너뜀 0
- TDD 증거: PowerShell 시험 틀이 없으므로 RED(수정 전 스크립트로 위 사례 실행 결과) → GREEN(수정 뒤) 직접 확인 출력으로
검증 명령: npm run build · npm test · 위 직접 확인. lint = 없음. test:record = 없음(T-P0-05 전).
금지: 범위 밖 파일 · main 체크아웃 · 다른 worktree에서 스크립트 실행 · main 병합/push · e2e/rbac/perm-matrix.json · docs/impl/rbac-matrix.md
권한표 변경 승인: 없음
보고: 완료 보고 형식 + 지적별 `해결 — 어떻게 한 줄` + 직접 확인 발췌.
Placement: this machine (local), the user named it.
