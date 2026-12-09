치명 0 · 높음 1 · 중간 0 · 낮음 0

[TPG6F31-01] 높음 · [scripts/ci-e2e-lib.mjs:213](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/scripts/ci-e2e-lib.mjs:213)

- **문제** — 두 관문의 보류 판정이 여전히 갈립니다. P2에서 `[BH-approvals-001]`만 붙은 `fixme`는 `ci:e2e`에서 보류되지만 `test:record`에서는 건너뜀으로 집계됩니다. 원본 화면 배정은 P2이고 생성된 추적표는 참조 행을 따라 P4로 올립니다. `ci:e2e`는 `fixme` 주석과 다른 건너뜀 주석이 섞인 결과도 보류할 수 있습니다. [원본 배정](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/docs/impl/trace/assign.json:81) · [생성된 단계](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/docs/impl/trace/requirements.json:6104)
- **근거** — D-090과 작업 지시서는 두 관문의 판정을 맞추고, D-022 덧붙임 1에 따라 사람이 원본에 명시한 뒤 단계 배정만 보류 근거로 쓰도록 요구합니다. [D-090](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/docs/impl/decisions/D-090-p2-g6f28-adopt-record-deferral.md:11) · [작업 지시서](/C:/Users/ysh/orca/workspaces/DBModeler/t-p2-g6f31/docs/impl/specs/T-P2-G6F31.md:15)
- **제안** — `ci:e2e`에도 `test:record`의 원본 배정 검증과 실제 `fixme` 판정을 적용하고, 원본 P2·추적표 P4 사례가 양쪽에서 건너뜀으로 집계되는지 시험하세요.

`test:record`는 현재·이전 단계, 미배정, 추적표 밖 태그가 하나라도 있으면 보류를 거부합니다. RBAC·시나리오 행은 추적표 생성 시 화면 키가 없어서 화면 배정을 상속하지 않습니다. `S-09`의 기대 변경은 가상의 P3 배정에 대해 타당하며 실제 `S-09`는 P1입니다.

결과 `failed` · `a08a9bf8`까지 정적 검토했습니다. 시험은 실행하지 않았습니다.